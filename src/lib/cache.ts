import { Timestamp } from 'firebase/firestore';
import { safeGetStorage, safeSetStorage } from './safeStorage';
import type { ChatMessage, ContactEntry, InboxItem, PublicProfile } from '../types/chat';

interface SerializedTimestamp {
  __ts: number;
}

function serializeValue(val: unknown): unknown {
  if (val instanceof Timestamp) {
    return { __ts: val.toMillis() } satisfies SerializedTimestamp;
  }
  if (Array.isArray(val)) {
    return val.map(serializeValue);
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeValue(v);
    }
    return out;
  }
  return val;
}

function deserializeValue<T>(val: unknown): T {
  if (Array.isArray(val)) {
    return val.map((item) => deserializeValue(item)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.__ts === 'number' && Object.keys(obj).length === 1) {
      return Timestamp.fromMillis(obj.__ts) as unknown as T;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = deserializeValue(v);
    }
    return out as T;
  }
  return val as T;
}

export interface CachedUserSession {
  profile: PublicProfile;
  phoneNumber: string;
}

export function loadCachedUserSession(uid: string): CachedUserSession | null {
  try {
    const raw = safeGetStorage(`fortran_user_cache_${uid}`);
    if (!raw) return null;
    return deserializeValue<CachedUserSession>(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCachedUserSession(uid: string, data: CachedUserSession): void {
  try {
    safeSetStorage(`fortran_user_cache_${uid}`, JSON.stringify(serializeValue(data)));
  } catch {
    // ignore storage quota errors
  }
}

export function loadCachedInbox(uid: string): InboxItem[] | null {
  try {
    const raw = safeGetStorage(`fortran_inbox_cache_${uid}`);
    if (!raw) return null;
    const parsed = deserializeValue<InboxItem[]>(JSON.parse(raw));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCachedInbox(uid: string, items: InboxItem[]): void {
  try {
    safeSetStorage(
      `fortran_inbox_cache_${uid}`,
      JSON.stringify(serializeValue(items.slice(0, 40))),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function loadCachedContacts(uid: string): ContactEntry[] {
  try {
    const raw = safeGetStorage(`fortran_contacts_cache_${uid}`);
    if (!raw) return [];
    const parsed = deserializeValue<ContactEntry[]>(JSON.parse(raw));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedContacts(uid: string, items: ContactEntry[]): void {
  try {
    safeSetStorage(
      `fortran_contacts_cache_${uid}`,
      JSON.stringify(serializeValue(items.slice(0, 50))),
    );
  } catch {
    // ignore
  }
}

export function loadCachedActiveChatId(uid: string): string | null {
  return safeGetStorage(`fortran_active_chat_${uid}`);
}

export function saveCachedActiveChatId(uid: string, chatId: string | null): void {
  if (chatId) {
    safeSetStorage(`fortran_active_chat_${uid}`, chatId);
  }
}

export function clearCachedActiveChatId(uid: string): void {
  safeSetStorage(`fortran_active_chat_${uid}`, '');
}

// Fast in-memory LRU cache for instant 0ms chat thread switching
const messageMemoryCache = new Map<string, ChatMessage[]>();

export function getCachedChatMessages(chatId: string): ChatMessage[] | null {
  return messageMemoryCache.get(chatId) ?? null;
}

export function setCachedChatMessages(chatId: string, messages: ChatMessage[]): void {
  if (messageMemoryCache.size > 25 && !messageMemoryCache.has(chatId)) {
    const firstKey = messageMemoryCache.keys().next().value;
    if (firstKey) messageMemoryCache.delete(firstKey);
  }
  messageMemoryCache.set(chatId, messages.slice(-60));
}

export function clearCachedChatMessages(chatId: string): void {
  messageMemoryCache.delete(chatId);
}
