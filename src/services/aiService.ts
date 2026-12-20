import { auth } from '../firebase';
import type { AiResponseStyle, ForttranCapabilityMode } from '../lib/forttranAiSpec';

export type AiMode = 'assistant' | 'writer' | 'translator' | 'coder' | 'imagine';
export type AiAspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
export type AiProviderPreference = 'auto_failover' | 'gemini' | 'groq' | 'openrouter';

export interface AiHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AiAttachment {
  kind: 'image' | 'audio' | 'document' | 'text';
  dataUrl: string;
  mimeType: string;
  fileName?: string;
  fileSizeBytes?: number;
  extractedText?: string;
  duration?: number;
}

export interface AiReferenceImage {
  title: string;
  imageUrl: string;
  sourceUrl?: string;
  sourceName?: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  detectedMode?: ForttranCapabilityMode;
  attachment?: AiAttachment;
  generatedImageUrl?: string;
  references?: AiReferenceImage[];
  replyTo?: {
    id: string;
    senderLabel: string;
    snippet: string;
  };
  reaction?: string;
  isStarred?: boolean;
  createdAt: number;
}

export interface AiSession {
  id: string;
  title: string;
  mode: AiMode;
  messages: AiChatMessage[];
  createdAt: number;
  updatedAt: number;
}

let activeProviderPreference: AiProviderPreference = 'auto_failover';
let activeKnowledgeContext = '';
let activeEnableWebSearch = true;
let activeResponseStyle: AiResponseStyle = 'balanced';

class SseServerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SseServerError';
  }
}

export function setGlobalAiProviderPreference(pref: AiProviderPreference): void {
  activeProviderPreference = pref;
}

export function setGlobalAiKnowledgeContext(content: string): void {
  activeKnowledgeContext = (content || '').trim().slice(0, 4000);
}

export function setGlobalAiOptions(options: {
  enableWebSearch?: boolean;
  responseStyle?: AiResponseStyle;
}): void {
  if (typeof options.enableWebSearch === 'boolean') {
    activeEnableWebSearch = options.enableWebSearch;
  }
  if (options.responseStyle) {
    activeResponseStyle = options.responseStyle;
  }
}

async function postAi<T>(payload: Record<string, unknown>, endpoint = '/api/forttran-ai'): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stream: false,
        providerPreference: activeProviderPreference,
        enableWebSearch: activeEnableWebSearch,
        responseStyle: activeResponseStyle,
        ...(activeKnowledgeContext ? { knowledgeContext: activeKnowledgeContext } : {}),
        ...payload,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || `AI request failed (${res.status})`);
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('FortTran AI timed out. Please try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function askForTranAi(
  prompt: string,
  history: AiHistoryTurn[],
  attachment?: AiAttachment,
): Promise<string> {
  const data = await postAi<{ text: string }>({
    action: 'chat',
    prompt,
    history,
    ...(attachment
      ? {
          ...(attachment.dataUrl
            ? { mediaUrl: attachment.dataUrl, mediaMime: attachment.mimeType }
            : {}),
          ...(attachment.fileName ? { fileName: attachment.fileName } : {}),
          ...(attachment.fileSizeBytes ? { fileSizeBytes: attachment.fileSizeBytes } : {}),
          ...(attachment.extractedText ? { documentText: attachment.extractedText } : {}),
        }
      : {}),
  });
  return data.text || 'I could not generate a response right now.';
}

export async function streamForTranAi(params: {
  prompt: string;
  history: AiHistoryTurn[];
  attachment?: AiAttachment;
  modeOverride?: ForttranCapabilityMode;
  enableWebSearch?: boolean;
  signal?: AbortSignal;
  onChunk: (partialFullText: string) => void;
  onMeta?: (meta: { mode: ForttranCapabilityMode; provider: string; model: string }) => void;
  onStatus?: (status: 'continuing' | 'done') => void;
  onReferences?: (refs: AiReferenceImage[]) => void;
}): Promise<{ text: string; mode?: ForttranCapabilityMode; references?: AiReferenceImage[] }> {
  const {
    prompt,
    history,
    attachment,
    modeOverride,
    enableWebSearch,
    signal,
    onChunk,
    onMeta,
    onStatus,
    onReferences,
  } = params;

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const resolvedWebSearch =
    typeof enableWebSearch === 'boolean' ? enableWebSearch : activeEnableWebSearch;

  const payload = {
    action: 'chat',
    stream: true,
    prompt,
    history,
    ...(modeOverride ? { modeOverride } : {}),
    providerPreference: activeProviderPreference,
    enableWebSearch: resolvedWebSearch,
    responseStyle: activeResponseStyle,
    ...(activeKnowledgeContext ? { knowledgeContext: activeKnowledgeContext } : {}),
    ...(attachment
      ? {
          ...(attachment.dataUrl
            ? { mediaUrl: attachment.dataUrl, mediaMime: attachment.mimeType }
            : {}),
          ...(attachment.fileName ? { fileName: attachment.fileName } : {}),
          ...(attachment.fileSizeBytes ? { fileSizeBytes: attachment.fileSizeBytes } : {}),
          ...(attachment.extractedText ? { documentText: attachment.extractedText } : {}),
        }
      : {}),
  };

  const controller = new AbortController();
  let timedOut = false;
  const connectTimer = window.setTimeout(
    () => {
      timedOut = true;
      controller.abort();
    },
    attachment ? 32_000 : 26_000,
  );

  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch('/api/forttran-ai', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new SseServerError(errData.error || `AI request failed (${res.status})`);
    }

    if (!res.body || !res.headers.get('content-type')?.includes('text/event-stream')) {
      window.clearTimeout(connectTimer);
      const data = (await res.json().catch(() => ({}))) as {
        text?: string;
        mode?: ForttranCapabilityMode;
        error?: string;
      };
      if (data.error) throw new SseServerError(data.error);
      const full = data.text || 'I could not generate a response right now.';
      onChunk(full);
      return { text: full, mode: data.mode };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';
    let detectedMode: ForttranCapabilityMode | undefined;
    let referenceImages: AiReferenceImage[] | undefined;
    let firstByteReceived = false;

    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('Aborted', 'AbortError');
      }
      const { value, done } = await reader.read();
      if (done) break;
      if (!firstByteReceived) {
        firstByteReceived = true;
        window.clearTimeout(connectTimer);
      }
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr) continue;

        let parsed: {
          meta?: { mode: ForttranCapabilityMode; provider: string; model: string };
          status?: 'continuing' | 'references' | 'done';
          references?: AiReferenceImage[];
          chunk?: string;
          done?: boolean;
          error?: string;
        };
        try {
          parsed = JSON.parse(jsonStr);
        } catch {
          continue;
        }
        if (parsed.error) {
          throw new SseServerError(parsed.error);
        }
        if (parsed.meta) {
          detectedMode = parsed.meta.mode;
          onMeta?.(parsed.meta);
        }
        if (Array.isArray(parsed.references) && parsed.references.length > 0) {
          referenceImages = parsed.references;
          onReferences?.(parsed.references);
        }
        if (parsed.status === 'continuing' || parsed.status === 'done') {
          onStatus?.(parsed.status);
        }
        if (parsed.chunk) {
          accumulated += parsed.chunk;
          onChunk(accumulated);
        }
      }
    }

    return {
      text: accumulated || 'I could not generate a response right now.',
      mode: detectedMode,
      references: referenceImages,
    };
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError' && !timedOut)) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (timedOut || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new Error('FortTran AI took too long to respond. Please try again.');
    }
    if (err instanceof SseServerError || err instanceof Error) {
      throw err;
    }
    throw new Error('Unable to reach FortTran AI right now. Please try again.');
  } finally {
    window.clearTimeout(connectTimer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function callForttranAction<T extends Record<string, unknown>>(payload: {
  action: 'read' | 'draft' | 'send' | 'transcribe';
  permissionId?: string;
  chatId?: string;
  chatTitle?: string;
  question?: string;
  messages?: { sender: string; text: string }[];
  messageText?: string;
  senderName?: string;
  senderPhotoURL?: string;
  mediaUrl?: string;
  mediaMime?: string;
  consumeAfterUse?: boolean;
}): Promise<T> {
  const token = await auth.currentUser?.getIdToken().catch(() => '');
  const res = await fetch('/api/forttran-action', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Action failed (${res.status})`);
  }
  return data;
}

export async function generateAiImage(params: {
  prompt: string;
  aspectRatio?: AiAspectRatio;
  sourceImage?: AiAttachment;
}): Promise<{ imageUrl: string; mimeType: string; text: string }> {
  const { prompt, aspectRatio = '1:1', sourceImage } = params;
  return postAi<{ imageUrl: string; mimeType: string; text: string }>({
    action: 'generate_image',
    prompt,
    aspectRatio,
    ...(sourceImage?.kind === 'image'
      ? { mediaUrl: sourceImage.dataUrl, mediaMime: sourceImage.mimeType }
      : {}),
  });
}

export async function summarizeChat(
  messages: { sender: string; text: string }[],
  chatTitle?: string,
): Promise<string> {
  const data = await postAi<{ summary: string }>({
    action: 'summarize',
    messages,
    chatTitle,
  });
  return data.summary || 'No summary available.';
}

export async function fetchSmartReplies(
  messages: { sender: string; text: string }[],
): Promise<string[]> {
  const data = await postAi<{ replies?: string[] }>({
    action: 'smart_replies',
    messages,
  });
  return Array.isArray(data.replies) ? data.replies.slice(0, 3) : [];
}

export async function rewriteDraft(draft: string, tone: string): Promise<string> {
  const data = await postAi<{ text: string }>({
    action: 'rewrite',
    prompt: draft,
    tone,
  });
  return data.text || draft;
}

export async function translateMessageText(text: string, targetLanguage: string): Promise<string> {
  const data = await postAi<{ text: string }>({
    action: 'translate',
    prompt: text,
    targetLanguage,
  });
  return data.text || text;
}
