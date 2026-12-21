import type { VercelRequest, VercelResponse } from './_vercel.js';

const ALLOWED_IMAGE_HOST_SUFFIXES = [
  'bing.com',
  'bing.net',
  'wikimedia.org',
  'wikipedia.org',
  'bbci.co.uk',
  'googleusercontent.com',
  'gstatic.com',
];

function allowed(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || /^(\d+\.){3}\d+$/.test(host) || host.includes(':')) return null;
    return ALLOWED_IMAGE_HOST_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`)) ? parsed : null;
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const q = req.query?.url;
  const rawUrl = (Array.isArray(q) ? q[0] : q || '').trim();
  const first = allowed(rawUrl);
  if (!first) {
    res.status(400).end();
    return;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    let current = first.toString();
    let upstream: Response | null = null;
    for (let hops = 0; hops < 3; hops += 1) {
      const resp = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { Accept: 'image/avif,image/webp,image/*,*/*;q=0.8' },
      });
      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        const next = loc ? allowed(new URL(loc, current).toString()) : null;
        if (!next) {
          res.status(403).end();
          return;
        }
        current = next.toString();
        continue;
      }
      upstream = resp;
      break;
    }
    if (!upstream || !upstream.ok) {
      res.status(404).end();
      return;
    }
    const type = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!type.startsWith('image/')) {
      res.status(415).end();
      return;
    }
    const buf = await upstream.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > 3 * 1024 * 1024) {
      res.status(413).end();
      return;
    }
    res.setHeader('Content-Type', type.split(';')[0]);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(Buffer.from(buf));
  } catch {
    res.status(502).end();
  } finally {
    clearTimeout(timer);
  }
}
