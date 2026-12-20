import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { BLUEPRINT_LIMITS, clampString, clampUrl } from '../lib/validation';
import type { CallKind, CallSession, CallStatus, PublicProfile } from '../types/chat';

const FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turns:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

let cachedIceServers: RTCIceServer[] | null = null;
let cachedIceExpiresAt = 0;
let inflightIceFetch: Promise<RTCIceServer[]> | null = null;

function buildLocalEnvTurn(): RTCIceServer[] {
  const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined;
  const turnUsername = import.meta.env.VITE_TURN_USERNAME as string | undefined;
  const turnCredential = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;
  if (!turnUrl || !turnUrl.trim()) return [];
  return [
    {
      urls: turnUrl
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      ...(turnUsername ? { username: turnUsername } : {}),
      ...(turnCredential ? { credential: turnCredential } : {}),
    },
  ];
}

export async function fetchIceServersWithCache(): Promise<RTCConfiguration> {
  const now = Date.now();
  if (cachedIceServers && cachedIceExpiresAt > now) {
    return {
      iceServers: cachedIceServers,
      iceCandidatePoolSize: 6,
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
    };
  }

  if (!inflightIceFetch) {
    inflightIceFetch = (async () => {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 950);
        const res = await fetch('/api/ice-servers', { signal: controller.signal });
        window.clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as { iceServers?: RTCIceServer[] };
          if (Array.isArray(json.iceServers) && json.iceServers.length > 0) {
            const combined = [...buildLocalEnvTurn(), ...json.iceServers];
            cachedIceServers = combined;
            cachedIceExpiresAt = Date.now() + 8 * 60 * 1000;
            return combined;
          }
        }
      } catch {
        // Use fast built-in STUN+TURN fallback if offline or cold start
      }
      const fallback = [...buildLocalEnvTurn(), ...FALLBACK_ICE_SERVERS];
      cachedIceServers = fallback;
      cachedIceExpiresAt = Date.now() + 2 * 60 * 1000;
      return fallback;
    })().finally(() => {
      inflightIceFetch = null;
    });
  }

  const servers = await inflightIceFetch;
  return {
    iceServers: servers,
    iceCandidatePoolSize: 6,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
  };
}

export function getInstantFallbackRtcConfig(): RTCConfiguration {
  return {
    iceServers: cachedIceServers || [...buildLocalEnvTurn(), ...FALLBACK_ICE_SERVERS],
    iceCandidatePoolSize: 6,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
  };
}

export interface CallProviderNegotiation {
  provider: 'daily' | 'agora' | 'webrtc';
  fallback: boolean;
  rtcConfig: RTCConfiguration;
  reason?: string;
}

export async function negotiateCallProvider(params: {
  chatId: string;
  callId: string;
  kind: CallKind;
  authToken?: string | null;
}): Promise<CallProviderNegotiation> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 900);
  try {
    const res = await fetch('/api/call-token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(params.authToken ? { Authorization: `Bearer ${params.authToken}` } : {}),
      },
      body: JSON.stringify({
        action: 'negotiate',
        chatId: params.chatId,
        callId: params.callId,
        kind: params.kind,
      }),
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as {
        provider?: 'daily' | 'agora' | 'webrtc';
        fallback?: boolean;
        reason?: string;
        iceServers?: RTCIceServer[];
      };
      const iceServers =
        Array.isArray(json.iceServers) && json.iceServers.length > 0
          ? [...buildLocalEnvTurn(), ...json.iceServers]
          : cachedIceServers || [...buildLocalEnvTurn(), ...FALLBACK_ICE_SERVERS];
      cachedIceServers = iceServers;
      cachedIceExpiresAt = Date.now() + 5 * 60 * 1000;
      return {
        provider: json.provider || 'webrtc',
        fallback: json.fallback ?? true,
        reason: json.reason,
        rtcConfig: {
          iceServers,
          iceCandidatePoolSize: 6,
          bundlePolicy: 'max-bundle',
          rtcpMuxPolicy: 'require',
        },
      };
    }
  } catch {
    window.clearTimeout(timer);
  }
  const rtcConfig = await fetchIceServersWithCache().catch(() => getInstantFallbackRtcConfig());
  return {
    provider: 'webrtc',
    fallback: true,
    rtcConfig,
  };
}

export async function recordCallUsageMinutes(
  minutesDelta: number,
  authToken?: string | null,
): Promise<void> {
  if (!authToken || !Number.isFinite(minutesDelta) || minutesDelta <= 0) return;
  try {
    await fetch('/api/call-token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        action: 'record_usage',
        minutesDelta: Number(minutesDelta.toFixed(2)),
      }),
    });
  } catch {
    // Non-blocking usage logging
  }
}

export function makeCallId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 18)
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `call_${rand}`;
}

function makeCandidateId(): string {
  return `ice_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function createCallOffer(params: {
  callId: string;
  chatId: string;
  caller: PublicProfile;
  callee: PublicProfile;
  kind: CallKind;
  offerSdp: string;
}): Promise<void> {
  const { callId, chatId, caller, callee, kind, offerSdp } = params;
  const payload = {
    callId,
    chatId,
    callerUid: caller.uid,
    callerName: clampString(caller.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'FortTran User',
    callerPhotoURL: clampUrl(caller.photoURL),
    calleeUid: callee.uid,
    calleeName: clampString(callee.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'FortTran User',
    calleePhotoURL: clampUrl(callee.photoURL),
    kind,
    status: 'ringing' as CallStatus,
    offerSdp: offerSdp.slice(0, BLUEPRINT_LIMITS.SDP_MAX),
    answerSdp: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'calls', callId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `calls/${callId}`);
  }
}

export async function answerCallOffer(callId: string, answerSdp: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status: 'active',
      answerSdp: answerSdp.slice(0, BLUEPRINT_LIMITS.SDP_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `calls/${callId}`);
  }
}

export async function updateCallIceRestartOffer(callId: string, offerSdp: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      offerSdp: offerSdp.slice(0, BLUEPRINT_LIMITS.SDP_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if call ended concurrently
  }
}

export async function updateCallIceRestartAnswer(callId: string, answerSdp: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      answerSdp: answerSdp.slice(0, BLUEPRINT_LIMITS.SDP_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if call ended concurrently
  }
}

export async function setCallTerminalStatus(
  callId: string,
  status: 'ended' | 'declined' | 'missed',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if peer already transitioned the call to a terminal state
  }
}

export async function addIceCandidateDoc(params: {
  callId: string;
  role: 'caller' | 'callee';
  senderUid: string;
  candidate: RTCIceCandidateInit;
}): Promise<void> {
  const { callId, role, senderUid, candidate } = params;
  if (!candidate.candidate) return;

  const subcollection = role === 'caller' ? 'callerCandidates' : 'calleeCandidates';
  const candidateId = makeCandidateId();
  const sdpMLineIndex =
    typeof candidate.sdpMLineIndex === 'number'
      ? Math.max(0, Math.min(32, Math.floor(candidate.sdpMLineIndex)))
      : 0;

  try {
    await setDoc(doc(db, 'calls', callId, subcollection, candidateId), {
      candidate: candidate.candidate.slice(0, BLUEPRINT_LIMITS.CANDIDATE_MAX),
      sdpMid: clampString(candidate.sdpMid || '0', 64),
      sdpMLineIndex,
      senderUid,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Ignore late ICE candidates after call ends
  }
}

export function subscribeUserCalls(
  uid: string,
  onChange: (calls: CallSession[]) => void,
): () => void {
  const incomingMap = new Map<string, CallSession>();
  const outgoingMap = new Map<string, CallSession>();

  const emitMerged = () => {
    const merged = new Map<string, CallSession>();
    incomingMap.forEach((v, k) => merged.set(k, v));
    outgoingMap.forEach((v, k) => merged.set(k, v));
    const sorted = Array.from(merged.values()).sort(
      (a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()),
    );
    onChange(sorted);
  };

  const unsubIncoming = onSnapshot(
    query(collection(db, 'calls'), where('calleeUid', '==', uid), limit(30)),
    (snap) => {
      incomingMap.clear();
      snap.docs.forEach((d) => {
        incomingMap.set(d.id, d.data() as CallSession);
      });
      emitMerged();
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'calls');
    },
  );

  const unsubOutgoing = onSnapshot(
    query(collection(db, 'calls'), where('callerUid', '==', uid), limit(30)),
    (snap) => {
      outgoingMap.clear();
      snap.docs.forEach((d) => {
        outgoingMap.set(d.id, d.data() as CallSession);
      });
      emitMerged();
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'calls');
    },
  );

  return () => {
    unsubIncoming();
    unsubOutgoing();
  };
}

export function subscribeSingleCall(
  callId: string,
  onChange: (call: CallSession | null) => void,
): () => void {
  return onSnapshot(
    doc(db, 'calls', callId),
    (snap) => {
      onChange(snap.exists() ? (snap.data() as CallSession) : null);
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `calls/${callId}`);
    },
  );
}

export function subscribeIceCandidates(
  callId: string,
  subcollection: 'callerCandidates' | 'calleeCandidates',
  onCandidate: (candidate: RTCIceCandidateInit) => void,
): () => void {
  const seen = new Set<string>();
  return onSnapshot(
    query(collection(db, 'calls', callId, subcollection), limit(150)),
    (snap) => {
      snap.docChanges().forEach((change) => {
        if (change.type === 'added' && !seen.has(change.doc.id)) {
          seen.add(change.doc.id);
          const data = change.doc.data() as {
            candidate: string;
            sdpMid: string;
            sdpMLineIndex: number;
          };
          onCandidate({
            candidate: data.candidate,
            sdpMid: data.sdpMid,
            sdpMLineIndex: data.sdpMLineIndex,
          });
        }
      });
    },
    () => {
      // Ignore transient ICE subcollection listener errors when call ends concurrently
    },
  );
}
