const LEGACY_ENCRYPTED_PLACEHOLDERS = new Set([
  'encrypted message',
  'message unavailable from an earlier device key',
  'message unavailable from an earlier key session',
  '[message unavailable from an earlier key session]',
  '[message unavailable]',
]);

export function isLegacyEncryptedPlaceholder(text?: string | null): boolean {
  if (!text) return false;
  return LEGACY_ENCRYPTED_PLACEHOLDERS.has(text.trim().toLowerCase());
}

export function stripLegacyPlaceholder(text?: string | null): string {
  if (!text) return '';
  return isLegacyEncryptedPlaceholder(text) ? '' : text;
}
