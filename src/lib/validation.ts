import { DEFAULT_COUNTRY_CODE, normalizePhoneToE164 } from '../utils/phoneUtils';

// Validation constants synchronized verbatim with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  HANDLE_MIN: 3,
  HANDLE_MAX: 32,
  HANDLE_PATTERN: /^[a-z0-9_]+$/,
  PHONE_MAX: 24,
  PHONE_PATTERN: /^\+[1-9][0-9]{6,14}$/,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 60,
  PHOTO_URL_MAX: 65000,
  ABOUT_MAX: 140,
  EMAIL_MAX: 160,
  PUBLIC_KEY_MAX: 600,
  CHAT_TITLE_MAX: 80,
  CHAT_DESC_MAX: 300,
  LAST_MESSAGE_TEXT_MAX: 500,
  MESSAGE_TEXT_MAX: 4000,
  CIPHERTEXT_MAX: 12000,
  IV_MAX: 64,
  REPLY_TEXT_MAX: 240,
  POLL_QUESTION_MAX: 200,
  POLL_OPTIONS_MAX: 10,
  POLL_OPTION_MAX: 80,
  MEDIA_URL_MAX: 260000,
  MEDIA_MIME_MAX: 64,
  MEDIA_DURATION_MAX: 300,
  SDP_MAX: 16000,
  CANDIDATE_MAX: 2000,
  REPORT_DETAILS_MAX: 1000,
  ANNOUNCEMENT_TITLE_MAX: 100,
  ANNOUNCEMENT_BODY_MAX: 1000,
  STATUS_TEXT_MAX: 500,
} as const;

export function sanitizeId(id: string): string {
  return id.trim().slice(0, BLUEPRINT_LIMITS.ID_MAX);
}

export function isValidId(id: string): boolean {
  return (
    id.length >= 1 &&
    id.length <= BLUEPRINT_LIMITS.ID_MAX &&
    BLUEPRINT_LIMITS.ID_PATTERN.test(id)
  );
}

export function normalizeHandle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, BLUEPRINT_LIMITS.HANDLE_MAX);
}

export function isValidHandle(handle: string): boolean {
  return (
    handle.length >= BLUEPRINT_LIMITS.HANDLE_MIN &&
    handle.length <= BLUEPRINT_LIMITS.HANDLE_MAX &&
    BLUEPRINT_LIMITS.HANDLE_PATTERN.test(handle)
  );
}

export function normalizePhone(raw: string, defaultCountryCode = DEFAULT_COUNTRY_CODE): string {
  return normalizePhoneToE164(raw, defaultCountryCode).slice(0, BLUEPRINT_LIMITS.PHONE_MAX);
}

export function isValidPhone(normalizedPhone: string): boolean {
  return BLUEPRINT_LIMITS.PHONE_PATTERN.test(normalizedPhone);
}

export function looksLikePhoneQuery(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('@') || trimmed.startsWith('uid:')) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && /^[+\d\s().-]+$/.test(trimmed);
}

export async function hashPhone(normalizedPhone: string): Promise<string> {
  const data = new TextEncoder().encode(normalizedPhone);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function clampUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.length > BLUEPRINT_LIMITS.PHOTO_URL_MAX) return '';
  return trimmed;
}
