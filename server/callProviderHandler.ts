import crypto from 'crypto';
import {
  extractUidFromBearerToken,
  firestoreRestGetDoc,
  getFirebaseConfig,
  toFirestoreValue,
} from './firestoreRest.ts';
import { getDynamicIceServers, type IceServerEntry } from './iceServers.ts';

const DEFAULT_FREE_CALL_MINUTES_LIMIT = 10_000;
const PROVIDER_TIMEOUT_MS = 900;

export interface CallTokenRequestBody {
  action?: 'negotiate' | 'record_usage';
  chatId?: string;
  callId?: string;
  kind?: 'voice' | 'video';
  minutesDelta?: number;
}

export interface AgoraTokenRequestBody {
  channelName?: string;
  uid?: string | number;
  role?: 'publisher' | 'subscriber';
  expireSeconds?: number;
}

export interface CallNegotiationResponse {
  provider: 'daily' | 'agora' | 'webrtc';
  fallback: boolean;
  reason?: string;
  roomUrl?: string;
  token?: string;
  appId?: string;
  channelName?: string;
  agoraUid?: string;
  monthKey: string;
  minutesUsed: number;
  freeMinutesLimit: number;
  iceServers: IceServerEntry[];
}

function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function makeUsageId(uid: string, monthKey: string): string {
  return `${uid}_${monthKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 128);
}

function getFreeCallLimit(): number {
  const raw = Number(process.env.FREE_CALL_MINUTES_LIMIT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_FREE_CALL_MINUTES_LIMIT;
}

// Standard IEEE 802.3 CRC32 for Agora AccessToken006 content packing
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Uint(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function packUint16(val: number): Buffer {
  const b = Buffer.allocUnsafe(2);
  b.writeUInt16LE(val & 0xffff, 0);
  return b;
}

function packUint32(val: number): Buffer {
  const b = Buffer.allocUnsafe(4);
  b.writeUInt32LE(val >>> 0, 0);
  return b;
}

function packBytes(buf: Buffer): Buffer {
  return Buffer.concat([packUint16(buf.length), buf]);
}

function buildAgoraRtcToken006(params: {
  appId: string;
  appCertificate: string;
  channelName: string;
  uidAccount: string;
  expireSeconds?: number;
}): string {
  const { appId, appCertificate, channelName, uidAccount, expireSeconds = 3600 } = params;
  const salt = crypto.randomInt(1, 0x7fffffff);
  const nowSec = Math.floor(Date.now() / 1000);
  const ts = nowSec + 24 * 3600;
  const privilegeExpire = nowSec + Math.max(60, Math.min(86400, expireSeconds));

  // Privileges: 1=JoinChannel, 2=PublishAudioStream, 3=PublishVideoStream, 4=PublishDataStream
  const privileges = [1, 2, 3, 4];
  const privBuffers: Buffer[] = [packUint16(privileges.length)];
  for (const key of privileges) {
    privBuffers.push(packUint16(key), packUint32(privilegeExpire));
  }

  const rawMsg = Buffer.concat([packUint32(salt), packUint32(ts), ...privBuffers]);
  const toSign = Buffer.concat([
    Buffer.from(appId, 'utf8'),
    Buffer.from(channelName, 'utf8'),
    Buffer.from(uidAccount, 'utf8'),
    rawMsg,
  ]);
  const signature = crypto.createHmac('sha256', appCertificate).update(toSign).digest();
  const crcChannel = crc32Uint(Buffer.from(channelName, 'utf8'));
  const crcUid = crc32Uint(Buffer.from(uidAccount, 'utf8'));

  const content = Buffer.concat([
    packBytes(signature),
    packUint32(crcChannel),
    packUint32(crcUid),
    packBytes(rawMsg),
  ]);

  return `006${appId}${content.toString('base64')}`;
}

async function readMonthlyCallUsage(uid: string, idToken: string, monthKey: string): Promise<{
  exists: boolean;
  minutesUsed: number;
}> {
  const usageId = makeUsageId(uid, monthKey);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 750);
    const res = await Promise.race([
      firestoreRestGetDoc(`callUsage/${usageId}`, idToken),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener('abort', () => reject(new Error('timeout')));
      }),
    ]);
    clearTimeout(timer);
    if (!res.exists || !res.data) {
      return { exists: false, minutesUsed: 0 };
    }
    const val = Number(res.data.minutesUsed);
    return {
      exists: true,
      minutesUsed: Number.isFinite(val) && val >= 0 ? val : 0,
    };
  } catch {
    return { exists: false, minutesUsed: 0 };
  }
}

async function writeMonthlyCallUsage(params: {
  uid: string;
  idToken: string;
  monthKey: string;
  minutesDelta: number;
}): Promise<{ ok: boolean; usageId: string; minutesUsed: number }> {
  const { uid, idToken, monthKey, minutesDelta } = params;
  const usageId = makeUsageId(uid, monthKey);
  const existing = await readMonthlyCallUsage(uid, idToken, monthKey);
  const nextMinutes = Math.min(1_000_000, Number((existing.minutesUsed + minutesDelta).toFixed(2)));

  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}`;
  const docName = `projects/${cfg.projectId}/databases/${dbId}/documents/callUsage/${usageId}`;

  const writeOp = existing.exists
    ? {
        update: {
          name: docName,
          fields: {
            minutesUsed: toFirestoreValue(nextMinutes),
          },
        },
        updateMask: { fieldPaths: ['minutesUsed', 'updatedAt'] },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { exists: true },
      }
    : {
        update: {
          name: docName,
          fields: {
            id: toFirestoreValue(usageId),
            userId: toFirestoreValue(uid),
            monthKey: toFirestoreValue(monthKey),
            minutesUsed: toFirestoreValue(nextMinutes),
          },
        },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { exists: false },
      };

  const res = await fetch(`${base}/documents:commit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ writes: [writeOp] }),
  });

  return {
    ok: res.ok,
    usageId,
    minutesUsed: res.ok ? nextMinutes : existing.minutesUsed,
  };
}

async function tryProvisionDailyRoom(params: {
  dailyKey: string;
  roomName: string;
  userId: string;
  enableVideo: boolean;
}): Promise<{ roomUrl: string; token: string } | null> {
  const { dailyKey, roomName, userId, enableVideo } = params;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);

  try {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const roomRes = await fetch('https://api.daily.co/v1/rooms', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${dailyKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: roomName.slice(0, 64),
        privacy: 'private',
        properties: {
          exp,
          enable_chat: false,
          start_video_off: !enableVideo,
        },
      }),
      signal: controller.signal,
    });

    if (!roomRes.ok) {
      return null;
    }

    const roomJson = (await roomRes.json()) as { url?: string; name?: string };
    if (!roomJson.url || !roomJson.name) return null;

    const tokenRes = await fetch('https://api.daily.co/v1/meeting-tokens', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${dailyKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        properties: {
          room_name: roomJson.name,
          user_id: userId.slice(0, 64),
          exp,
        },
      }),
      signal: controller.signal,
    });

    if (!tokenRes.ok) {
      return null;
    }

    const tokenJson = (await tokenRes.json()) as { token?: string };
    if (!tokenJson.token) return null;

    return { roomUrl: roomJson.url, token: tokenJson.token };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function handleCallTokenRequest(
  body: CallTokenRequestBody,
  authHeader?: string,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const monthKey = getCurrentMonthKey();
  const freeMinutesLimit = getFreeCallLimit();
  const authInfo = extractUidFromBearerToken(authHeader);

  if (body.action === 'record_usage') {
    if (!authInfo) {
      return { status: 401, payload: { error: 'Authentication required to record call usage.' } };
    }
    const delta = Number(body.minutesDelta);
    if (!Number.isFinite(delta) || delta <= 0 || delta > 360) {
      return { status: 400, payload: { error: 'Invalid minutesDelta value.' } };
    }
    const updated = await writeMonthlyCallUsage({
      uid: authInfo.claims.uid,
      idToken: authInfo.idToken,
      monthKey,
      minutesDelta: delta,
    });
    return {
      status: updated.ok ? 200 : 500,
      payload: {
        ok: updated.ok,
        usageId: updated.usageId,
        monthKey,
        minutesUsed: updated.minutesUsed,
        freeMinutesLimit,
      },
    };
  }

  const [{ iceServers }, usageResult] = await Promise.all([
    getDynamicIceServers().catch(() => ({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
      ],
      source: 'stun-fallback',
    })),
    authInfo
      ? readMonthlyCallUsage(authInfo.claims.uid, authInfo.idToken, monthKey)
      : Promise.resolve({ exists: false, minutesUsed: 0 }),
  ]);

  const minutesUsed = usageResult.minutesUsed;
  const dailyKey = (process.env.DAILY_API_KEY || '').trim();
  const agoraAppId = (process.env.AGORA_APP_ID || '').trim();
  const agoraCert = (process.env.AGORA_APP_CERTIFICATE || '').trim();

  const cleanRoomBase = String(body.callId || body.chatId || `ft_${Date.now()}`)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 48);

  if (dailyKey && minutesUsed < freeMinutesLimit) {
    const daily = await tryProvisionDailyRoom({
      dailyKey,
      roomName: `forttran_${cleanRoomBase}`,
      userId: authInfo?.claims.uid || 'guest',
      enableVideo: body.kind === 'video',
    });
    if (daily) {
      const response: CallNegotiationResponse = {
        provider: 'daily',
        fallback: false,
        roomUrl: daily.roomUrl,
        token: daily.token,
        monthKey,
        minutesUsed,
        freeMinutesLimit,
        iceServers,
      };
      return { status: 200, payload: response as unknown as Record<string, unknown> };
    }
  }

  if (agoraAppId && agoraCert) {
    const channelName = `forttran_${cleanRoomBase}`.slice(0, 64);
    const agoraUid = (authInfo?.claims.uid || '0').slice(0, 64);
    const agoraToken = buildAgoraRtcToken006({
      appId: agoraAppId,
      appCertificate: agoraCert,
      channelName,
      uidAccount: agoraUid,
      expireSeconds: 3600,
    });
    const response: CallNegotiationResponse = {
      provider: 'agora',
      fallback: true,
      reason:
        minutesUsed >= freeMinutesLimit
          ? 'Monthly primary limit reached; switched to Agora fallback.'
          : 'Switched to Agora low-latency fallback.',
      appId: agoraAppId,
      channelName,
      token: agoraToken,
      agoraUid,
      monthKey,
      minutesUsed,
      freeMinutesLimit,
      iceServers,
    };
    return { status: 200, payload: response as unknown as Record<string, unknown> };
  }

  const response: CallNegotiationResponse = {
    provider: 'webrtc',
    fallback: true,
    reason: 'Direct peer-to-peer WebRTC + TURN active.',
    monthKey,
    minutesUsed,
    freeMinutesLimit,
    iceServers,
  };
  return { status: 200, payload: response as unknown as Record<string, unknown> };
}

export async function handleAgoraTokenRequest(
  body: AgoraTokenRequestBody,
  authHeader?: string,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const agoraAppId = (process.env.AGORA_APP_ID || '').trim();
  const agoraCert = (process.env.AGORA_APP_CERTIFICATE || '').trim();
  const authInfo = extractUidFromBearerToken(authHeader);

  if (!agoraAppId || !agoraCert) {
    const ice = await getDynamicIceServers().catch(() => ({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      source: 'stun-fallback',
    }));
    return {
      status: 200,
      payload: {
        provider: 'webrtc',
        fallback: true,
        message: 'Using direct peer-to-peer WebRTC.',
        iceServers: ice.iceServers,
      },
    };
  }

  const rawChannel = String(body.channelName || `forttran_${Date.now()}`)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  const channelName = rawChannel || `forttran_${Date.now()}`;
  const uidAccount = String(body.uid ?? authInfo?.claims.uid ?? '0').slice(0, 64);
  const expireSeconds = Number(body.expireSeconds) || 3600;

  const token = buildAgoraRtcToken006({
    appId: agoraAppId,
    appCertificate: agoraCert,
    channelName,
    uidAccount,
    expireSeconds,
  });

  return {
    status: 200,
    payload: {
      provider: 'agora',
      fallback: false,
      appId: agoraAppId,
      channelName,
      uid: uidAccount,
      token,
      expiresAt: Math.floor(Date.now() / 1000) + Math.max(60, Math.min(86400, expireSeconds)),
    },
  };
}
