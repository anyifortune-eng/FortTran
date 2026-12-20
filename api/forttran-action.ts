import { handleForttranAction, type ForttranActionBody } from '../server/aiHandler.ts';

interface VercelReq {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as ForttranActionBody;
    const rawAuth = req.headers?.authorization;
    const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
    const result = await handleForttranAction(body, authHeader);
    res.status(result.status).json(result.payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Action failed.';
    res.status(500).json({ error: message });
  }
}
