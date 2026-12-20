import type { IncomingMessage, ServerResponse } from 'http';
import { getDynamicIceServers } from '../server/iceServers.js';

export default async function handler(
  req: IncomingMessage & { method?: string },
  res: ServerResponse & {
    status: (code: number) => typeof res;
    json: (body: unknown) => void;
    setHeader: (name: string, value: string) => void;
  },
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  try {
    const data = await getDynamicIceServers();
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).json(data);
  } catch {
    res.status(200).json({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
      ],
      source: 'stun-fallback',
    });
  }
}
