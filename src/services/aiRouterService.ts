import {
  askForTranAi,
  callForttranAction,
  fetchSmartReplies,
  generateAiImage,
  rewriteDraft,
  setGlobalAiKnowledgeContext,
  setGlobalAiOptions,
  setGlobalAiProviderPreference,
  streamForTranAi,
  summarizeChat,
  translateMessageText,
  type AiAspectRatio,
  type AiAttachment,
  type AiHistoryTurn,
  type AiProviderPreference,
} from './aiService';
import type { AiResponseStyle, ForttranCapabilityMode } from '../lib/forttranAiSpec';
import { safeGetStorage, safeSetStorage } from '../lib/safeStorage';

const DEFAULT_DAILY_LIMIT = 60;

function getUsageStorageKey(uid: string): string {
  const today = new Date().toISOString().slice(0, 10);
  return `fortran_ai_quota_${uid}_${today}`;
}

export function getAiUsageCount(uid: string): number {
  const raw = safeGetStorage(getUsageStorageKey(uid));
  const parsed = raw ? Number(raw) : 0;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function incrementAiUsage(uid: string): void {
  const next = getAiUsageCount(uid) + 1;
  safeSetStorage(getUsageStorageKey(uid), String(next));
}

function assertAiAccess(uid: string, enabled: boolean, dailyLimit: number): void {
  if (!enabled) {
    throw new Error('FortTran AI is temporarily paused by an administrator.');
  }
  const limit = Math.max(1, dailyLimit || DEFAULT_DAILY_LIMIT);
  if (getAiUsageCount(uid) >= limit) {
    throw new Error(`Daily AI limit (${limit} requests) reached. Limit resets tomorrow.`);
  }
}

export const aiRouterService = {
  syncConfig(
    providerPreference: AiProviderPreference,
    options?: { enableWebSearch?: boolean; responseStyle?: AiResponseStyle },
  ) {
    setGlobalAiProviderPreference(providerPreference);
    if (options) {
      setGlobalAiOptions(options);
    }
  },

  syncKnowledge(content: string) {
    setGlobalAiKnowledgeContext(content);
  },

  async streamChat(params: {
    uid: string;
    enabled?: boolean;
    dailyLimit?: number;
    prompt: string;
    history: AiHistoryTurn[];
    attachment?: AiAttachment;
    modeOverride?: ForttranCapabilityMode;
    enableWebSearch?: boolean;
    signal?: AbortSignal;
    onChunk: (partialFullText: string) => void;
    onMeta?: (meta: { mode: ForttranCapabilityMode; provider: string; model: string }) => void;
    onStatus?: (status: 'continuing' | 'done') => void;
    onReferences?: (refs: import('./aiService').AiReferenceImage[]) => void;
  }): Promise<{
    text: string;
    mode?: ForttranCapabilityMode;
    references?: import('./aiService').AiReferenceImage[];
  }> {
    assertAiAccess(params.uid, params.enabled ?? true, params.dailyLimit ?? DEFAULT_DAILY_LIMIT);
    incrementAiUsage(params.uid);
    return streamForTranAi({
      prompt: params.prompt,
      history: params.history,
      attachment: params.attachment,
      modeOverride: params.modeOverride,
      enableWebSearch: params.enableWebSearch,
      signal: params.signal,
      onChunk: params.onChunk,
      onMeta: params.onMeta,
      onStatus: params.onStatus,
      onReferences: params.onReferences,
    });
  },

  async askInline(params: {
    uid: string;
    enabled?: boolean;
    dailyLimit?: number;
    prompt: string;
    history?: AiHistoryTurn[];
  }): Promise<string> {
    assertAiAccess(params.uid, params.enabled ?? true, params.dailyLimit ?? DEFAULT_DAILY_LIMIT);
    incrementAiUsage(params.uid);
    return askForTranAi(params.prompt, params.history ?? []);
  },

  async runPermittedAction<T extends Record<string, unknown>>(params: {
    uid: string;
    enabled?: boolean;
    dailyLimit?: number;
    payload: Parameters<typeof callForttranAction>[0];
  }): Promise<T> {
    assertAiAccess(params.uid, params.enabled ?? true, params.dailyLimit ?? DEFAULT_DAILY_LIMIT);
    incrementAiUsage(params.uid);
    return callForttranAction<T>(params.payload);
  },

  async generateImage(params: {
    uid: string;
    enabled?: boolean;
    dailyLimit?: number;
    prompt: string;
    aspectRatio?: AiAspectRatio;
    sourceImage?: AiAttachment;
  }) {
    assertAiAccess(params.uid, params.enabled ?? true, params.dailyLimit ?? DEFAULT_DAILY_LIMIT);
    incrementAiUsage(params.uid);
    return generateAiImage({
      prompt: params.prompt,
      aspectRatio: params.aspectRatio,
      sourceImage: params.sourceImage,
    });
  },

  async summarize(params: {
    uid: string;
    enabled?: boolean;
    dailyLimit?: number;
    messages: { sender: string; text: string }[];
    chatTitle?: string;
  }): Promise<string> {
    assertAiAccess(params.uid, params.enabled ?? true, params.dailyLimit ?? DEFAULT_DAILY_LIMIT);
    incrementAiUsage(params.uid);
    return summarizeChat(params.messages, params.chatTitle);
  },

  async smartReplies(params: {
    uid: string;
    enabled?: boolean;
    dailyLimit?: number;
    messages: { sender: string; text: string }[];
  }): Promise<string[]> {
    assertAiAccess(params.uid, params.enabled ?? true, params.dailyLimit ?? DEFAULT_DAILY_LIMIT);
    incrementAiUsage(params.uid);
    return fetchSmartReplies(params.messages);
  },

  async rewrite(params: {
    uid: string;
    enabled?: boolean;
    dailyLimit?: number;
    draft: string;
    tone: string;
  }): Promise<string> {
    assertAiAccess(params.uid, params.enabled ?? true, params.dailyLimit ?? DEFAULT_DAILY_LIMIT);
    incrementAiUsage(params.uid);
    return rewriteDraft(params.draft, params.tone);
  },

  async translate(params: {
    uid: string;
    enabled?: boolean;
    dailyLimit?: number;
    text: string;
    targetLanguage: string;
  }): Promise<string> {
    assertAiAccess(params.uid, params.enabled ?? true, params.dailyLimit ?? DEFAULT_DAILY_LIMIT);
    incrementAiUsage(params.uid);
    return translateMessageText(params.text, params.targetLanguage);
  },
};
