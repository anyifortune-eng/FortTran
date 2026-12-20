export interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const DEFAULT_STUN_SERVERS: IceServerEntry[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  { urls: 'stun:stun.relay.metered.ca:80' },
];

// Public OpenRelay fallback ports (UDP 80/443, TCP 80/443, TLS 443) for cross-network / symmetric NAT traversal
const PUBLIC_OPENRELAY_SERVERS: IceServerEntry[] = [
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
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

interface CachedIceResult {
  iceServers: IceServerEntry[];
  source: string;
  expiresAt: number;
}

let cachedIce: CachedIceResult | null = null;

function readCustomTurnFromEnv(): IceServerEntry[] {
  const rawUrl = process.env.TURN_URL || process.env.VITE_TURN_URL || '';
  if (!rawUrl.trim()) return [];
  const username = process.env.TURN_USERNAME || process.env.VITE_TURN_USERNAME || '';
  const credential = process.env.TURN_CREDENTIAL || process.env.VITE_TURN_CREDENTIAL || '';
  return [
    {
      urls: rawUrl
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      ...(username ? { username } : {}),
      ...(credential ? { credential } : {}),
    },
  ];
}

async function fetchMeteredIceServers(): Promise<IceServerEntry[] | null> {
  const apiKey = (process.env.METERED_API_KEY || '').trim();
  const appName = (process.env.METERED_APP_NAME || '').trim();
  if (!apiKey || !appName) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(
      `https://${encodeURIComponent(appName)}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`,
      { signal: controller.signal },
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const list = (await res.json()) as IceServerEntry[];
    return Array.isArray(list) && list.length > 0 ? list : null;
  } catch {
    return null;
  }
}

async function fetchCloudflareTurnServers(): Promise<IceServerEntry[] | null> {
  const tokenId = (process.env.CLOUDFLARE_TURN_TOKEN_ID || '').trim();
  const apiToken = (process.env.CLOUDFLARE_TURN_API_TOKEN || '').trim();
  if (!tokenId || !apiToken) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(tokenId)}/credentials/generate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: 3600 }),
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { iceServers?: IceServerEntry | IceServerEntry[] };
    if (!json.iceServers) return null;
    return Array.isArray(json.iceServers) ? json.iceServers : [json.iceServers];
  } catch {
    return null;
  }
}

export async function getDynamicIceServers(): Promise<{
  iceServers: IceServerEntry[];
  source: string;
}> {
  if (cachedIce && cachedIce.expiresAt > Date.now()) {
    return { iceServers: cachedIce.iceServers, source: cachedIce.source };
  }

  const customEnv = readCustomTurnFromEnv();
  const [cloudflare, metered] = await Promise.all([
    fetchCloudflareTurnServers(),
    fetchMeteredIceServers(),
  ]);

  const servers: IceServerEntry[] = [...DEFAULT_STUN_SERVERS, ...customEnv];
  let source = 'stun+openrelay';

  if (cloudflare && cloudflare.length > 0) {
    servers.push(...cloudflare);
    source = 'cloudflare-turn';
  }
  if (metered && metered.length > 0) {
    servers.push(...metered);
    source = cloudflare ? 'cloudflare+metered-turn' : 'metered-turn';
  }

  // Always include OpenRelay TCP/TLS 443 fallback when no dedicated Turn service returned entries
  if (!cloudflare && !metered && customEnv.length === 0) {
    servers.push(...PUBLIC_OPENRELAY_SERVERS);
  } else if (customEnv.length > 0) {
    source = 'custom-turn';
  }

  cachedIce = {
    iceServers: servers,
    source,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };

  return { iceServers: servers, source };
}
