import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '../firebase';
import { clearCachedChatMessages } from '../lib/cache';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import {
  BLUEPRINT_LIMITS,
  clampString,
  clampUrl,
  hashPhone,
  isValidHandle,
  isValidId,
  isValidPhone,
  looksLikePhoneQuery,
  normalizeHandle,
  normalizePhone,
} from '../lib/validation';
import type {
  ChatMember,
  ChatMessage,
  PrivateUser,
  PublicProfile,
  ThemeMode,
  UserSettings,
} from '../types/chat';
import { DEFAULT_COUNTRY_CODE } from '../utils/phoneUtils';
import { uploadChatMediaToStorage } from './storageService';
import { DEFAULT_USER_SETTINGS, mergeUserSettings } from './userService';

export function makeMessageId(): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function fetchOlderMessages(
  chatId: string,
  oldestDoc: QueryDocumentSnapshot,
  pageSize = 40,
): Promise<{ messages: ChatMessage[]; oldestDoc: QueryDocumentSnapshot | null; hasMore: boolean }> {
  const q = query(
    collection(db, 'chats', chatId, 'messages'),
    orderBy('createdAt', 'desc'),
    startAfter(oldestDoc),
    limit(pageSize),
  );
  try {
    const snap = await getDocs(q);
    const messages: ChatMessage[] = snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ChatMessage, 'id'>),
      }))
      .reverse();
    return {
      messages,
      oldestDoc: snap.docs[snap.docs.length - 1] ?? null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `chats/${chatId}/messages`);
  }
}

function makeGroupId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 18)
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `grp_${rand}`;
}

export function makeDirectChatId(uidA: string, uidB: string): string {
  const sorted = [uidA, uidB].sort();
  return `dm_${sorted[0]}_${sorted[1]}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
}

export function makeSelfChatId(uid: string): string {
  return `self_${uid}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
}

async function pickAvailableHandle(user: User): Promise<string> {
  const baseSource = user.email?.split('@')[0] || user.displayName || 'user';
  let base = normalizeHandle(baseSource);
  if (base.length < BLUEPRINT_LIMITS.HANDLE_MIN) {
    base = `user_${user.uid.slice(0, 6).toLowerCase()}`;
  }
  const suffix = user.uid.slice(0, 4).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  const candidates = [
    base,
    `${base.slice(0, 26)}_${suffix}`,
    `u_${user.uid.slice(0, 10).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`,
  ];

  for (const candidate of candidates) {
    if (!isValidHandle(candidate)) continue;
    try {
      const snap = await getDoc(doc(db, 'handles', candidate));
      if (!snap.exists()) {
        return candidate;
      }
    } catch {
      // ignore and try next candidate
    }
  }
  return `u_${Date.now().toString(36)}`.slice(0, BLUEPRINT_LIMITS.HANDLE_MAX);
}

export async function provisionUserAndSelfChat(
  user: User,
  options?: { allowSignups?: boolean; isAdmin?: boolean },
): Promise<{
  profile: PublicProfile;
  theme: ThemeMode;
  phoneNumber: string;
  settings: UserSettings;
  accountStatus: 'active' | 'suspended';
}> {
  const uid = user.uid;
  const profileRef = doc(db, 'publicProfiles', uid);
  const privateRef = doc(db, 'privateUsers', uid);

  let existingProfile: PublicProfile | null = null;
  let theme: ThemeMode = 'light';
  let phoneNumber = user.phoneNumber ? normalizePhone(user.phoneNumber, DEFAULT_COUNTRY_CODE) : '';
  let settings: UserSettings = { ...DEFAULT_USER_SETTINGS };
  let accountStatus: 'active' | 'suspended' = 'active';
  let privateExists = false;
  let needsPhoneBackfill = false;

  try {
    const [pubSnap, privSnap] = await Promise.all([getDoc(profileRef), getDoc(privateRef)]);
    if (pubSnap.exists()) {
      existingProfile = pubSnap.data() as PublicProfile;
      if (existingProfile.accountStatus === 'suspended') {
        accountStatus = 'suspended';
      }
    }
    if (privSnap.exists()) {
      privateExists = true;
      const privData = privSnap.data() as Partial<PrivateUser>;
      if (privData.theme === 'dark' || privData.theme === 'light') {
        theme = privData.theme;
      }
      if (typeof privData.phoneNumber === 'string' && privData.phoneNumber) {
        phoneNumber = privData.phoneNumber;
      } else if (typeof privData.phoneNumber !== 'string') {
        needsPhoneBackfill = true;
      }
      if (privData.settings) {
        settings = mergeUserSettings(privData.settings);
      }
      if (privData.accountStatus === 'suspended') {
        accountStatus = 'suspended';
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `publicProfiles/${uid}`);
  }

  const displayName = clampString(
    user.displayName || user.email?.split('@')[0] || user.phoneNumber || 'FortTran User',
    BLUEPRINT_LIMITS.DISPLAY_NAME_MAX,
  );
  const photoURL = clampUrl(user.photoURL);
  const email = clampString(user.email || '', BLUEPRINT_LIMITS.EMAIL_MAX);

  if (!existingProfile) {
    if (options?.allowSignups === false && !options?.isAdmin) {
      throw new Error('New account registrations are temporarily paused by an administrator.');
    }
    const handle = await pickAvailableHandle(user);
    const batch = writeBatch(db);

    batch.set(profileRef, {
      uid,
      displayName,
      handle,
      photoURL,
      about: 'Hey there! I am using FortTran.',
      isOnline: true,
      lastSeen: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(privateRef, {
      uid,
      email,
      phoneNumber,
      theme: 'light',
      settings,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'handles', handle), {
      uid,
      displayName,
      createdAt: serverTimestamp(),
    });

    if (phoneNumber && isValidPhone(phoneNumber)) {
      const pHash = await hashPhone(phoneNumber);
      batch.set(doc(db, 'phoneIndex', pHash), {
        uid,
        displayName,
        createdAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `publicProfiles/${uid}`);
    }

    const freshProfile: PublicProfile = {
      uid,
      displayName,
      handle,
      photoURL,
      about: 'Hey there! I am using FortTran.',
      isOnline: true,
      lastSeen: null,
      createdAt: null,
      updatedAt: null,
      accountStatus: 'active',
    };

    await ensureSelfChat(freshProfile);
    return { profile: freshProfile, theme: 'light', phoneNumber, settings, accountStatus: 'active' };
  }

  if (!privateExists) {
    try {
      await setDoc(privateRef, {
        uid,
        email,
        phoneNumber,
        theme,
        settings,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `privateUsers/${uid}`);
    }
  } else if (needsPhoneBackfill) {
    try {
      await updateDoc(privateRef, {
        phoneNumber,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `privateUsers/${uid}`);
    }
  }

  if (accountStatus !== 'suspended') {
    try {
      await updateDoc(profileRef, {
        isOnline: true,
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${uid}`);
    }
  }

  await ensureSelfChat(existingProfile);
  return {
    profile: { ...existingProfile, isOnline: accountStatus !== 'suspended' },
    theme,
    phoneNumber,
    settings,
    accountStatus,
  };
}

export async function ensureSelfChat(profile: PublicProfile): Promise<string> {
  const selfChatId = makeSelfChatId(profile.uid);
  const inboxRef = doc(db, 'userChats', profile.uid, 'inbox', selfChatId);

  try {
    const inboxSnap = await getDoc(inboxRef);
    if (inboxSnap.exists()) return selfChatId;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `userChats/${profile.uid}/inbox/${selfChatId}`);
  }

  const welcomeId = makeMessageId();
  const welcomeText = 'Welcome to FortTran. Drop personal notes, links, or reminders here anytime.';

  const batch = writeBatch(db);
  batch.set(doc(db, 'chats', selfChatId), {
    type: 'self',
    title: 'Message Yourself',
    description: 'Your private space for quick notes, links, and reminders.',
    photoURL: profile.photoURL,
    createdBy: profile.uid,
    lastMessageId: welcomeId,
    lastMessageText: welcomeText,
    lastMessageSenderId: profile.uid,
    lastMessageSenderName: profile.displayName,
    lastMessageAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'chats', selfChatId, 'members', profile.uid), {
    chatId: selfChatId,
    uid: profile.uid,
    role: 'admin',
    displayName: profile.displayName,
    photoURL: profile.photoURL,
    isTyping: false,
    typingUpdatedAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
  });

  batch.set(inboxRef, {
    chatId: selfChatId,
    ownerId: profile.uid,
    type: 'self',
    title: 'Message Yourself',
    photoURL: profile.photoURL,
    peerUid: profile.uid,
    lastMessageText: welcomeText,
    lastMessageSenderId: profile.uid,
    lastMessageSenderName: profile.displayName,
    lastMessageType: 'text',
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    isPinned: false,
    isMuted: false,
    isArchived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${selfChatId}`);
  }

  try {
    await setDoc(doc(db, 'chats', selfChatId, 'messages', welcomeId), {
      chatId: selfChatId,
      senderId: profile.uid,
      senderName: profile.displayName,
      senderPhotoURL: profile.photoURL,
      type: 'text',
      text: welcomeText,
      replyToId: '',
      replyToSenderName: '',
      replyToText: '',
      pollQuestion: '',
      pollOptions: [],
      pollVotes: {},
      reactions: {},
      starredBy: {},
      isEdited: false,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chats/${selfChatId}/messages/${welcomeId}`);
  }

  return selfChatId;
}

export async function setPresence(uid: string, isOnline: boolean): Promise<void> {
  if (!isValidId(uid)) return;
  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      isOnline,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal during unload/signout
  }
}

export async function updateThemePreference(uid: string, theme: ThemeMode): Promise<void> {
  try {
    await updateDoc(doc(db, 'privateUsers', uid), {
      theme,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `privateUsers/${uid}`);
  }
}

export async function updateMyPhoneNumber(
  profile: PublicProfile,
  currentPhone: string,
  nextPhoneRaw: string,
  countryCode = DEFAULT_COUNTRY_CODE,
): Promise<{ ok: true; phoneNumber: string } | { ok: false; error: string }> {
  const trimmed = nextPhoneRaw.trim();
  const normalized = trimmed ? normalizePhone(trimmed, countryCode) : '';

  if (normalized && !isValidPhone(normalized)) {
    return {
      ok: false,
      error: 'Enter a valid phone number (7–15 digits, e.g. +234 801 234 5678).',
    };
  }

  if (normalized === currentPhone) {
    return { ok: true, phoneNumber: normalized };
  }

  let newHash = '';
  if (normalized) {
    newHash = await hashPhone(normalized);
    try {
      const existingSnap = await getDoc(doc(db, 'phoneIndex', newHash));
      if (existingSnap.exists() && existingSnap.data()?.uid !== profile.uid) {
        return { ok: false, error: 'That phone number is already linked to another account.' };
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `phoneIndex/${newHash}`);
    }
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'privateUsers', profile.uid), {
    phoneNumber: normalized,
    updatedAt: serverTimestamp(),
  });

  if (currentPhone) {
    const oldHash = await hashPhone(currentPhone);
    batch.delete(doc(db, 'phoneIndex', oldHash));
  }

  if (normalized && newHash) {
    batch.set(doc(db, 'phoneIndex', newHash), {
      uid: profile.uid,
      displayName: profile.displayName,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `privateUsers/${profile.uid}`);
  }

  return { ok: true, phoneNumber: normalized };
}

export async function updateMyProfile(
  current: PublicProfile,
  updates: { displayName: string; handle: string; about: string },
): Promise<{ ok: true; profile: PublicProfile } | { ok: false; error: string }> {
  const cleanName = clampString(updates.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
  const cleanHandle = normalizeHandle(updates.handle);
  const cleanAbout = clampString(updates.about, BLUEPRINT_LIMITS.ABOUT_MAX);

  if (!cleanName) {
    return { ok: false, error: 'Display name cannot be empty.' };
  }
  if (!isValidHandle(cleanHandle)) {
    return {
      ok: false,
      error: 'Handle must be 3–32 characters using lowercase letters, numbers, or underscores.',
    };
  }

  if (cleanHandle !== current.handle) {
    try {
      const handleSnap = await getDoc(doc(db, 'handles', cleanHandle));
      if (handleSnap.exists() && handleSnap.data()?.uid !== current.uid) {
        return { ok: false, error: `@${cleanHandle} is already taken.` };
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `handles/${cleanHandle}`);
    }
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'publicProfiles', current.uid), {
    displayName: cleanName,
    handle: cleanHandle,
    photoURL: current.photoURL,
    about: cleanAbout,
    lastSeen: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (cleanHandle !== current.handle) {
    batch.delete(doc(db, 'handles', current.handle));
    batch.set(doc(db, 'handles', cleanHandle), {
      uid: current.uid,
      displayName: cleanName,
      createdAt: serverTimestamp(),
    });
  } else {
    batch.update(doc(db, 'handles', cleanHandle), {
      displayName: cleanName,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${current.uid}`);
  }

  return {
    ok: true,
    profile: {
      ...current,
      displayName: cleanName,
      handle: cleanHandle,
      about: cleanAbout,
    },
  };
}

export async function lookupUserByHandleOrId(
  rawInput: string,
  defaultCountryCode = DEFAULT_COUNTRY_CODE,
): Promise<PublicProfile | null> {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let targetUid: string | null = null;

  // 1. Phone number lookup (hashed SHA-256)
  if (looksLikePhoneQuery(trimmed)) {
    const candidates = new Set<string>();
    const withDefault = normalizePhone(trimmed, defaultCountryCode);
    if (isValidPhone(withDefault)) candidates.add(withDefault);
    // Also try treating raw digits directly as already including country code (e.g. "447911123456")
    const digitsOnly = trimmed.replace(/\D/g, '');
    if (digitsOnly.length >= 9 && !trimmed.startsWith('+')) {
      const directPlus = `+${digitsOnly}`;
      if (isValidPhone(directPlus)) candidates.add(directPlus);
    }

    for (const phoneCandidate of candidates) {
      const pHash = await hashPhone(phoneCandidate);
      try {
        const phoneSnap = await getDoc(doc(db, 'phoneIndex', pHash));
        if (phoneSnap.exists()) {
          targetUid = (phoneSnap.data() as { uid: string }).uid;
          break;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `phoneIndex/${pHash}`);
      }
    }
  }

  // 2. @handle lookup
  if (!targetUid && !trimmed.startsWith('uid:')) {
    const candidateHandle = normalizeHandle(trimmed);
    if (isValidHandle(candidateHandle)) {
      try {
        const handleSnap = await getDoc(doc(db, 'handles', candidateHandle));
        if (handleSnap.exists()) {
          targetUid = (handleSnap.data() as { uid: string }).uid;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `handles/${candidateHandle}`);
      }
    }
  }

  // 3. Direct User ID fallback
  const rawUid = trimmed.startsWith('uid:') ? trimmed.slice(4).trim() : trimmed;
  if (!targetUid && isValidId(rawUid) && !looksLikePhoneQuery(trimmed)) {
    targetUid = rawUid;
  }

  if (!targetUid) return null;

  try {
    const profileSnap = await getDoc(doc(db, 'publicProfiles', targetUid));
    if (!profileSnap.exists()) return null;
    return profileSnap.data() as PublicProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `publicProfiles/${targetUid}`);
  }
}

export async function saveContact(ownerId: string, contact: PublicProfile): Promise<void> {
  if (ownerId === contact.uid) return;
  const ref = doc(db, 'contacts', ownerId, 'entries', contact.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        displayName: contact.displayName,
        handle: contact.handle,
        photoURL: contact.photoURL,
        about: contact.about,
      });
    } else {
      await setDoc(ref, {
        ownerId,
        contactUid: contact.uid,
        displayName: contact.displayName,
        handle: contact.handle,
        photoURL: contact.photoURL,
        about: contact.about,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `contacts/${ownerId}/entries/${contact.uid}`);
  }
}

export async function removeContact(ownerId: string, contactUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'contacts', ownerId, 'entries', contactUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `contacts/${ownerId}/entries/${contactUid}`);
  }
}

export async function openOrCreateDirectChat(
  currentUser: PublicProfile,
  peer: PublicProfile,
): Promise<string> {
  if (peer.uid === currentUser.uid) {
    return ensureSelfChat(currentUser);
  }

  const chatId = makeDirectChatId(currentUser.uid, peer.uid);
  const myInboxRef = doc(db, 'userChats', currentUser.uid, 'inbox', chatId);

  try {
    const inboxSnap = await getDoc(myInboxRef);
    if (inboxSnap.exists()) {
      if (inboxSnap.data()?.isArchived) {
        await updateDoc(myInboxRef, { isArchived: false, updatedAt: serverTimestamp() });
      }
      return chatId;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `userChats/${currentUser.uid}/inbox/${chatId}`);
  }

  // If user previously deleted their inbox doc while still a member of an existing DM, restore their inbox doc directly.
  try {
    const existingChatSnap = await getDoc(doc(db, 'chats', chatId));
    if (existingChatSnap.exists()) {
      const data = existingChatSnap.data();
      await setDoc(myInboxRef, {
        chatId,
        ownerId: currentUser.uid,
        type: 'direct',
        title: clampString(peer.displayName, BLUEPRINT_LIMITS.CHAT_TITLE_MAX),
        photoURL: clampUrl(peer.photoURL),
        peerUid: peer.uid,
        lastMessageText: clampString(
          String(data?.lastMessageText || `Chat with ${peer.displayName}`),
          BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX,
        ),
        lastMessageSenderId: String(data?.lastMessageSenderId || currentUser.uid),
        lastMessageSenderName: clampString(
          String(data?.lastMessageSenderName || currentUser.displayName),
          BLUEPRINT_LIMITS.DISPLAY_NAME_MAX,
        ),
        lastMessageType: 'text',
        lastMessageAt: serverTimestamp(),
        unreadCount: 0,
        isPinned: false,
        isMuted: false,
        isArchived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return chatId;
    }
  } catch {
    // Chat does not exist yet or user is not yet a member -> proceed to batch creation below
  }

  const batch = writeBatch(db);
  const initialPreview = `Say hello to ${peer.displayName}`;

  batch.set(doc(db, 'chats', chatId), {
    type: 'direct',
    title: '',
    description: '',
    photoURL: '',
    createdBy: currentUser.uid,
    lastMessageId: '',
    lastMessageText: clampString(initialPreview, BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX),
    lastMessageSenderId: currentUser.uid,
    lastMessageSenderName: currentUser.displayName,
    lastMessageAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'chats', chatId, 'members', currentUser.uid), {
    chatId,
    uid: currentUser.uid,
    role: 'member',
    displayName: currentUser.displayName,
    photoURL: currentUser.photoURL,
    isTyping: false,
    typingUpdatedAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'chats', chatId, 'members', peer.uid), {
    chatId,
    uid: peer.uid,
    role: 'member',
    displayName: peer.displayName,
    photoURL: peer.photoURL,
    isTyping: false,
    typingUpdatedAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
  });

  batch.set(myInboxRef, {
    chatId,
    ownerId: currentUser.uid,
    type: 'direct',
    title: clampString(peer.displayName, BLUEPRINT_LIMITS.CHAT_TITLE_MAX),
    photoURL: clampUrl(peer.photoURL),
    peerUid: peer.uid,
    lastMessageText: clampString(initialPreview, BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX),
    lastMessageSenderId: currentUser.uid,
    lastMessageSenderName: currentUser.displayName,
    lastMessageType: 'system',
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    isPinned: false,
    isMuted: false,
    isArchived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'userChats', peer.uid, 'inbox', chatId), {
    chatId,
    ownerId: peer.uid,
    type: 'direct',
    title: clampString(currentUser.displayName, BLUEPRINT_LIMITS.CHAT_TITLE_MAX),
    photoURL: clampUrl(currentUser.photoURL),
    peerUid: currentUser.uid,
    lastMessageText: clampString(initialPreview, BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX),
    lastMessageSenderId: currentUser.uid,
    lastMessageSenderName: currentUser.displayName,
    lastMessageType: 'system',
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    isPinned: false,
    isMuted: false,
    isArchived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}`);
  }

  return chatId;
}

export async function createGroupChat(
  currentUser: PublicProfile,
  title: string,
  description: string,
  participants: PublicProfile[],
): Promise<string> {
  const cleanTitle = clampString(title, BLUEPRINT_LIMITS.CHAT_TITLE_MAX);
  const cleanDesc = clampString(description, BLUEPRINT_LIMITS.CHAT_DESC_MAX);
  const chatId = makeGroupId();

  const uniquePeers = participants.filter((p) => p.uid !== currentUser.uid);
  const sysMsgId = makeMessageId();
  const sysText = `${currentUser.displayName} created group "${cleanTitle}"`;

  const batch = writeBatch(db);
  batch.set(doc(db, 'chats', chatId), {
    type: 'group',
    title: cleanTitle,
    description: cleanDesc,
    photoURL: '',
    createdBy: currentUser.uid,
    lastMessageId: sysMsgId,
    lastMessageText: clampString(sysText, BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX),
    lastMessageSenderId: currentUser.uid,
    lastMessageSenderName: currentUser.displayName,
    lastMessageAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'chats', chatId, 'members', currentUser.uid), {
    chatId,
    uid: currentUser.uid,
    role: 'admin',
    displayName: currentUser.displayName,
    photoURL: currentUser.photoURL,
    isTyping: false,
    typingUpdatedAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'userChats', currentUser.uid, 'inbox', chatId), {
    chatId,
    ownerId: currentUser.uid,
    type: 'group',
    title: cleanTitle,
    photoURL: '',
    peerUid: '',
    lastMessageText: clampString(sysText, BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX),
    lastMessageSenderId: currentUser.uid,
    lastMessageSenderName: currentUser.displayName,
    lastMessageType: 'system',
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    isPinned: false,
    isMuted: false,
    isArchived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const peer of uniquePeers) {
    batch.set(doc(db, 'chats', chatId, 'members', peer.uid), {
      chatId,
      uid: peer.uid,
      role: 'member',
      displayName: peer.displayName,
      photoURL: peer.photoURL,
      isTyping: false,
      typingUpdatedAt: serverTimestamp(),
      lastReadAt: serverTimestamp(),
      joinedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'userChats', peer.uid, 'inbox', chatId), {
      chatId,
      ownerId: peer.uid,
      type: 'group',
      title: cleanTitle,
      photoURL: '',
      peerUid: '',
      lastMessageText: clampString(sysText, BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX),
      lastMessageSenderId: currentUser.uid,
      lastMessageSenderName: currentUser.displayName,
      lastMessageType: 'system',
      lastMessageAt: serverTimestamp(),
      unreadCount: 1,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}`);
  }

  try {
    await setDoc(doc(db, 'chats', chatId, 'messages', sysMsgId), {
      chatId,
      senderId: currentUser.uid,
      senderName: currentUser.displayName,
      senderPhotoURL: currentUser.photoURL,
      type: 'system',
      text: sysText,
      replyToId: '',
      replyToSenderName: '',
      replyToText: '',
      pollQuestion: '',
      pollOptions: [],
      pollVotes: {},
      reactions: {},
      starredBy: {},
      isEdited: false,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chats/${chatId}/messages/${sysMsgId}`);
  }

  return chatId;
}

export async function sendTextMessage(params: {
  chatId: string;
  sender: PublicProfile;
  text: string;
  members: ChatMember[];
  peerUid?: string;
  mediaUrl?: string;
  mediaMime?: string;
  replyTo?: { id: string; senderName: string; text: string } | null;
  encryptedPayload?: { ciphertext: string; iv: string } | null;
  messageId?: string;
  isForwarded?: boolean;
  expiresAtMs?: number;
}): Promise<void> {
  const {
    chatId,
    sender,
    text,
    members,
    peerUid,
    mediaUrl,
    mediaMime,
    replyTo,
    encryptedPayload,
    messageId: providedMessageId,
    isForwarded = false,
    expiresAtMs,
  } = params;
  const cleanText = clampString(text, BLUEPRINT_LIMITS.MESSAGE_TEXT_MAX);
  if (!cleanText && !mediaUrl) return;
  if (mediaUrl && mediaUrl.length > BLUEPRINT_LIMITS.MEDIA_URL_MAX) {
    throw new Error('Attached file exceeds the 180 KB document limit.');
  }

  const messageId = providedMessageId || makeMessageId();
  const preview = clampString(cleanText || 'Document', BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX);

  const batch = writeBatch(db);
  batch.set(doc(db, 'chats', chatId, 'messages', messageId), {
    chatId,
    senderId: sender.uid,
    senderName: sender.displayName,
    senderPhotoURL: sender.photoURL,
    type: 'text',
    text: cleanText,
    ...(encryptedPayload
      ? {
          isEncrypted: true,
          ciphertext: clampString(encryptedPayload.ciphertext, BLUEPRINT_LIMITS.CIPHERTEXT_MAX),
          iv: clampString(encryptedPayload.iv, BLUEPRINT_LIMITS.IV_MAX),
        }
      : {}),
    ...(mediaUrl ? { mediaUrl } : {}),
    ...(mediaMime ? { mediaMime: clampString(mediaMime, BLUEPRINT_LIMITS.MEDIA_MIME_MAX) } : {}),
    ...(isForwarded ? { isForwarded: true } : {}),
    ...(typeof expiresAtMs === 'number' && expiresAtMs > 0 ? { expiresAtMs } : {}),
    replyToId: replyTo ? clampString(replyTo.id, BLUEPRINT_LIMITS.ID_MAX) : '',
    replyToSenderName: replyTo
      ? clampString(replyTo.senderName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX)
      : '',
    replyToText: replyTo ? clampString(replyTo.text, BLUEPRINT_LIMITS.REPLY_TEXT_MAX) : '',
    pollQuestion: '',
    pollOptions: [],
    pollVotes: {},
    reactions: {},
    starredBy: {},
    isEdited: false,
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'chats', chatId), {
    lastMessageId: messageId,
    lastMessageText: preview,
    lastMessageSenderId: sender.uid,
    lastMessageSenderName: sender.displayName,
    lastMessageAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'userChats', sender.uid, 'inbox', chatId), {
    lastMessageText: preview,
    lastMessageSenderId: sender.uid,
    lastMessageSenderName: sender.displayName,
    lastMessageType: 'text',
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    isArchived: false,
    updatedAt: serverTimestamp(),
  });

  const recipientUids = new Set(
    members.filter((m) => m.uid !== sender.uid).map((m) => m.uid),
  );
  if (peerUid && peerUid !== sender.uid) {
    recipientUids.add(peerUid);
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}/messages/${messageId}`);
  }

  if (recipientUids.size > 0) {
    void Promise.allSettled(
      Array.from(recipientUids).map((targetUid) =>
        updateDoc(doc(db, 'userChats', targetUid, 'inbox', chatId), {
          lastMessageText: preview,
          lastMessageSenderId: sender.uid,
          lastMessageSenderName: sender.displayName,
          lastMessageType: 'text',
          lastMessageAt: serverTimestamp(),
          unreadCount: increment(1),
          updatedAt: serverTimestamp(),
        }),
      ),
    );
  }
}

export async function sendMediaMessage(params: {
  chatId: string;
  sender: PublicProfile;
  type: 'image' | 'audio';
  mediaUrl: string;
  mediaMime: string;
  mediaDuration?: number;
  caption?: string;
  members: ChatMember[];
  peerUid?: string;
  replyTo?: { id: string; senderName: string; text: string } | null;
  messageId?: string;
  isForwarded?: boolean;
  expiresAtMs?: number;
}): Promise<void> {
  const {
    chatId,
    sender,
    type,
    mediaUrl,
    mediaMime,
    mediaDuration = 0,
    caption = '',
    members,
    peerUid,
    replyTo,
    messageId: providedMessageId,
    isForwarded = false,
    expiresAtMs,
  } = params;

  if (!mediaUrl || mediaUrl.length > BLUEPRINT_LIMITS.MEDIA_URL_MAX) {
    throw new Error('Media attachment exceeds the maximum allowed size.');
  }

  const cleanCaption = clampString(caption, BLUEPRINT_LIMITS.MESSAGE_TEXT_MAX);
  const cleanMime = clampString(mediaMime, BLUEPRINT_LIMITS.MEDIA_MIME_MAX);
  const safeDuration = Math.max(0, Math.min(BLUEPRINT_LIMITS.MEDIA_DURATION_MAX, Math.round(mediaDuration)));
  const messageId = providedMessageId || makeMessageId();
  const resolvedMediaUrl = await uploadChatMediaToStorage({
    chatId,
    senderUid: sender.uid,
    messageId,
    mediaUrl,
    mediaMime: cleanMime,
  });

  const defaultPreview = type === 'image' ? 'Photo' : 'Voice note';
  const preview = clampString(
    cleanCaption ? `${type === 'image' ? 'Photo: ' : ''}${cleanCaption}` : defaultPreview,
    BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX,
  );

  const batch = writeBatch(db);
  batch.set(doc(db, 'chats', chatId, 'messages', messageId), {
    chatId,
    senderId: sender.uid,
    senderName: sender.displayName,
    senderPhotoURL: sender.photoURL,
    type,
    text: cleanCaption,
    mediaUrl: resolvedMediaUrl,
    mediaMime: cleanMime,
    mediaDuration: safeDuration,
    ...(isForwarded ? { isForwarded: true } : {}),
    ...(typeof expiresAtMs === 'number' && expiresAtMs > 0 ? { expiresAtMs } : {}),
    replyToId: replyTo ? clampString(replyTo.id, BLUEPRINT_LIMITS.ID_MAX) : '',
    replyToSenderName: replyTo
      ? clampString(replyTo.senderName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX)
      : '',
    replyToText: replyTo ? clampString(replyTo.text, BLUEPRINT_LIMITS.REPLY_TEXT_MAX) : '',
    pollQuestion: '',
    pollOptions: [],
    pollVotes: {},
    reactions: {},
    starredBy: {},
    isEdited: false,
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'chats', chatId), {
    lastMessageId: messageId,
    lastMessageText: preview,
    lastMessageSenderId: sender.uid,
    lastMessageSenderName: sender.displayName,
    lastMessageAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'userChats', sender.uid, 'inbox', chatId), {
    lastMessageText: preview,
    lastMessageSenderId: sender.uid,
    lastMessageSenderName: sender.displayName,
    lastMessageType: type,
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    isArchived: false,
    updatedAt: serverTimestamp(),
  });

  const recipientUids = new Set(
    members.filter((m) => m.uid !== sender.uid).map((m) => m.uid),
  );
  if (peerUid && peerUid !== sender.uid) {
    recipientUids.add(peerUid);
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}/messages/${messageId}`);
  }

  if (recipientUids.size > 0) {
    void Promise.allSettled(
      Array.from(recipientUids).map((targetUid) =>
        updateDoc(doc(db, 'userChats', targetUid, 'inbox', chatId), {
          lastMessageText: preview,
          lastMessageSenderId: sender.uid,
          lastMessageSenderName: sender.displayName,
          lastMessageType: type,
          lastMessageAt: serverTimestamp(),
          unreadCount: increment(1),
          updatedAt: serverTimestamp(),
        }),
      ),
    );
  }
}

export async function sendCallLogMessage(params: {
  chatId: string;
  sender: PublicProfile;
  summaryText: string;
  peerUid?: string;
}): Promise<void> {
  const { chatId, sender, summaryText, peerUid } = params;
  const cleanText = clampString(summaryText, BLUEPRINT_LIMITS.MESSAGE_TEXT_MAX);
  if (!cleanText || !isValidId(chatId)) return;

  const messageId = makeMessageId();
  const preview = clampString(cleanText, BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'chats', chatId, 'messages', messageId), {
      chatId,
      senderId: sender.uid,
      senderName: sender.displayName,
      senderPhotoURL: sender.photoURL,
      type: 'call',
      text: cleanText,
      replyToId: '',
      replyToSenderName: '',
      replyToText: '',
      pollQuestion: '',
      pollOptions: [],
      pollVotes: {},
      reactions: {},
      starredBy: {},
      isEdited: false,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'chats', chatId), {
      lastMessageId: messageId,
      lastMessageText: preview,
      lastMessageSenderId: sender.uid,
      lastMessageSenderName: sender.displayName,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'userChats', sender.uid, 'inbox', chatId), {
      lastMessageText: preview,
      lastMessageSenderId: sender.uid,
      lastMessageSenderName: sender.displayName,
      lastMessageType: 'call',
      lastMessageAt: serverTimestamp(),
      unreadCount: 0,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    if (peerUid && peerUid !== sender.uid) {
      void updateDoc(doc(db, 'userChats', peerUid, 'inbox', chatId), {
        lastMessageText: preview,
        lastMessageSenderId: sender.uid,
        lastMessageSenderName: sender.displayName,
        lastMessageType: 'call',
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // non-fatal if chat was archived/removed
  }
}

export async function sendPollMessage(params: {
  chatId: string;
  sender: PublicProfile;
  question: string;
  options: string[];
  members: ChatMember[];
  peerUid?: string;
  expiresAtMs?: number;
}): Promise<void> {
  const { chatId, sender, question, options, members, peerUid, expiresAtMs } = params;
  const cleanQuestion = clampString(question, BLUEPRINT_LIMITS.POLL_QUESTION_MAX);
  const cleanOptions = options
    .map((o) => clampString(o, BLUEPRINT_LIMITS.POLL_OPTION_MAX))
    .filter(Boolean)
    .slice(0, BLUEPRINT_LIMITS.POLL_OPTIONS_MAX);

  if (!cleanQuestion || cleanOptions.length < 2) return;

  const messageId = makeMessageId();
  const preview = clampString(`Poll: ${cleanQuestion}`, BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX);

  const batch = writeBatch(db);
  batch.set(doc(db, 'chats', chatId, 'messages', messageId), {
    chatId,
    senderId: sender.uid,
    senderName: sender.displayName,
    senderPhotoURL: sender.photoURL,
    type: 'poll',
    text: '',
    ...(typeof expiresAtMs === 'number' && expiresAtMs > 0 ? { expiresAtMs } : {}),
    replyToId: '',
    replyToSenderName: '',
    replyToText: '',
    pollQuestion: cleanQuestion,
    pollOptions: cleanOptions,
    pollVotes: {},
    reactions: {},
    starredBy: {},
    isEdited: false,
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'chats', chatId), {
    lastMessageId: messageId,
    lastMessageText: preview,
    lastMessageSenderId: sender.uid,
    lastMessageSenderName: sender.displayName,
    lastMessageAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'userChats', sender.uid, 'inbox', chatId), {
    lastMessageText: preview,
    lastMessageSenderId: sender.uid,
    lastMessageSenderName: sender.displayName,
    lastMessageType: 'poll',
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    isArchived: false,
    updatedAt: serverTimestamp(),
  });

  const recipientUids = new Set(
    members.filter((m) => m.uid !== sender.uid).map((m) => m.uid),
  );
  if (peerUid && peerUid !== sender.uid) {
    recipientUids.add(peerUid);
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}/messages/${messageId}`);
  }

  if (recipientUids.size > 0) {
    void Promise.allSettled(
      Array.from(recipientUids).map((targetUid) =>
        updateDoc(doc(db, 'userChats', targetUid, 'inbox', chatId), {
          lastMessageText: preview,
          lastMessageSenderId: sender.uid,
          lastMessageSenderName: sender.displayName,
          lastMessageType: 'poll',
          lastMessageAt: serverTimestamp(),
          unreadCount: increment(1),
          updatedAt: serverTimestamp(),
        }),
      ),
    );
  }
}

export async function voteOnPoll(
  chatId: string,
  messageId: string,
  uid: string,
  optionIndex: number,
  currentVote?: number,
): Promise<void> {
  const ref = doc(db, 'chats', chatId, 'messages', messageId);
  try {
    await updateDoc(ref, {
      [`pollVotes.${uid}`]: currentVote === optionIndex ? deleteField() : optionIndex,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function toggleReaction(
  chatId: string,
  messageId: string,
  uid: string,
  emoji: string,
  currentEmoji?: string,
): Promise<void> {
  const ref = doc(db, 'chats', chatId, 'messages', messageId);
  try {
    await updateDoc(ref, {
      [`reactions.${uid}`]: currentEmoji === emoji ? deleteField() : emoji,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function toggleStarMessage(
  chatId: string,
  messageId: string,
  uid: string,
  isCurrentlyStarred: boolean,
): Promise<void> {
  const ref = doc(db, 'chats', chatId, 'messages', messageId);
  try {
    await updateDoc(ref, {
      [`starredBy.${uid}`]: isCurrentlyStarred ? deleteField() : true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function editTextMessage(
  chatId: string,
  messageId: string,
  newText: string,
  encryptedPayload?: { ciphertext: string; iv: string } | null,
): Promise<void> {
  const cleanText = clampString(newText, BLUEPRINT_LIMITS.MESSAGE_TEXT_MAX);
  if (!cleanText) return;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), {
      text: cleanText,
      isEncrypted: false,
      isEdited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function softDeleteMessage(chatId: string, messageId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), {
      text: '',
      ciphertext: '',
      mediaUrl: '',
      isDeleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function markChatAsRead(
  uid: string,
  chatId: string,
  sendReadReceipt = true,
): Promise<void> {
  try {
    const tasks: Promise<unknown>[] = [
      updateDoc(doc(db, 'userChats', uid, 'inbox', chatId), {
        unreadCount: 0,
        updatedAt: serverTimestamp(),
      }),
    ];
    if (sendReadReceipt) {
      tasks.push(
        updateDoc(doc(db, 'chats', chatId, 'members', uid), {
          lastReadAt: serverTimestamp(),
        }),
      );
    }
    await Promise.all(tasks);
  } catch {
    // ignore transient races on newly opened/removed chats
  }
}

export async function markChatAsUnread(uid: string, chatId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'userChats', uid, 'inbox', chatId), {
      unreadCount: 1,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `userChats/${uid}/inbox/${chatId}`);
  }
}

export async function markAllChatsAsRead(uid: string, chatIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(chatIds)).filter(Boolean).slice(0, 60);
  if (uniqueIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const cid of uniqueIds) {
      batch.update(doc(db, 'userChats', uid, 'inbox', cid), {
        unreadCount: 0,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `userChats/${uid}/inbox`);
  }
}

export async function setTypingStatus(chatId: string, uid: string, isTyping: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'chats', chatId, 'members', uid), {
      isTyping,
      typingUpdatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

export async function updateInboxFlags(
  uid: string,
  chatId: string,
  flags: Partial<{ isPinned: boolean; isMuted: boolean; isArchived: boolean }>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'userChats', uid, 'inbox', chatId), {
      ...flags,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `userChats/${uid}/inbox/${chatId}`);
  }
}

export async function updateGroupDetails(
  chatId: string,
  title: string,
  description: string,
  memberUids: string[],
): Promise<void> {
  const cleanTitle = clampString(title, BLUEPRINT_LIMITS.CHAT_TITLE_MAX);
  const cleanDesc = clampString(description, BLUEPRINT_LIMITS.CHAT_DESC_MAX);
  if (!cleanTitle) return;

  try {
    await updateDoc(doc(db, 'chats', chatId), {
      title: cleanTitle,
      description: cleanDesc,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }

  await Promise.allSettled(
    memberUids.map((uid) =>
      updateDoc(doc(db, 'userChats', uid, 'inbox', chatId), {
        title: cleanTitle,
        updatedAt: serverTimestamp(),
      }),
    ),
  );
}

export async function addMemberToGroup(
  chatId: string,
  chatTitle: string,
  peer: PublicProfile,
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'chats', chatId, 'members', peer.uid), {
    chatId,
    uid: peer.uid,
    role: 'member',
    displayName: peer.displayName,
    photoURL: peer.photoURL,
    isTyping: false,
    typingUpdatedAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'userChats', peer.uid, 'inbox', chatId), {
    chatId,
    ownerId: peer.uid,
    type: 'group',
    title: clampString(chatTitle, BLUEPRINT_LIMITS.CHAT_TITLE_MAX),
    photoURL: '',
    peerUid: '',
    lastMessageText: `Added to ${chatTitle}`,
    lastMessageSenderId: peer.uid,
    lastMessageSenderName: peer.displayName,
    lastMessageType: 'system',
    lastMessageAt: serverTimestamp(),
    unreadCount: 1,
    isPinned: false,
    isMuted: false,
    isArchived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}/members/${peer.uid}`);
  }
}

export async function removeMemberFromGroup(chatId: string, memberUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'chats', chatId, 'members', memberUid));
    await deleteDoc(doc(db, 'userChats', memberUid, 'inbox', chatId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `chats/${chatId}/members/${memberUid}`);
  }
}

export async function deleteChatFromInbox(
  uid: string,
  chatId: string,
  options?: { leaveGroup?: boolean },
): Promise<void> {
  try {
    if (options?.leaveGroup) {
      await deleteDoc(doc(db, 'chats', chatId, 'members', uid)).catch(() => {});
    }
    await deleteDoc(doc(db, 'userChats', uid, 'inbox', chatId));
    clearCachedChatMessages(chatId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `userChats/${uid}/inbox/${chatId}`);
  }
}

export async function softDeleteMessages(chatId: string, messageIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(messageIds.filter(Boolean)));
  await Promise.all(
    uniqueIds.map((id) =>
      updateDoc(doc(db, 'chats', chatId, 'messages', id), {
        text: '',
        ciphertext: '',
        mediaUrl: '',
        isDeleted: true,
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}/messages/${id}`);
      }),
    ),
  );
}

export async function toggleStarMessages(
  chatId: string,
  uid: string,
  messageIds: string[],
  star: boolean,
): Promise<void> {
  const uniqueIds = Array.from(new Set(messageIds.filter(Boolean)));
  await Promise.all(
    uniqueIds.map((id) =>
      updateDoc(doc(db, 'chats', chatId, 'messages', id), {
        [`starredBy.${uid}`]: star ? true : deleteField(),
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}/messages/${id}`);
      }),
    ),
  );
}

export async function pinChatMessage(params: {
  chatId: string;
  messageId: string;
  previewText: string;
  senderName: string;
}): Promise<void> {
  const { chatId, messageId, previewText, senderName } = params;
  if (!isValidId(chatId) || !isValidId(messageId)) return;
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      pinnedMessageId: clampString(messageId, BLUEPRINT_LIMITS.ID_MAX),
      pinnedMessageText: clampString(previewText || 'Pinned message', BLUEPRINT_LIMITS.LAST_MESSAGE_TEXT_MAX),
      pinnedMessageSender: clampString(senderName || 'Member', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function unpinChatMessage(chatId: string): Promise<void> {
  if (!isValidId(chatId)) return;
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      pinnedMessageId: '',
      pinnedMessageText: '',
      pinnedMessageSender: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function updateChatDisappearingTimer(
  chatId: string,
  timerSec: 0 | 86400 | 604800 | 7776000,
): Promise<void> {
  if (!isValidId(chatId)) return;
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      disappearingTimerSec: timerSec,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function updateGroupAdminOnly(chatId: string, adminOnly: boolean): Promise<void> {
  if (!isValidId(chatId)) return;
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      adminOnly: Boolean(adminOnly),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function updateGroupMemberRole(
  chatId: string,
  memberUid: string,
  role: 'admin' | 'member',
): Promise<void> {
  if (!isValidId(chatId) || !isValidId(memberUid)) return;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'members', memberUid), {
      role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}/members/${memberUid}`);
  }
}
