export const ADMIN_EMAILS = [
  'anyifortune6@gmail.com',
  'anyifortune33@gmail.com',
] as const;

export const ADMIN_PHONES = [
  '+2348122064660',
  '+2348053991185',
] as const;

export const SECONDARY_ADMIN_EMAILS = [
  'edikanudokop29@gmail.com',
  'tonytriumphanyi@gmail.com',
] as const;

function normalizePhoneToE164Pure(raw: string, defaultCountryCode = '+234'): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (hasPlus) return `+${digits}`.slice(0, 24);
  if (digits.startsWith('00')) return `+${digits.slice(2)}`.slice(0, 24);
  const ccDigits = defaultCountryCode.replace(/\D/g, '') || '234';
  if (digits.startsWith(ccDigits) && digits.length >= ccDigits.length + 7) {
    return `+${digits}`.slice(0, 24);
  }
  const localDigits = digits.startsWith('0') ? digits.slice(1) : digits;
  return `+${ccDigits}${localDigits}`.slice(0, 24);
}

export function adminEmailToDocId(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .slice(0, 128);
}

export function isPrimaryAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export function isPrimaryAdminPhone(phone?: string | null): boolean {
  if (!phone) return false;
  const normalized = normalizePhoneToE164Pure(phone, '+234');
  return (ADMIN_PHONES as readonly string[]).includes(normalized);
}

export function isPrimaryAdmin(
  email?: string | null,
  phone?: string | null,
): boolean {
  return isPrimaryAdminEmail(email) || isPrimaryAdminPhone(phone);
}

export function isSecondaryAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (SECONDARY_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

// Primary-only aliases preserved for backward compatibility so revocable secondary
// admins never bypass the Firestore revocation check.
export function isWhitelistedAdminEmail(email?: string | null): boolean {
  return isPrimaryAdminEmail(email);
}

export function isWhitelistedAdminPhone(phone?: string | null): boolean {
  return isPrimaryAdminPhone(phone);
}

export function isWhitelistedAdmin(
  email?: string | null,
  phone?: string | null,
): boolean {
  return isPrimaryAdmin(email, phone);
}

