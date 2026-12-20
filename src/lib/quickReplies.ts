import { safeGetStorage, safeSetStorage } from './safeStorage';

export interface QuickReplyItem {
  id: string;
  shortcut: string;
  text: string;
}

const DEFAULT_QUICK_REPLIES: QuickReplyItem[] = [
  { id: 'qr_thanks', shortcut: 'thanks', text: 'Thanks so much! I will follow up shortly.' },
  { id: 'qr_omw', shortcut: 'omw', text: 'On my way now — see you soon!' },
  { id: 'qr_call', shortcut: 'call', text: 'Are you free for a quick call in a few minutes?' },
];

function storageKey(uid: string): string {
  return `fortran_quick_replies_${uid}`;
}

export function normalizeShortcut(raw: string): string {
  return raw
    .trim()
    .replace(/^\/+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 20);
}

export function loadQuickReplies(uid: string | null | undefined): QuickReplyItem[] {
  if (!uid) return [];
  const raw = safeGetStorage(storageKey(uid));
  if (raw === null) {
    return DEFAULT_QUICK_REPLIES.map((item) => ({ ...item }));
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is QuickReplyItem =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof (entry as QuickReplyItem).id === 'string' &&
          typeof (entry as QuickReplyItem).shortcut === 'string' &&
          typeof (entry as QuickReplyItem).text === 'string',
      )
      .map((entry) => ({
        id: entry.id,
        shortcut: normalizeShortcut(entry.shortcut),
        text: entry.text.slice(0, 500),
      }))
      .filter((entry) => entry.shortcut.length >= 1 && entry.text.trim().length >= 1);
  } catch {
    return [];
  }
}

export function saveQuickReplies(uid: string, items: QuickReplyItem[]): void {
  const clean = items
    .map((item) => ({
      id: item.id,
      shortcut: normalizeShortcut(item.shortcut),
      text: item.text.trim().slice(0, 500),
    }))
    .filter((item) => item.shortcut.length >= 1 && item.text.length >= 1)
    .slice(0, 50);
  safeSetStorage(storageKey(uid), JSON.stringify(clean));
}

export function filterQuickReplies(items: QuickReplyItem[], query: string): QuickReplyItem[] {
  const q = normalizeShortcut(query);
  if (!q) return items.slice(0, 6);
  return items
    .filter(
      (item) =>
        item.shortcut.startsWith(q) ||
        item.shortcut.includes(q) ||
        item.text.toLowerCase().includes(q),
    )
    .slice(0, 6);
}
