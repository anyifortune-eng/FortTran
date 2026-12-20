import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { BLUEPRINT_LIMITS, clampString, clampUrl, isValidId } from '../lib/validation';
import type { ContactEntry, InboxItem, PublicProfile, StatusUpdateRecord } from '../types/chat';
import { uploadStatusMediaToStorage } from './storageService';

const STATUS_TTL_MS = 24 * 60 * 60 * 1000;

export function makeStatusId(): string {
  return `st_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function gatherViewerUids(
  authorUid: string,
  visibility: 'public' | 'contacts' | 'custom',
  contacts: ContactEntry[],
  inboxItems: InboxItem[],
  customViewerUids?: string[],
): Promise<string[]> {
  const uidSet = new Set<string>();
  uidSet.add(authorUid);

  if (visibility === 'custom') {
    for (const uid of customViewerUids || []) {
      if (uid && isValidId(uid)) uidSet.add(uid);
      if (uidSet.size >= 100) break;
    }
    return Array.from(uidSet).slice(0, 100);
  }

  for (const c of contacts) {
    if (c.contactUid && isValidId(c.contactUid)) {
      uidSet.add(c.contactUid);
    }
  }

  if (visibility === 'contacts') {
    return Array.from(uidSet).slice(0, 100);
  }

  const groupIds: string[] = [];
  for (const item of inboxItems) {
    if (item.peerUid && isValidId(item.peerUid)) {
      uidSet.add(item.peerUid);
    }
    if (item.type === 'group' && groupIds.length < 5) {
      groupIds.push(item.chatId);
    }
  }

  if (groupIds.length > 0 && uidSet.size < 95) {
    const memberResults = await Promise.allSettled(
      groupIds.map((gid) => getDocs(query(collection(db, 'chats', gid, 'members'), limit(25)))),
    );
    for (const res of memberResults) {
      if (res.status === 'fulfilled') {
        for (const d of res.value.docs) {
          if (isValidId(d.id)) {
            uidSet.add(d.id);
          }
          if (uidSet.size >= 100) break;
        }
      }
      if (uidSet.size >= 100) break;
    }
  }

  return Array.from(uidSet).slice(0, 100);
}

export async function postStatusUpdate(params: {
  author: PublicProfile;
  text: string;
  bgColor: string;
  imageUrl?: string;
  imageMime?: string;
  expiryHours?: number;
  visibility?: 'public' | 'contacts' | 'custom';
  customViewerUids?: string[];
  contacts: ContactEntry[];
  inboxItems: InboxItem[];
}): Promise<string> {
  const {
    author,
    text,
    bgColor,
    imageUrl = '',
    imageMime = 'image/webp',
    expiryHours = 24,
    visibility = 'public',
    customViewerUids,
    contacts,
    inboxItems,
  } = params;
  const cleanText = clampString(text, BLUEPRINT_LIMITS.STATUS_TEXT_MAX);
  if (!cleanText && !imageUrl) {
    throw new Error('Add text or a photo before posting a status.');
  }

  const statusId = makeStatusId();
  let finalImageUrl = '';
  if (imageUrl) {
    finalImageUrl = await uploadStatusMediaToStorage({
      authorUid: author.uid,
      statusId,
      mediaUrl: imageUrl,
      mediaMime: imageMime,
    });
    if (finalImageUrl.length > BLUEPRINT_LIMITS.MEDIA_URL_MAX) {
      throw new Error('Status image is too large. Please pick a smaller image.');
    }
  }

  const viewerUids = await gatherViewerUids(
    author.uid,
    visibility,
    contacts,
    inboxItems,
    customViewerUids,
  );
  const clampedHours = Math.max(1, Math.min(168, Math.round(expiryHours || 24)));
  const expiresAtMs = Date.now() + clampedHours * 60 * 60 * 1000;

  try {
    await setDoc(doc(db, 'statuses', statusId), {
      id: statusId,
      authorUid: author.uid,
      authorName: clampString(author.displayName || 'FortTran User', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      authorPhotoURL: clampUrl(author.photoURL),
      text: cleanText,
      bgColor: clampString(bgColor || '#3B5BDB', 20) || '#3B5BDB',
      imageUrl: finalImageUrl,
      visibility,
      viewerUids,
      seenBy: { [author.uid]: true },
      expiresAtMs,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `statuses/${statusId}`);
  }

  return statusId;
}

export async function deleteStatusUpdateById(statusId: string): Promise<void> {
  if (!isValidId(statusId)) return;
  try {
    await deleteDoc(doc(db, 'statuses', statusId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `statuses/${statusId}`);
  }
}

export async function markStatusSeen(statusId: string, viewerUid: string): Promise<void> {
  if (!isValidId(statusId) || !isValidId(viewerUid)) return;
  try {
    await updateDoc(doc(db, 'statuses', statusId), {
      [`seenBy.${viewerUid}`]: true,
    });
  } catch {
    // non-fatal if status already expired or viewer was already recorded
  }
}

export function subscribeVisibleStatuses(
  currentUid: string,
  onChange: (statuses: StatusUpdateRecord[]) => void,
): () => void {
  const path = 'statuses';
  const scopedQ = query(
    collection(db, 'statuses'),
    where('viewerUids', 'array-contains', currentUid),
    limit(60),
  );
  const publicQ = query(
    collection(db, 'statuses'),
    where('visibility', '==', 'public'),
    limit(60),
  );

  let scopedItems: StatusUpdateRecord[] = [];
  let publicItems: StatusUpdateRecord[] = [];

  const emitMerged = () => {
    const nowMs = Date.now();
    const map = new Map<string, StatusUpdateRecord>();
    for (const item of [...scopedItems, ...publicItems]) {
      if (item.expiresAtMs > nowMs) {
        map.set(item.id, item);
      }
    }
    const merged = Array.from(map.values()).sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
    onChange(merged);
  };

  const unsubScoped = onSnapshot(
    scopedQ,
    (snap) => {
      scopedItems = snap.docs.map((d) => d.data() as StatusUpdateRecord);
      emitMerged();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );

  const unsubPublic = onSnapshot(
    publicQ,
    (snap) => {
      publicItems = snap.docs.map((d) => d.data() as StatusUpdateRecord);
      emitMerged();
    },
    () => {
      // ignore if public index/rules transition; scoped updates still display
    },
  );

  return () => {
    unsubScoped();
    unsubPublic();
  };
}
