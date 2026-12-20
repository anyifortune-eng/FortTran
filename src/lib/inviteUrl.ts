import { safeGetStorage, safeRemoveStorage, safeSetStorage } from './safeStorage';
import { normalizeHandle } from './validation';

const PENDING_INVITE_KEY = 'fortran_pending_invite';

/**
 * Resolves the public application origin for invite links.
 * - On custom domains, Vercel (*.vercel.app), or localhost: uses window.location.origin.
 * - Inside AI Studio's private dev preview (ais-dev-*.run.app): maps to the public
 *   published app origin (ais-pre-*.run.app) so recipients open FortTran directly
 *   without hitting Google AI Studio's developer workbench.
 */
export function getPublicAppOrigin(): string {
  if (typeof window === 'undefined') return '';
  const { protocol, host, origin } = window.location;
  if (host.startsWith('ais-dev-')) {
    return `${protocol}//${host.replace(/^ais-dev-/, 'ais-pre-')}`;
  }
  return origin;
}

export function buildInviteUrl(handle: string): string {
  const cleanHandle = normalizeHandle(handle) || handle.trim();
  const base = getPublicAppOrigin();
  return `${base}/?chat=${encodeURIComponent(cleanHandle)}`;
}

export function isPreviewDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname.startsWith('ais-dev-');
}

export function capturePendingInviteFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('chat')?.trim();
  if (raw) {
    safeSetStorage(PENDING_INVITE_KEY, raw);
    return raw;
  }
  return safeGetStorage(PENDING_INVITE_KEY);
}

export function getPendingInvite(): string | null {
  return safeGetStorage(PENDING_INVITE_KEY);
}

export function clearPendingInvite(): void {
  safeRemoveStorage(PENDING_INVITE_KEY);
}
