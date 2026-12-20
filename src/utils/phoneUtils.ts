import { COUNTRY_CODES } from '../data/themesAndWallpapers';
import { buildInviteUrl } from '../lib/inviteUrl';

export const DEFAULT_COUNTRY_CODE = '+234';
const E164_REGEX = /^\+[1-9][0-9]{6,14}$/;

/**
 * Normalizes any local or international phone number into strict E.164 format.
 * Examples (defaultCountryCode = '+234'):
 *  - "08012345678"   -> "+2348012345678"
 *  - "801 234 5678"  -> "+2348012345678"
 *  - "+2348012345678"-> "+2348012345678"
 *  - "00447911123456"-> "+447911123456"
 */
export function normalizePhoneToE164(
  raw: string,
  defaultCountryCode = DEFAULT_COUNTRY_CODE,
): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  if (hasPlus) {
    return `+${digits}`.slice(0, 24);
  }

  if (digits.startsWith('00')) {
    return `+${digits.slice(2)}`.slice(0, 24);
  }

  const ccDigits = defaultCountryCode.replace(/\D/g, '') || '234';
  if (digits.startsWith(ccDigits) && digits.length >= ccDigits.length + 7) {
    return `+${digits}`.slice(0, 24);
  }

  const localDigits = digits.startsWith('0') ? digits.slice(1) : digits;
  return `+${ccDigits}${localDigits}`.slice(0, 24);
}

export function isValidE164Phone(normalized: string): boolean {
  return E164_REGEX.test(normalized);
}

export function splitE164Phone(e164: string): {
  countryCode: string;
  nationalNumber: string;
} {
  if (!e164 || !e164.startsWith('+')) {
    return { countryCode: DEFAULT_COUNTRY_CODE, nationalNumber: e164 || '' };
  }
  const sortedCodes = [...COUNTRY_CODES]
    .map((c) => c.code)
    .sort((a, b) => b.length - a.length);
  for (const code of sortedCodes) {
    if (e164.startsWith(code)) {
      return {
        countryCode: code,
        nationalNumber: e164.slice(code.length),
      };
    }
  }
  return { countryCode: DEFAULT_COUNTRY_CODE, nationalNumber: e164 };
}

export function formatPhoneDisplay(e164: string): string {
  if (!e164) return '';
  const { countryCode, nationalNumber } = splitE164Phone(e164);
  if (!nationalNumber || nationalNumber.startsWith('+')) return e164;
  const grouped = nationalNumber.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
  return `${countryCode} ${grouped}`;
}

export function buildPhoneInvitePayload(
  senderName: string,
  senderHandle: string,
  targetPhoneE164?: string,
): {
  url: string;
  shareText: string;
  smsHref: string;
} {
  const url = buildInviteUrl(senderHandle);
  const shareText = `Hey! Join me on FortTran to chat, voice call, and share photos fast. Tap my link to message me directly: ${url}`;
  const recipient = targetPhoneE164 ? encodeURIComponent(targetPhoneE164) : '';
  const smsHref = `sms:${recipient}?&body=${encodeURIComponent(shareText)}`;
  return {
    url,
    shareText,
    smsHref,
  };
}
