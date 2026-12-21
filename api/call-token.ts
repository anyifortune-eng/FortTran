import { handleCallTokenRequest, type CallTokenRequestBody } from '../server/callProviderHandler.js';
import { authHeader, parseBody, type VercelRequest, type VercelResponse } from './_vercel.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const result = await handleCallTokenRequest(parseBody<CallTokenRequestBody>(req), authHeader(req));
    res.status(result.status).json(result.payload);
  } catch {
    res.status(200).json({
      provider: 'webrtc',
      fallback: true,
      reason: 'Direct peer-to-peer WebRTC active.',
      monthKey: new Date().toISOString().slice(0, 7),
      minutesUsed: 0,
      freeMinutesLimit: 10000,
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
      ],
    });
  }
}
