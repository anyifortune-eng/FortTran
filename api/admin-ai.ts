import { handleAdminAiRequest, type AdminAiRequestBody } from '../server/adminAiHandler.js';
import { authHeader, parseBody, type VercelRequest, type VercelResponse } from './_vercel.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const result = await handleAdminAiRequest(parseBody<AdminAiRequestBody>(req), authHeader(req));
    res.status(result.status).json(result.payload);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Admin AI request failed.' });
  }
}
