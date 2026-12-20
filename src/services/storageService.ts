import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../firebase';

function dataUrlToBlob(dataUrl: string, fallbackMime: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return new Blob([], { type: fallbackMime });
  }
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = /data:([^;]+)/i.exec(header);
  const mime = mimeMatch?.[1] || fallbackMime;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function extensionForMime(mime: string): string {
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('png')) return 'png';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('webm')) return 'webm';
  return 'bin';
}

/**
 * Uploads chat images and voice notes to Firebase Storage.
 * Falls back gracefully to the compressed inline dataUrl if Storage bucket rules/activation are not yet enabled.
 */
export async function uploadChatMediaToStorage(params: {
  chatId: string;
  senderUid: string;
  messageId: string;
  mediaUrl: string;
  mediaMime: string;
}): Promise<string> {
  const { chatId, senderUid, messageId, mediaUrl, mediaMime } = params;
  if (!mediaUrl.startsWith('data:')) {
    return mediaUrl;
  }

  try {
    const ext = extensionForMime(mediaMime);
    const storagePath = `chats/${chatId}/${senderUid}/${messageId}.${ext}`;
    const storageRef = ref(storage, storagePath);
    const blob = dataUrlToBlob(mediaUrl, mediaMime);

    const uploadPromise = uploadBytes(storageRef, blob, { contentType: mediaMime }).then(() =>
      getDownloadURL(storageRef),
    );
    const timeoutPromise = new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('Storage upload timed out')), 6000),
    );

    const downloadUrl = await Promise.race([uploadPromise, timeoutPromise]);
    return downloadUrl;
  } catch {
    // Fallback to inline compressed data URL if Storage bucket is not activated yet
    return mediaUrl;
  }
}

export async function uploadStatusMediaToStorage(params: {
  authorUid: string;
  statusId: string;
  mediaUrl: string;
  mediaMime?: string;
}): Promise<string> {
  const { authorUid, statusId, mediaUrl, mediaMime = 'image/webp' } = params;
  if (!mediaUrl.startsWith('data:')) {
    return mediaUrl;
  }

  try {
    const ext = extensionForMime(mediaMime);
    const storagePath = `statuses/${authorUid}/${statusId}.${ext}`;
    const storageRef = ref(storage, storagePath);
    const blob = dataUrlToBlob(mediaUrl, mediaMime);

    const uploadPromise = uploadBytes(storageRef, blob, { contentType: mediaMime }).then(() =>
      getDownloadURL(storageRef),
    );
    const timeoutPromise = new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('Storage upload timed out')), 6000),
    );

    const downloadUrl = await Promise.race([uploadPromise, timeoutPromise]);
    return downloadUrl;
  } catch {
    return mediaUrl;
  }
}
