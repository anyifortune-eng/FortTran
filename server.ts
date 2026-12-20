import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  handleAiAction,
  handleAiStream,
  handleForttranAction,
  type AiRequestBody,
  type ForttranActionBody,
} from './server/aiHandler.ts';
import {
  handleAgoraTokenRequest,
  handleCallTokenRequest,
  type AgoraTokenRequestBody,
  type CallTokenRequestBody,
} from './server/callProviderHandler.ts';
import {
  handleAdminAiRequest,
  handleAdminProvidersCheck,
  type AdminAiRequestBody,
} from './server/adminAiHandler.ts';
import { getDynamicIceServers } from './server/iceServers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX_REQUESTS = 120;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function aiRateLimiter(req: Request, res: Response, next: NextFunction) {
  const clientKey =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(clientKey);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_WINDOW_MS });
    next();
    return;
  }
  if (bucket.count >= RATE_MAX_REQUESTS) {
    res.status(429).json({
      error: 'Too many AI requests in a short window. Please pause briefly and try again.',
    });
    return;
  }
  bucket.count += 1;
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=()');
    next();
  });

  app.use(express.json({ limit: '18mb' }));

  app.get('/api/ice-servers', async (_req, res) => {
    try {
      const data = await getDynamicIceServers();
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(data);
    } catch {
      res.json({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun.cloudflare.com:3478' },
        ],
        source: 'stun-fallback',
      });
    }
  });

  const ALLOWED_IMAGE_HOST_SUFFIXES = [
    'bing.com',
    'bing.net',
    'wikimedia.org',
    'wikipedia.org',
    'bbci.co.uk',
    'googleusercontent.com',
    'gstatic.com',
  ];

  const isAllowedProxyHost = (rawUrl: string): URL | null => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return null;
      if (parsed.username || parsed.password) return null;
      const host = parsed.hostname.toLowerCase();
      if (!host || host === 'localhost' || /^(\d+\.){3}\d+$/.test(host) || host.includes(':')) {
        return null;
      }
      const allowed = ALLOWED_IMAGE_HOST_SUFFIXES.some(
        (suffix) => host === suffix || host.endsWith(`.${suffix}`),
      );
      return allowed ? parsed : null;
    } catch {
      return null;
    }
  };

  app.get('/api/image-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const parsed = isAllowedProxyHost(rawUrl);
    if (!parsed) {
      res.status(400).end();
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      let currentUrl = parsed.toString();
      let upstream: globalThis.Response | null = null;
      for (let hops = 0; hops < 3; hops += 1) {
        const resp = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (compatible; FortTranApp/1.0; +https://forttran.app)',
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          },
        });
        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get('location');
          if (!location) {
            res.status(404).end();
            return;
          }
          const resolved = new URL(location, currentUrl).toString();
          const checked = isAllowedProxyHost(resolved);
          if (!checked) {
            res.status(403).end();
            return;
          }
          currentUrl = checked.toString();
          continue;
        }
        upstream = resp;
        break;
      }

      if (!upstream || !upstream.ok) {
        res.status(404).end();
        return;
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) {
        res.status(415).end();
        return;
      }

      const maxBytes = 3 * 1024 * 1024;
      const declaredLen = Number(upstream.headers.get('content-length') || '0');
      if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
        res.status(413).end();
        return;
      }

      const arrBuf = await upstream.arrayBuffer();
      if (arrBuf.byteLength === 0 || arrBuf.byteLength > maxBytes) {
        res.status(413).end();
        return;
      }

      res.setHeader('Content-Type', contentType.split(';')[0]);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(arrBuf));
    } catch {
      if (!res.headersSent) res.status(502).end();
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/call-token', aiRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as CallTokenRequestBody;
      const result = await handleCallTokenRequest(body, req.headers.authorization);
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
  });

  app.post('/api/agora-token', aiRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as AgoraTokenRequestBody;
      const result = await handleAgoraTokenRequest(body, req.headers.authorization);
      res.status(result.status).json(result.payload);
    } catch {
      res.status(200).json({
        provider: 'webrtc',
        fallback: true,
        message: 'Using direct peer-to-peer WebRTC.',
      });
    }
  });

  // Unified FortTran AI SSE + JSON endpoint
  app.post('/api/forttran-ai', aiRateLimiter, async (req, res) => {
    const body = (req.body || {}) as AiRequestBody & { stream?: boolean };
    const wantsStream =
      body.stream !== false &&
      (!body.action || body.action === 'chat');

    if (!wantsStream) {
      try {
        const result = await handleAiAction(body);
        res.json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'AI request failed.';
        res.status(500).json({ error: message });
      }
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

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
  });

  // Permission-verified in-app action & audio transcription endpoint
  app.post('/api/forttran-action', aiRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as ForttranActionBody;
      const result = await handleForttranAction(body, req.headers.authorization);
      res.status(result.status).json(result.payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Action failed.';
      res.status(500).json({ error: message });
    }
  });

  // Admin-only AI provider status check
  app.get('/api/admin-ai/providers', async (req, res) => {
    try {
      const result = await handleAdminProvidersCheck(req.headers.authorization);
      res.status(result.status).json(result.payload);
    } catch {
      res.status(500).json({ error: 'Failed to load AI provider status.' });
    }
  });

  // Admin-only AI operator endpoint (cryptographically verified against Firebase Auth & Firestore)
  app.post('/api/admin-ai', aiRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as AdminAiRequestBody;
      const result = await handleAdminAiRequest(body, req.headers.authorization);
      res.status(result.status).json(result.payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Admin AI request failed.';
      res.status(500).json({ error: message });
    }
  });

  // Legacy-compatible routes wired cleanly to the upgraded engine
  app.post('/api/ai', aiRateLimiter, async (req, res) => {
    try {
      const body = req.body as AiRequestBody;
      const result = await handleAiAction(body || { action: 'chat' });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI request failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/stream', aiRateLimiter, async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    try {
      const body = (req.body || { action: 'chat' }) as AiRequestBody;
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
  });

  const distPath = path.resolve(__dirname, 'dist');
  const isProd =
    fs.existsSync(distPath) &&
    (process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FortTran server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
