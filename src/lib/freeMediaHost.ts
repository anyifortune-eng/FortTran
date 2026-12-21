/**
 * Free media hosting for FortTran via Cloudinary's free plan.
 *
 * Firebase Storage now needs the paid Blaze plan, so without it FortTran could
 * only send tiny inline photos. Cloudinary's free plan (no card needed) hosts
 * photos, videos, voice notes and documents, and can shrink images on the fly,
 * which powers Data Saver.
 *
 * Setup (free): create a Cloudinary account, then Settings → Upload → Upload
 * presets → Add preset, set Signing mode to "Unsigned", and put these in your
 * environment (Vercel/Render/AI Studio secrets or .env):
 *   VITE_CLOUDINARY_CLOUD_NAME=your-cloud-name
 *   VITE_CLOUDINARY_UPLOAD_PRESET=your-unsigned-preset
 */

const ENV = (import.meta.env ?? {}) as Record<string, string | undefined>;
const CLOUD_NAME = ENV.VITE_CLOUDINARY_CLOUD_NAME?.trim() || '';
const UPLOAD_PRESET = ENV.VITE_CLOUDINARY_UPLOAD_PRESET?.trim() || '';

/** Largest file accepted when the free host is configured (Cloudinary free plan limits). */
export const FREE_HOST_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const FREE_HOST_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const FREE_HOST_MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export function isFreeMediaHostConfigured(): boolean {
  return Boolean(CLOUD_NAME && UPLOAD_PRESET);
}

export function maxUploadBytesFor(mime: string): number {
  if (mime.startsWith('video/')) return FREE_HOST_MAX_VIDEO_BYTES;
  if (mime.startsWith('image/')) return FREE_HOST_MAX_IMAGE_BYTES;
  return FREE_HOST_MAX_FILE_BYTES;
}

function resourceTypeFor(mime: string): 'image' | 'video' | 'raw' {
  if (mime.startsWith('image/')) return 'image';
  // Cloudinary stores audio under the "video" resource type.
  if (mime.startsWith('video/') || mime.startsWith('audio/')) return 'video';
  return 'raw';
}

export async function uploadToFreeHost(params: {
  file: Blob;
  mime: string;
  folder: string;
  fileName?: string;
  onProgress?: (fraction: number) => void;
  timeoutMs?: number;
}): Promise<string> {
  if (!isFreeMediaHostConfigured()) {
    throw new Error('Free media host is not configured.');
  }
  const { file, mime, folder, fileName, onProgress, timeoutMs = 120_000 } = params;
  const resourceType = resourceTypeFor(mime);
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/${resourceType}/upload`;

  const form = new FormData();
  form.append('file', file, fileName || 'upload');
  form.append('upload_preset', UPLOAD_PRESET);
  form.append('folder', folder.replace(/[^a-zA-Z0-9/_-]/g, '_').slice(0, 120));

  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);
    xhr.timeout = timeoutMs;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText) as { secure_url?: string; error?: { message?: string } };
        if (xhr.status >= 200 && xhr.status < 300 && body.secure_url) {
          resolve(body.secure_url);
        } else {
          reject(new Error(body.error?.message || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading. Check your connection.'));
    xhr.ontimeout = () => reject(new Error('Upload timed out. Try again on a stronger network.'));
    xhr.send(form);
  });
}

export function isFreeHostUrl(url: string | undefined | null): boolean {
  return Boolean(url && /^https:\/\/res\.cloudinary\.com\//.test(url));
}

/**
 * Returns a smaller, data-friendly version of a hosted image or video poster.
 * Non-Cloudinary URLs are returned unchanged.
 */
export function optimizedMediaUrl(
  url: string,
  opts: { width?: number; quality?: 'eco' | 'good' | 'best'; poster?: boolean } = {},
): string {
  if (!isFreeHostUrl(url)) return url;
  const { width = 720, quality = 'good', poster = false } = opts;
  const parts = [`w_${Math.round(width)}`, 'c_limit', `q_auto:${quality}`, 'f_auto'];
  let out = url.replace(/\/(image|video)\/upload\//, (_m, kind) => `/${kind}/upload/${parts.join(',')}/`);
  if (poster) {
    out = out.replace(/\.[a-z0-9]+(\?.*)?$/i, '.jpg');
  }
  return out;
}

/** Rough size in bytes of a data: URL, for the data-usage meter. */
export function dataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return 0;
  return Math.floor(((dataUrl.length - comma - 1) * 3) / 4);
}
