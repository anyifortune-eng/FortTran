import { BLUEPRINT_LIMITS } from './validation';

const TARGET_DATA_URL_MAX = Math.min(238000, BLUEPRINT_LIMITS.MEDIA_URL_MAX - 12000);

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode media file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read media file.'));
    reader.readAsDataURL(blob);
  });
}

export function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to load image.'));
    img.src = src;
  });
}

export async function compressDataUrlImage(
  sourceUrl: string,
  maxBytes = TARGET_DATA_URL_MAX,
  maxDimension = 960,
): Promise<{ dataUrl: string; mimeType: string }> {
  const img = await loadImageElement(sourceUrl);
  let maxDim = maxDimension;
  let quality = 0.84;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas image compression is unavailable.');
  }

  const formats = ['image/webp', 'image/jpeg'];
  for (let pass = 0; pass < 7; pass += 1) {
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 512) * scale));
    const height = Math.max(1, Math.round((img.height || 512) * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const mime of formats) {
      const encoded = canvas.toDataURL(mime, quality);
      if (encoded.startsWith(`data:${mime}`) && encoded.length <= maxBytes) {
        return { dataUrl: encoded, mimeType: mime };
      }
    }

    quality = Math.max(0.42, quality - 0.1);
    maxDim = Math.round(maxDim * 0.82);
  }

  const fallback = canvas.toDataURL('image/jpeg', 0.42);
  if (fallback.length > BLUEPRINT_LIMITS.MEDIA_URL_MAX) {
    throw new Error('Image is still too large after compression. Please pick a smaller image.');
  }
  return { dataUrl: fallback, mimeType: 'image/jpeg' };
}

export async function compressImageFile(
  file: File,
  maxBytes = TARGET_DATA_URL_MAX,
  maxDimension = 960,
): Promise<{ dataUrl: string; mimeType: string }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file.');
  }
  const rawUrl = await blobToDataUrl(file);
  return compressDataUrlImage(rawUrl, maxBytes, maxDimension);
}

/**
 * Picks photo compression for the situation: sharper photos when a media host
 * is available and data saver is off, small ones otherwise.
 */
export function photoCompressionProfile(opts: {
  hosted: boolean;
  dataSaver: boolean;
}): { maxBytes: number; maxDimension: number } {
  if (opts.hosted && !opts.dataSaver) return { maxBytes: 1_400_000, maxDimension: 1920 };
  if (opts.hosted && opts.dataSaver) return { maxBytes: 260_000, maxDimension: 1100 };
  return { maxBytes: TARGET_DATA_URL_MAX, maxDimension: opts.dataSaver ? 800 : 960 };
}
