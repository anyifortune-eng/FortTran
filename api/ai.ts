import { handleAiAction, type AiRequestBody } from '../server/aiHandler.ts';

interface VercelReq {
  method?: string;
  body?: unknown;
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
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as AiRequestBody;
    const result = await handleAiAction(body || { action: 'chat' });
    res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI request failed.';
    res.status(500).json({ error: message });
  }
}
