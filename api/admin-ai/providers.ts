import { handleAdminProvidersCheck } from '../../server/adminAiHandler.js';
import { authHeader, type VercelRequest, type VercelResponse } from '../_vercel.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const result = await handleAdminProvidersCheck(authHeader(req));
    res.status(result.status).json(result.payload);
  } catch {
    res.status(500).json({ error: 'Failed to load AI provider status.' });
  }
}
