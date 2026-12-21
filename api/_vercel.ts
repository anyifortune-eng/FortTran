import type { IncomingMessage, ServerResponse } from 'http';

export type VercelRequest = IncomingMessage & {
  method?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  headers: IncomingMessage['headers'];
};

export type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
  send: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
};

export function parseBody<T>(req: VercelRequest): T {
  const raw = req.body;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return {} as T;
    }
  }
  return (raw || {}) as T;
}

export function authHeader(req: VercelRequest): string | undefined {
  const h = req.headers.authorization;
  return Array.isArray(h) ? h[0] : h;
}
