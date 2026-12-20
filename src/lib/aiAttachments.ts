import { blobToDataUrl, compressDataUrlImage } from './media';
import type { AiAttachment } from '../services/aiService';

export const AI_FILE_LIMITS = {
  IMAGE_MAX_BYTES: 8 * 1024 * 1024, // 8 MB
  TEXT_MAX_BYTES: 3 * 1024 * 1024, // 3 MB
  PDF_MAX_BYTES: 10 * 1024 * 1024, // 10 MB
  AUDIO_MAX_BYTES: 5 * 1024 * 1024, // 5 MB
} as const;

export const AI_TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'py',
  'html',
  'htm',
  'css',
  'scss',
  'sql',
  'xml',
  'yaml',
  'yml',
  'log',
  'env',
  'sh',
  'java',
  'c',
  'cpp',
  'go',
  'rs',
  'php',
]);

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export async function prepareAiAttachmentFromFile(file: File): Promise<AiAttachment> {
  const mime = (file.type || '').toLowerCase();
  const ext = getExtension(file.name);

  if (mime.startsWith('image/')) {
    if (file.size > AI_FILE_LIMITS.IMAGE_MAX_BYTES) {
      throw new Error(
        `Image "${file.name}" is ${formatFileSize(file.size)}. Maximum image size is 8 MB.`,
      );
    }
    const rawUrl = await blobToDataUrl(file);
    // Preserve high clarity for AI reading (up to 1.4 MB compressed)
    const compressed = await compressDataUrlImage(rawUrl, 1_400_000, 1440);
    return {
      kind: 'image',
      dataUrl: compressed.dataUrl,
      mimeType: compressed.mimeType,
      fileName: file.name,
      fileSizeBytes: file.size,
    };
  }

  if (mime === 'application/pdf' || ext === 'pdf') {
    if (file.size > AI_FILE_LIMITS.PDF_MAX_BYTES) {
      throw new Error(
        `PDF "${file.name}" is ${formatFileSize(file.size)}. Maximum PDF size is 10 MB.`,
      );
    }
    const dataUrl = await blobToDataUrl(file);
    return {
      kind: 'document',
      dataUrl,
      mimeType: 'application/pdf',
      fileName: file.name,
      fileSizeBytes: file.size,
    };
  }

  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/javascript' ||
    mime === 'application/xml' ||
    AI_TEXT_EXTENSIONS.has(ext)
  ) {
    if (file.size > AI_FILE_LIMITS.TEXT_MAX_BYTES) {
      throw new Error(
        `Document "${file.name}" is ${formatFileSize(file.size)}. Maximum text/code file size is 3 MB.`,
      );
    }
    const rawText = await file.text();
    const cleaned = rawText.replace(/\u0000/g, '').trim();
    if (!cleaned) {
      throw new Error(`"${file.name}" appears to be empty.`);
    }
    return {
      kind: 'text',
      dataUrl: '',
      mimeType: mime || 'text/plain',
      fileName: file.name,
      fileSizeBytes: file.size,
      extractedText: cleaned.slice(0, 180_000),
    };
  }

  if (mime.startsWith('audio/')) {
    if (file.size > AI_FILE_LIMITS.AUDIO_MAX_BYTES) {
      throw new Error(
        `Audio file "${file.name}" is ${formatFileSize(file.size)}. Maximum audio size is 5 MB.`,
      );
    }
    const dataUrl = await blobToDataUrl(file);
    return {
      kind: 'audio',
      dataUrl,
      mimeType: mime || 'audio/mpeg',
      fileName: file.name,
      fileSizeBytes: file.size,
    };
  }

  throw new Error(
    `Unsupported file "${file.name}". Please upload an Image (≤ 8 MB), PDF (≤ 10 MB), Text/Code/CSV/JSON (≤ 3 MB), or Audio file (≤ 5 MB).`,
  );
}
