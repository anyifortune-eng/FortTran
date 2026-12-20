import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { BLUEPRINT_LIMITS, clampUrl } from '../lib/validation';
import type { PublicProfile, UserSettings } from '../types/chat';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  privacyLastSeen: 'everyone',
  privacyPhoto: 'everyone',
  privacyAbout: 'everyone',
  privacyStatus: 'everyone',
  readReceipts: true,
  disappearingTimerSec: 0,
  blockedUids: [],
  enterToSend: true,
  fontSize: 'medium',
  notificationSounds: true,
  notificationPreviews: true,
  pushEnabled: false,
  compactMessageDensity: false,
  autoDownloadMedia: true,
  autoPlayVoiceNotes: true,
  spellingAutoCheck: true,
  muteUnknownNotifs: false,
  defaultChatFilter: 'all',
};

export function mergeUserSettings(partial?: Partial<UserSettings> | null): UserSettings {
  if (!partial) return { ...DEFAULT_USER_SETTINGS };
  const defaultChatFilter =
    partial.defaultChatFilter === 'unread' ||
    partial.defaultChatFilter === 'favorites' ||
    partial.defaultChatFilter === 'groups'
      ? partial.defaultChatFilter
      : 'all';
  return {
    privacyLastSeen:
      partial.privacyLastSeen === 'contacts' || partial.privacyLastSeen === 'nobody'
        ? partial.privacyLastSeen
        : 'everyone',
    privacyPhoto:
      partial.privacyPhoto === 'contacts' || partial.privacyPhoto === 'nobody'
        ? partial.privacyPhoto
        : 'everyone',
    privacyAbout:
      partial.privacyAbout === 'contacts' || partial.privacyAbout === 'nobody'
        ? partial.privacyAbout
        : 'everyone',
    privacyStatus:
      partial.privacyStatus === 'contacts' || partial.privacyStatus === 'nobody'
        ? partial.privacyStatus
        : 'everyone',
    readReceipts: typeof partial.readReceipts === 'boolean' ? partial.readReceipts : true,
    disappearingTimerSec:
      partial.disappearingTimerSec === 86400 ||
      partial.disappearingTimerSec === 604800 ||
      partial.disappearingTimerSec === 7776000
        ? partial.disappearingTimerSec
        : 0,
    blockedUids: Array.isArray(partial.blockedUids)
      ? partial.blockedUids.filter((u): u is string => typeof u === 'string').slice(0, 100)
      : [],
    enterToSend: typeof partial.enterToSend === 'boolean' ? partial.enterToSend : true,
    fontSize:
      partial.fontSize === 'small' || partial.fontSize === 'large' ? partial.fontSize : 'medium',
    notificationSounds:
      typeof partial.notificationSounds === 'boolean' ? partial.notificationSounds : true,
    notificationPreviews:
      typeof partial.notificationPreviews === 'boolean' ? partial.notificationPreviews : true,
    pushEnabled: typeof partial.pushEnabled === 'boolean' ? partial.pushEnabled : false,
    compactMessageDensity:
      typeof partial.compactMessageDensity === 'boolean' ? partial.compactMessageDensity : false,
    autoDownloadMedia:
      typeof partial.autoDownloadMedia === 'boolean' ? partial.autoDownloadMedia : true,
    autoPlayVoiceNotes:
      typeof partial.autoPlayVoiceNotes === 'boolean' ? partial.autoPlayVoiceNotes : true,
    spellingAutoCheck:
      typeof partial.spellingAutoCheck === 'boolean' ? partial.spellingAutoCheck : true,
    muteUnknownNotifs:
      typeof partial.muteUnknownNotifs === 'boolean' ? partial.muteUnknownNotifs : false,
    defaultChatFilter,
  };
}

export async function updateUserSettings(uid: string, settings: UserSettings): Promise<void> {
  const sanitized = mergeUserSettings(settings);
  try {
    await Promise.all([
      updateDoc(doc(db, 'privateUsers', uid), {
        settings: sanitized,
        updatedAt: serverTimestamp(),
      }),
      updateDoc(doc(db, 'publicProfiles', uid), {
        privacyLastSeen: sanitized.privacyLastSeen,
        privacyPhoto: sanitized.privacyPhoto,
        privacyAbout: sanitized.privacyAbout,
        privacyStatus: sanitized.privacyStatus,
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `privateUsers/${uid}`);
  }
}

export async function publishPublicKey(uid: string, publicKeyJwkString: string): Promise<void> {
  if (!publicKeyJwkString || publicKeyJwkString.length > BLUEPRINT_LIMITS.PUBLIC_KEY_MAX) return;
  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      publicKey: publicKeyJwkString,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal during initial provisioning race
  }
}

export async function updateMyAvatar(
  current: PublicProfile,
  avatarDataUrl: string,
): Promise<{ ok: true; profile: PublicProfile } | { ok: false; error: string }> {
  const safeUrl = clampUrl(avatarDataUrl);
  if (!safeUrl) {
    return { ok: false, error: 'Image is too large for avatar storage.' };
  }
  try {
    await updateDoc(doc(db, 'publicProfiles', current.uid), {
      photoURL: safeUrl,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      ok: true,
      profile: {
        ...current,
        photoURL: safeUrl,
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${current.uid}`);
  }
}

export async function compressAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Select a valid image file.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = objectUrl;
    });
    const size = 160;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    const minDim = Math.min(img.width, img.height);
    const sx = (img.width - minDim) / 2;
    const sy = (img.height - minDim) / 2;
    ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);

    const webp = canvas.toDataURL('image/webp', 0.78);
    if (webp.length <= BLUEPRINT_LIMITS.PHOTO_URL_MAX) return webp;
    return canvas.toDataURL('image/jpeg', 0.68);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function exportAccountMetadataJson(params: {
  uid: string;
  email: string;
  phoneNumber: string;
  profile: PublicProfile;
  settings: UserSettings;
}): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'FortTran',
    account: {
      uid: params.uid,
      displayName: params.profile.displayName,
      handle: `@${params.profile.handle}`,
      about: params.profile.about,
      email: params.email || null,
      phoneNumber: params.phoneNumber || null,
      accountStatus: params.profile.accountStatus ?? 'active',
      publicKeyPresent: Boolean(params.profile.publicKey),
    },
    preferences: params.settings,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fortran-account-${params.profile.handle}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
