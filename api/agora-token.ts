import { handleAgoraTokenRequest, type AgoraTokenRequestBody } from '../server/callProviderHandler.js';
import { authHeader, parseBody, type VercelRequest, type VercelResponse } from './_vercel.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const result = await handleAgoraTokenRequest(parseBody<AgoraTokenRequestBody>(req), authHeader(req));
    res.status(result.status).json(result.payload);
  } catch {
    res.status(200).json({ provider: 'webrtc', fallback: true, message: 'Using direct peer-to-peer WebRTC.' });
  }
}
