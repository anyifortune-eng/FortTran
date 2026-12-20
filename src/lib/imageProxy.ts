const TRUSTED_IMAGE_HOST_SUFFIXES = [
  'bing.com',
  'bing.net',
  'wikimedia.org',
  'wikipedia.org',
  'bbci.co.uk',
  'googleusercontent.com',
  'gstatic.com',
];

export function isProxiedImageHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return TRUSTED_IMAGE_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`),
    );
  } catch {
    return false;
  }
}

export function getProxiedImageUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/image-proxy?')) return trimmed;
  if (isProxiedImageHost(trimmed)) {
    return `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}
