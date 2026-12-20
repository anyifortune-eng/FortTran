import { handleAiAction, handleAiStream, type AiRequestBody } from '../server/aiHandler.ts';

interface VercelReq {
  method?: string;
  body?: unknown;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
  write: (chunk: string) => void;
  end: () => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as AiRequestBody & {
    stream?: boolean;
  };

  if (body.stream === false || (body.action && body.action !== 'chat')) {
    try {
      const result = await handleAiAction(body);
      res.status(200).json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI request failed.';
      res.status(500).json({ error: message });
    }
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  try {
    await handleAiStream(body, {
      onMeta: (meta) => {
        res.write(`data: ${JSON.stringify({ meta })}\n\n`);
      },
      onChunk: (chunk) => {
        res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
      },
      onStatus: (status, detail) => {
        res.write(`data: ${JSON.stringify({ status, ...(detail || {}) })}\n\n`);
      },
    });
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI stream failed.';
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
    res.end();
  }
}
