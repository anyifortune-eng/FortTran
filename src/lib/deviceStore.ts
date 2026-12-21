import { useSyncExternalStore } from 'react';
import { safeGetStorage, safeSetStorage } from './safeStorage';

/**
 * Device-local preferences and queues for FortTran's free-tier features.
 *
 * Everything here lives in the browser's localStorage, so it costs nothing,
 * works offline, and needs no Firestore rule changes. It is per signed-in user
 * on this device.
 */

export type DataSaverMode = 'off' | 'auto' | 'on';

export interface ChatFolder {
  id: string;
  name: string;
  chatIds: string[];
}

export interface ScheduledMessage {
  id: string;
  chatId: string;
  chatTitle: string;
  peerUid: string;
  memberUids: string[];
  text: string;
  sendAtMs: number;
  createdAtMs: number;
  status: 'pending' | 'failed';
  lastError?: string;
}

export interface MessageReminder {
  id: string;
  chatId: string;
  chatTitle: string;
  messageId: string;
  preview: string;
  remindAtMs: number;
}

export interface DeviceState {
  dataSaverMode: DataSaverMode;
  /** Peers whose direct chats have been accepted (not treated as message requests). */
  acceptedPeerUids: string[];
  /** Set once the existing inbox has been grandfathered in as accepted. */
  requestsSeeded: boolean;
  /** Treat messages from people not in your contacts as requests. */
  messageRequestsEnabled: boolean;
  folders: ChatFolder[];
  scheduled: ScheduledMessage[];
  reminders: MessageReminder[];
  /** Approximate bytes of media this device loaded, for the data-usage meter. */
  mediaBytesLoaded: number;
  mediaBytesSaved: number;
}

const DEFAULT_STATE: DeviceState = {
  dataSaverMode: 'auto',
  acceptedPeerUids: [],
  requestsSeeded: false,
  messageRequestsEnabled: true,
  folders: [],
  scheduled: [],
  reminders: [],
  mediaBytesLoaded: 0,
  mediaBytesSaved: 0,
};

const KEY_PREFIX = 'forttran_device_v1_';
let currentUid = 'guest';
let state: DeviceState = load(currentUid);
const listeners = new Set<() => void>();

function load(uid: string): DeviceState {
  const raw = safeGetStorage(`${KEY_PREFIX}${uid}`);
  if (!raw) return { ...DEFAULT_STATE };
  try {
    const parsed = JSON.parse(raw) as Partial<DeviceState>;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      dataSaverMode:
        parsed.dataSaverMode === 'off' || parsed.dataSaverMode === 'on'
          ? parsed.dataSaverMode
          : 'auto',
      acceptedPeerUids: Array.isArray(parsed.acceptedPeerUids) ? parsed.acceptedPeerUids : [],
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      scheduled: Array.isArray(parsed.scheduled) ? parsed.scheduled : [],
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function persist() {
  safeSetStorage(`${KEY_PREFIX}${currentUid}`, JSON.stringify(state));
}

function emit() {
  for (const l of listeners) l();
}

export function setDeviceStoreUser(uid: string | null) {
  const next = uid || 'guest';
  if (next === currentUid) return;
  currentUid = next;
  state = load(next);
  emit();
}

export function getDeviceState(): DeviceState {
  return state;
}

export function updateDeviceState(updater: (prev: DeviceState) => DeviceState) {
  state = updater(state);
  persist();
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Keep multiple tabs in sync.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === `${KEY_PREFIX}${currentUid}`) {
      state = load(currentUid);
      emit();
    }
  });
}

export function useDeviceState(): DeviceState {
  return useSyncExternalStore(subscribe, getDeviceState, getDeviceState);
}

export function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/* ---------------- Message requests ---------------- */

export function acceptPeer(peerUid: string) {
  if (!peerUid) return;
  updateDeviceState((prev) =>
    prev.acceptedPeerUids.includes(peerUid)
      ? prev
      : { ...prev, acceptedPeerUids: [...prev.acceptedPeerUids, peerUid].slice(-2000) },
  );
}

export function seedAcceptedPeers(peerUids: string[]) {
  updateDeviceState((prev) => {
    if (prev.requestsSeeded) return prev;
    const merged = Array.from(new Set([...prev.acceptedPeerUids, ...peerUids.filter(Boolean)]));
    return { ...prev, acceptedPeerUids: merged.slice(-2000), requestsSeeded: true };
  });
}

/* ---------------- Folders ---------------- */

export function createFolder(name: string, chatIds: string[]): ChatFolder {
  const folder: ChatFolder = {
    id: makeLocalId('fld'),
    name: name.trim().slice(0, 24) || 'Folder',
    chatIds,
  };
  updateDeviceState((prev) => ({ ...prev, folders: [...prev.folders, folder].slice(0, 12) }));
  return folder;
}

export function updateFolder(id: string, patch: Partial<Omit<ChatFolder, 'id'>>) {
  updateDeviceState((prev) => ({
    ...prev,
    folders: prev.folders.map((f) =>
      f.id === id
        ? { ...f, ...patch, name: (patch.name ?? f.name).trim().slice(0, 24) || f.name }
        : f,
    ),
  }));
}

export function deleteFolder(id: string) {
  updateDeviceState((prev) => ({ ...prev, folders: prev.folders.filter((f) => f.id !== id) }));
}

/* ---------------- Scheduled messages ---------------- */

export function addScheduledMessage(
  msg: Omit<ScheduledMessage, 'id' | 'createdAtMs' | 'status'>,
): ScheduledMessage {
  const item: ScheduledMessage = {
    ...msg,
    id: makeLocalId('sch'),
    createdAtMs: Date.now(),
    status: 'pending',
  };
  updateDeviceState((prev) => ({ ...prev, scheduled: [...prev.scheduled, item] }));
  return item;
}

export function removeScheduledMessage(id: string) {
  updateDeviceState((prev) => ({ ...prev, scheduled: prev.scheduled.filter((s) => s.id !== id) }));
}

export function markScheduledFailed(id: string, error: string) {
  updateDeviceState((prev) => ({
    ...prev,
    scheduled: prev.scheduled.map((s) =>
      s.id === id ? { ...s, status: 'failed', lastError: error.slice(0, 160) } : s,
    ),
  }));
}

/* ---------------- Reminders ---------------- */

export function addReminder(rem: Omit<MessageReminder, 'id'>): MessageReminder {
  const item: MessageReminder = { ...rem, id: makeLocalId('rem') };
  updateDeviceState((prev) => ({ ...prev, reminders: [...prev.reminders, item].slice(-200) }));
  return item;
}

export function removeReminder(id: string) {
  updateDeviceState((prev) => ({ ...prev, reminders: prev.reminders.filter((r) => r.id !== id) }));
}

/* ---------------- Data usage meter ---------------- */

export function recordMediaBytes(loaded: number, saved = 0) {
  if (loaded <= 0 && saved <= 0) return;
  updateDeviceState((prev) => ({
    ...prev,
    mediaBytesLoaded: prev.mediaBytesLoaded + Math.max(0, loaded),
    mediaBytesSaved: prev.mediaBytesSaved + Math.max(0, saved),
  }));
}
