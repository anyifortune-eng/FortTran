import { GoogleGenAI } from '@google/genai';
import { FORTTRAN_BASE_KNOWLEDGE_PROMPT } from '../src/data/forttranKnowledge.ts';
import {
  buildLanguageEnforcementNote,
  buildStyleAndSearchNote,
  buildSystemPromptForMode,
  detectBlockedSecurityAction,
  detectForttranMode,
  FORTTRAN_SYSTEM_PROMPTS,
  MODE_MODEL_PARAMS,
  needsLiveWebSearch,
  shouldIncludeForttranAppKnowledge,
  trimHistoryToContextWindow,
  type AiResponseStyle,
  type ForttranCapabilityMode,
} from '../src/lib/forttranAiSpec.ts';
import {
  consumePermissionInFirestore,
  extractUidFromBearerToken,
  sendChatMessageViaFirestoreRest,
  verifyFirestorePermission,
} from './firestoreRest.ts';
import {
  fetchLiveWebSearch,
  fetchReferenceImagesOnly,
  type AiReferenceImage,
  type LiveSearchBundle,
} from './liveSearch.ts';

export type AiAspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
export type AiProviderPreference = 'auto_failover' | 'gemini' | 'groq' | 'openrouter';

export interface AiRequestBody {
  action?:
    | 'chat'
    | 'summarize'
    | 'smart_replies'
    | 'rewrite'
    | 'translate'
    | 'generate_image';
  prompt?: string;
  messages?: { sender: string; text: string }[];
  history?: { role: 'user' | 'model'; text: string }[];
  tone?: string;
  targetLanguage?: string;
  mediaUrl?: string;
  mediaMime?: string;
  fileName?: string;
  fileSizeBytes?: number;
  documentText?: string;
  aspectRatio?: AiAspectRatio;
  providerPreference?: AiProviderPreference;
  knowledgeContext?: string;
  modeOverride?: ForttranCapabilityMode;
  chatTitle?: string;
  enableWebSearch?: boolean;
  responseStyle?: AiResponseStyle;
}

export interface ForttranStreamCallbacks {
  onChunk: (chunkText: string) => void;
  onMeta?: (meta: { mode: ForttranCapabilityMode; provider: string; model: string; cached?: boolean }) => void;
  onStatus?: (status: 'continuing' | 'references' | 'done', detail?: Record<string, unknown>) => void;
}

// ---------------------------------------------------------------------------
// Verified Models (Gemini Interactions API + Strong Groq/OpenRouter Fallbacks)
// ---------------------------------------------------------------------------
const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const GROQ_PRIMARY_FAST = 'openai/gpt-oss-120b';
const GROQ_TERTIARY_BACKUP = 'qwen/qwen3.8-27b';
const GROQ_WHISPER_MODEL = 'whisper-large-v3-turbo';

const GEMINI_SEARCH_MODEL = 'gemini-helium';
const GEMINI_TEXT_MODEL = 'gemini-4-hydrogen';
const GEMINI_FAST_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';

const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
const OPENROUTER_FREE_FALLBACK_POOL = [
  'openrouter/free',
  'z-ai/glm-5.3:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3.5-super-vl:free',
];

const CONNECT_TIMEOUT_MS = 3000;
const GEMINI_REQUEST_TIMEOUT_MS = 32000;
const GEMINI_FIRST_BYTE_TIMEOUT_MS = 6000;
const GEMINI_SEARCH_FIRST_BYTE_TIMEOUT_MS = 10000;
const GEMINI_MEDIA_FIRST_BYTE_TIMEOUT_MS = 12000;
const MODEL_COOLDOWN_MS = 120_000;
const MAX_CONTINUE_LOOPS = 3;
const CONTINUATION_INSTRUCTION =
  'Continue exactly where you stopped. Do not repeat anything. Do not start over. Do not say Continuing. Just continue the next sentence.';
const CUT_NOTICE = '\n\nAnswer was long, it was cut to stay fast. Ask me to continue.';

const modelCooldownUntil = new Map<string, number>();

function isModelInCooldown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() > until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function markModelCooldown(model: string): void {
  modelCooldownUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
}

// ---------------------------------------------------------------------------
// 10-Minute In-Memory Response Cache & OpenRouter Live Free Model Pool Cache
// ---------------------------------------------------------------------------
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const responseCache = new Map<
  string,
  {
    text: string;
    mode: ForttranCapabilityMode;
    provider: string;
    model: string;
    references?: AiReferenceImage[];
    expiresAt: number;
  }
>();

let cachedOpenRouterFreeModels: { models: string[]; expiresAt: number } | null = null;

function getCacheKey(mode: ForttranCapabilityMode, prompt: string, historyLen: number): string {
  return `v2::${mode}::${historyLen}::${prompt.trim().toLowerCase().slice(0, 600)}`;
}

function getCachedResponse(key: string) {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return hit;
}

function setCachedResponse(
  key: string,
  entry: {
    text: string;
    mode: ForttranCapabilityMode;
    provider: string;
    model: string;
    references?: AiReferenceImage[];
  },
) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { ...entry, expiresAt: Date.now() + CACHE_TTL_MS });
}

let cachedAiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: GEMINI_REQUEST_TIMEOUT_MS,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function buildSystemInstruction(
  mode: ForttranCapabilityMode,
  userPrompt: string,
  knowledgeContext?: string,
  options?: { enableWebSearch?: boolean; hasGroundedResults?: boolean; responseStyle?: AiResponseStyle },
): string {
  const includeAppKnowledge = shouldIncludeForttranAppKnowledge(userPrompt);
  const custom =
    includeAppKnowledge && typeof knowledgeContext === 'string'
      ? knowledgeContext.trim().slice(0, 3000)
      : '';
  const langEnforcement = buildLanguageEnforcementNote(userPrompt);
  const styleAndSearch = buildStyleAndSearchNote(options);
  return [
    buildSystemPromptForMode(mode, { enableWebSearch: options?.enableWebSearch }),
    langEnforcement,
    styleAndSearch,
    includeAppKnowledge ? `Platform Knowledge:\n${FORTTRAN_BASE_KNOWLEDGE_PROMPT}` : '',
    custom ? `Live Platform Knowledge Updates:\n${custom}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function isTransientDemandError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  return (
    raw.includes('503') ||
    raw.includes('429') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('service_unavailable') ||
    raw.includes('high demand') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('timed out') ||
    raw.includes('aborted')
  );
}

function formatCleanAiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err ?? 'AI request failed.');
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return new Error('FortTran AI is briefly busy due to high demand. Please retry in a moment.');
  }
  if (raw.includes('exceeded your current quota') || raw.includes('RESOURCE_EXHAUSTED')) {
    return new Error('FortTran AI reached a temporary usage limit. Please try again shortly.');
  }
  if (/API_KEY|not configured|All AI providers failed/i.test(raw)) {
    return new Error('FortTran AI is temporarily unavailable right now. Please try again shortly.');
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return new Error(parsed.error.message);
    }
  } catch {
    // plain message
  }
  return err instanceof Error ? err : new Error(raw);
}

function isStaleSearchRefusalText(text: string): boolean {
  return /do not have live browsing in this chat|cannot confirm the current value|google_search tool is not available|live web browsing is not available/i.test(
    text,
  );
}

/**
 * Ensures history contains only non-empty, strictly alternating user -> model pairs
 * and never ends with an unanswered user turn right before the new prompt.
 */
function normalizeAlternatingHistory(
  raw: { role: 'user' | 'model'; text: string }[],
): { role: 'user' | 'model'; text: string }[] {
  const collapsed: { role: 'user' | 'model'; text: string }[] = [];
  for (const turn of raw) {
    const text = (turn?.text || '').trim();
    if (!text) continue;
    const role = turn.role === 'model' ? 'model' : 'user';
    if (role === 'model' && isStaleSearchRefusalText(text)) {
      if (collapsed[collapsed.length - 1]?.role === 'user') {
        collapsed.pop();
      }
      continue;
    }
    const prev = collapsed[collapsed.length - 1];
    if (prev && prev.role === role) {
      // Replace consecutive same-role entries with the latest one so turns stay clean
      collapsed[collapsed.length - 1] = { role, text };
    } else {
      collapsed.push({ role, text });
    }
  }
  // Drop leading model turn or trailing unanswered user turn
  while (collapsed.length > 0 && collapsed[0].role === 'model') {
    collapsed.shift();
  }
  while (collapsed.length > 0 && collapsed[collapsed.length - 1].role === 'user') {
    collapsed.pop();
  }
  return collapsed;
}

/**
 * Strips any `data:<mime>[;codecs=...];base64,<payload>` wrapper into raw base64 bytes
 * and a clean MIME type.
 */
export function parseInlineMedia(
  mediaUrl?: string,
  mediaMime?: string,
): { mimeType: string; data: string } | null {
  if (!mediaUrl || typeof mediaUrl !== 'string') return null;
  const trimmed = mediaUrl.trim();
  if (!trimmed || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return null;
  }

  let detectedMime = mediaMime || '';
  let rawPayload = trimmed;

  const dataUrlMatch = /^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/is.exec(trimmed);
  if (dataUrlMatch) {
    detectedMime = mediaMime || dataUrlMatch[1];
    rawPayload = dataUrlMatch[2];
  } else if (trimmed.startsWith('data:')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) return null;
    const header = trimmed.slice(5, commaIdx);
    const headerMime = header.split(';')[0]?.trim();
    if (!detectedMime && headerMime) {
      detectedMime = headerMime;
    }
    rawPayload = trimmed.slice(commaIdx + 1);
  }

  const cleanMime = detectedMime.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
  const cleanBase64 = rawPayload.replace(/\s+/g, '');
  if (!cleanBase64) return null;

  return {
    mimeType: cleanMime,
    data: cleanBase64,
  };
}

/**
 * Fetches live free OpenRouter models (pricing.prompt == 0 && pricing.completion == 0), cached for 10 min.
 */
async function getOpenRouterFreeModels(): Promise<string[]> {
  if (cachedOpenRouterFreeModels && Date.now() < cachedOpenRouterFreeModels.expiresAt) {
    return cachedOpenRouterFreeModels.models;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
  try {
    const res = await fetch(OPENROUTER_MODELS_URL, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return OPENROUTER_FREE_FALLBACK_POOL;
    }
    const json = (await res.json()) as {
      data?: { id?: string; pricing?: { prompt?: string; completion?: string } }[];
    };
    const liveFree = (json.data || [])
      .filter((m) => {
        if (!m.id || !m.pricing) return false;
        const p = Number(m.pricing.prompt);
        const c = Number(m.pricing.completion);
        return Number.isFinite(p) && Number.isFinite(c) && p === 0 && c === 0;
      })
      .map((m) => m.id as string);

    const prioritized = [
      ...OPENROUTER_FREE_FALLBACK_POOL.filter((id) => id === 'openrouter/free' || liveFree.includes(id)),
      ...liveFree.filter((id) => !OPENROUTER_FREE_FALLBACK_POOL.includes(id)).slice(0, 6),
    ];

    const finalPool = prioritized.length > 0 ? prioritized : OPENROUTER_FREE_FALLBACK_POOL;
    cachedOpenRouterFreeModels = { models: finalPool, expiresAt: Date.now() + CACHE_TTL_MS };
    return finalPool;
  } catch {
    return OPENROUTER_FREE_FALLBACK_POOL;
  } finally {
    clearTimeout(timeout);
  }
}

interface ProviderStreamResult {
  text: string;
  finishReason: string;
  provider: string;
  model: string;
}

function raceConnectTimeout<T>(promise: Promise<T>, controller: AbortController, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      const timer = setTimeout(() => {
        controller.abort();
        reject(new Error(`${label} timed out after ${CONNECT_TIMEOUT_MS}ms`));
      }, CONNECT_TIMEOUT_MS);
      promise.finally(() => clearTimeout(timer)).catch(() => clearTimeout(timer));
    }),
  ]);
}

function linkAbortSignal(target: AbortController, external?: AbortSignal): () => void {
  if (!external) return () => {};
  if (external.aborted) {
    target.abort();
    return () => {};
  }
  const onAbort = () => target.abort();
  external.addEventListener('abort', onAbort, { once: true });
  return () => external.removeEventListener('abort', onAbort);
}

/**
 * Streams OpenAI-compatible SSE from Groq or OpenRouter.
 */
async function streamOpenAiCompatibleOnce(params: {
  provider: 'groq' | 'openrouter';
  model: string;
  systemInstruction: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  temperature: number;
  maxTokens: number;
  topP: number;
  signal?: AbortSignal;
  onChunk: (piece: string) => void;
}): Promise<ProviderStreamResult> {
  const isGroq = params.provider === 'groq';
  const apiKey = isGroq ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error(`${params.provider} provider is currently unavailable`);
  }

  const url = isGroq ? GROQ_CHAT_URL : OPENROUTER_CHAT_URL;
  const controller = new AbortController();
  const detachExternal = linkAbortSignal(controller, params.signal);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (!isGroq) {
    headers['HTTP-Referer'] = process.env.APP_URL || 'https://forttran.app';
    headers['X-Title'] = 'FortTran App';
  }

  try {
    const response = await raceConnectTimeout(
      fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: JSON.stringify({
          model: params.model,
          messages: [{ role: 'system', content: params.systemInstruction }, ...params.messages],
          temperature: params.temperature,
          max_tokens: params.maxTokens,
          top_p: params.topP,
          stream: true,
        }),
      }),
      controller,
      `${params.provider}:${params.model}`,
    );

    if (!response.ok || !response.body) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`${params.provider} (${params.model}) HTTP ${response.status}: ${errBody.slice(0, 180)}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let finishReason = 'stop';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;

        try {
          const parsed = JSON.parse(payload) as {
            choices?: {
              delta?: { content?: string };
              finish_reason?: string | null;
            }[];
          };
          const choice = parsed.choices?.[0];
          const deltaText = choice?.delta?.content ?? '';
          if (deltaText) {
            text += deltaText;
            params.onChunk(deltaText);
          }
          if (choice?.finish_reason) {
            finishReason = choice.finish_reason;
          }
        } catch {
          // partial json frame
        }
      }
    }

    if (!text && finishReason !== 'content_filter') {
      throw new Error(`${params.provider} returned empty output`);
    }

    return {
      text,
      finishReason,
      provider: params.provider,
      model: params.model,
    };
  } finally {
    detachExternal();
  }
}

function extractSearchCitationsFromInteraction(interaction: unknown): Array<{ url: string; title?: string }> {
  const sources: Array<{ url: string; title?: string }> = [];
  const seen = new Set<string>();
  const steps = (interaction as { steps?: Array<Record<string, unknown>> } | undefined)?.steps ?? [];
  for (const step of steps) {
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content as Array<Record<string, unknown>>) {
        if (block?.type === 'text' && Array.isArray(block.annotations)) {
          for (const ann of block.annotations as Array<Record<string, unknown>>) {
            if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url && !seen.has(ann.url)) {
              seen.add(ann.url);
              sources.push({
                url: ann.url,
                title: typeof ann.title === 'string' ? ann.title : undefined,
              });
            }
          }
        }
      }
    } else if (step?.type === 'google_search_result' && Array.isArray(step.result)) {
      for (const item of step.result as Array<Record<string, unknown>>) {
        if (typeof item?.url === 'string' && item.url && !seen.has(item.url)) {
          seen.add(item.url);
          sources.push({
            url: item.url,
            title: typeof item.title === 'string' ? item.title : undefined,
          });
        }
      }
    }
  }
  return sources.slice(0, 4);
}

function isCasualShortTurn(prompt: string): boolean {
  const clean = prompt.trim().toLowerCase();
  if (!clean) return true;
  const words = clean.split(/\s+/);
  if (words.length <= 3 && /^(hi|hello|hey|yo|sup|good\s*(morning|afternoon|evening)|thanks|thank\s*you|ok|okay|bye)\b/i.test(clean)) {
    return true;
  }
  return false;
}

function formatReadableBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Streams Gemini via @google/genai Interactions API with fast timeout guard and error inspection.
 */
async function streamGeminiInteractionOnce(params: {
  model: string;
  mode: ForttranCapabilityMode;
  systemInstruction: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  inlineMedia: { mimeType: string; data: string } | null;
  enableWebSearch?: boolean;
  signal?: AbortSignal;
  onChunk: (piece: string) => void;
}): Promise<ProviderStreamResult> {
  const ai = getAiClient();
  if (!ai) throw new Error('Gemini provider is currently unavailable');

  const lastUser = params.messages[params.messages.length - 1]?.content || '';
  const historyText = params.messages
    .slice(0, -1)
    .map((m) => `${m.role === 'user' ? 'User' : 'Forttran AI'}: ${m.content}`)
    .join('\n');
  const fullPrompt = historyText ? `Conversation so far:\n${historyText}\n\nUser: ${lastUser}` : lastUser;

  const isAudio = Boolean(params.inlineMedia?.mimeType.startsWith('audio/'));
  const isPdfOrDoc = Boolean(
    params.inlineMedia &&
      (params.inlineMedia.mimeType === 'application/pdf' ||
        params.inlineMedia.mimeType.startsWith('application/')),
  );
  const input = params.inlineMedia
    ? [
        isAudio
          ? {
              type: 'audio' as const,
              mime_type: params.inlineMedia.mimeType,
              data: params.inlineMedia.data,
            }
          : isPdfOrDoc
            ? {
                type: 'document' as const,
                mime_type: params.inlineMedia.mimeType,
                data: params.inlineMedia.data,
              }
            : {
                type: 'image' as const,
                mime_type: params.inlineMedia.mimeType,
                data: params.inlineMedia.data,
              },
        { type: 'text' as const, text: fullPrompt },
      ]
    : fullPrompt;

  const shouldAttachSearch =
    Boolean(params.enableWebSearch) &&
    !params.inlineMedia &&
    !isCasualShortTurn(lastUser) &&
    (params.mode === 'chat' || params.mode === 'coding');

  const thinkingLevel = shouldAttachSearch
    ? 'low'
    : params.model === GEMINI_FAST_MODEL || params.model === GEMINI_SEARCH_MODEL
      ? 'minimal'
      : 'low';

  const firstByteLimitMs = params.inlineMedia
    ? GEMINI_MEDIA_FIRST_BYTE_TIMEOUT_MS
    : shouldAttachSearch
      ? GEMINI_SEARCH_FIRST_BYTE_TIMEOUT_MS
      : GEMINI_FIRST_BYTE_TIMEOUT_MS;
  const controller = new AbortController();
  const detachExternal = linkAbortSignal(controller, params.signal);
  let receivedFirstToken = false;
  let timedOutWaiting = false;
  const timeoutTimer = setTimeout(() => {
    if (!receivedFirstToken) {
      timedOutWaiting = true;
      controller.abort();
    }
  }, firstByteLimitMs);

  let text = '';
  let finishReason = 'STOP';
  let groundedSources: Array<{ url: string; title?: string }> = [];

  try {
    const stream = await ai.interactions.create(
      {
        model: params.model,
        input,
        system_instruction: params.systemInstruction,
        generation_config: { thinking_level: thinkingLevel },
        ...(shouldAttachSearch ? { tools: [{ type: 'google_search' as const }] } : {}),
        stream: true,
        store: false,
      },
      { signal: controller.signal },
    );

    for await (const event of stream) {
      if (params.signal?.aborted) {
        throw new Error(`gemini (${params.model}) aborted`);
      }
      if (event.event_type === 'error') {
        const errMsg =
          (event as { error?: { message?: string } }).error?.message ||
          `gemini (${params.model}) stream error`;
        throw new Error(errMsg);
      }
      if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
        if (!receivedFirstToken) {
          receivedFirstToken = true;
          clearTimeout(timeoutTimer);
        }
        text += event.delta.text;
        params.onChunk(event.delta.text);
      } else if (event.event_type === 'interaction.completed' && event.interaction) {
        if (!receivedFirstToken) {
          receivedFirstToken = true;
          clearTimeout(timeoutTimer);
        }
        if (event.interaction.status === 'incomplete') {
          finishReason = 'MAX_TOKENS';
        }
        if (shouldAttachSearch) {
          groundedSources = extractSearchCitationsFromInteraction(event.interaction);
        }
      }
    }
  } catch (err) {
    const finalErr = timedOutWaiting
      ? new Error(`gemini (${params.model}) timed out waiting for first byte`)
      : err;
    if (isTransientDemandError(finalErr)) {
      markModelCooldown(params.model);
    }
    throw finalErr;
  } finally {
    clearTimeout(timeoutTimer);
    detachExternal();
  }

  if (!text) {
    throw new Error(`gemini (${params.model}) returned empty output`);
  }

  if (groundedSources.length > 0 && !text.includes(groundedSources[0].url)) {
    const sourceLines = groundedSources
      .map((s) => `- ${s.title ? `[${s.title}](${s.url})` : s.url}`)
      .join('\n');
    const appendix = `\n\n**Sources:**\n${sourceLines}`;
    text += appendix;
    params.onChunk(appendix);
  }

  return {
    text,
    finishReason,
    provider: 'gemini',
    model: params.model,
  };
}

function isTruncatedFinishReason(reason: string): boolean {
  const upper = (reason || '').toUpperCase();
  return upper === 'LENGTH' || upper === 'MAX_TOKENS';
}

function isSafetyFinishReason(reason: string): boolean {
  const upper = (reason || '').toUpperCase();
  return upper === 'CONTENT_FILTER' || upper === 'SAFETY' || upper === 'RECITATION';
}

type CandidateTarget =
  | { provider: 'groq'; model: string }
  | { provider: 'gemini'; model: string }
  | { provider: 'openrouter'; model: string };

async function buildSmartCandidateList(params: {
  hasMedia: boolean;
  preference?: AiProviderPreference;
  promptLength?: number;
  mode?: ForttranCapabilityMode;
  preferSearch?: boolean;
}): Promise<CandidateTarget[]> {
  const {
    hasMedia,
    preference = 'auto_failover',
    promptLength = 0,
    mode = 'chat',
    preferSearch = false,
  } = params;
  const hasGroq = Boolean(process.env.GROQ_API_KEY);
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY);

  const openRouterPool = hasOpenRouter ? await getOpenRouterFreeModels() : [];
  const openRouterPick = openRouterPool[0] || 'openrouter/free';

  const targets: CandidateTarget[] = [];
  const pushGeminiModels = (preferStrongFirst = false) => {
    if (!hasGemini) return;
    const ordered = preferSearch
      ? [GEMINI_SEARCH_MODEL, GEMINI_TEXT_MODEL, GEMINI_FAST_MODEL]
      : preferStrongFirst
        ? [GEMINI_TEXT_MODEL, GEMINI_SEARCH_MODEL, GEMINI_FAST_MODEL]
        : [GEMINI_SEARCH_MODEL, GEMINI_FAST_MODEL, GEMINI_TEXT_MODEL];
    for (const gm of ordered) {
      if (!isModelInCooldown(gm)) {
        targets.push({ provider: 'gemini', model: gm });
      }
    }
  };

  if (hasMedia) {
    pushGeminiModels(true);
    if (targets.length === 0 && hasGemini) {
      targets.push({ provider: 'gemini', model: GEMINI_FAST_MODEL });
    }
    return targets;
  }

  if (preference === 'groq') {
    if (hasGroq) {
      targets.push({ provider: 'groq', model: GROQ_PRIMARY_FAST });
      targets.push({ provider: 'groq', model: GROQ_TERTIARY_BACKUP });
    }
    pushGeminiModels(false);
    if (hasOpenRouter) targets.push({ provider: 'openrouter', model: openRouterPick });
    return targets;
  }

  if (preference === 'openrouter') {
    if (hasOpenRouter) targets.push({ provider: 'openrouter', model: openRouterPick });
    pushGeminiModels(false);
    if (hasGroq) targets.push({ provider: 'groq', model: GROQ_PRIMARY_FAST });
    return targets;
  }

  if (preference === 'gemini') {
    pushGeminiModels(mode === 'coding' || promptLength > 2000);
    if (hasGroq) {
      targets.push({ provider: 'groq', model: GROQ_PRIMARY_FAST });
      targets.push({ provider: 'groq', model: GROQ_TERTIARY_BACKUP });
    }
    if (hasOpenRouter) targets.push({ provider: 'openrouter', model: openRouterPick });
    return targets;
  }

  // When live Google Search grounding is active, always try Gemini search-capable models first
  if (preferSearch && hasGemini) {
    pushGeminiModels(false);
    if (targets.length === 0) {
      targets.push({ provider: 'gemini', model: GEMINI_SEARCH_MODEL });
    }
    if (hasGroq) {
      targets.push({ provider: 'groq', model: GROQ_PRIMARY_FAST });
      targets.push({ provider: 'groq', model: GROQ_TERTIARY_BACKUP });
    }
    if (hasOpenRouter) {
      targets.push({ provider: 'openrouter', model: openRouterPick });
    }
    return targets;
  }

  // Smart default auto_failover:
  // Long prompt (>2000 chars) or coding -> Gemini Hydrogen + Groq 120B race
  const preferStrong = mode === 'coding' || promptLength > 2000;
  if (preferStrong) {
    if (hasGemini && !isModelInCooldown(GEMINI_TEXT_MODEL)) {
      targets.push({ provider: 'gemini', model: GEMINI_TEXT_MODEL });
    }
    if (hasGroq) {
      targets.push({ provider: 'groq', model: GROQ_PRIMARY_FAST });
    }
    if (hasGemini && !isModelInCooldown(GEMINI_SEARCH_MODEL)) {
      targets.push({ provider: 'gemini', model: GEMINI_SEARCH_MODEL });
    }
    if (hasGemini && !isModelInCooldown(GEMINI_FAST_MODEL)) {
      targets.push({ provider: 'gemini', model: GEMINI_FAST_MODEL });
    }
  } else {
    if (hasGroq) {
      targets.push({ provider: 'groq', model: GROQ_PRIMARY_FAST });
    }
    pushGeminiModels(false);
  }

  if (hasGroq) {
    targets.push({ provider: 'groq', model: GROQ_TERTIARY_BACKUP });
  }
  if (hasOpenRouter) {
    targets.push({ provider: 'openrouter', model: openRouterPick });
  }

  return targets;
}

async function runTopProviderRace(params: {
  racers: CandidateTarget[];
  mode: ForttranCapabilityMode;
  systemInstruction: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  temperature: number;
  maxTokens: number;
  topP: number;
  enableWebSearch?: boolean;
  callbacks: ForttranStreamCallbacks;
}): Promise<{ target: CandidateTarget; result: ProviderStreamResult }> {
  const { racers, mode, systemInstruction, messages, temperature, maxTokens, topP, enableWebSearch, callbacks } = params;
  const controllers = racers.map(() => new AbortController());
  const buffers: string[][] = racers.map(() => []);
  let winnerIdx: number | null = null;

  const attempts = racers.map((target, idx) => {
    const controller = controllers[idx];
    const onPiece = (piece: string) => {
      if (!piece) return;
      if (winnerIdx === null) {
        winnerIdx = idx;
        controllers.forEach((ctrl, otherIdx) => {
          if (otherIdx !== idx) ctrl.abort();
        });
        callbacks.onMeta?.({ mode, provider: target.provider, model: target.model });
        for (const buffered of buffers[idx]) {
          callbacks.onChunk(buffered);
        }
        buffers[idx].length = 0;
        callbacks.onChunk(piece);
        return;
      }
      if (winnerIdx === idx) {
        callbacks.onChunk(piece);
      } else {
        buffers[idx].push(piece);
      }
    };

    const run =
      target.provider === 'gemini'
        ? streamGeminiInteractionOnce({
            model: target.model,
            mode,
            systemInstruction,
            messages,
            inlineMedia: null,
            enableWebSearch,
            signal: controller.signal,
            onChunk: onPiece,
          })
        : streamOpenAiCompatibleOnce({
            provider: target.provider,
            model: target.model,
            systemInstruction,
            messages,
            temperature,
            maxTokens,
            topP,
            signal: controller.signal,
            onChunk: onPiece,
          });

    return run.then((result) => {
      if (winnerIdx !== null && winnerIdx !== idx) {
        throw new Error(`Lost parallel race to candidate ${winnerIdx}`);
      }
      return { target, result };
    });
  });

  return Promise.any(attempts);
}

/**
 * Main streaming AI handler with mode auto-detection, 3s race/timeout, cache, and 3-loop auto-continue.
 */
export async function handleAiStream(
  body: AiRequestBody,
  callbacksOrOnChunk: ForttranStreamCallbacks | ((chunkText: string) => void),
): Promise<{ text: string; mode: ForttranCapabilityMode }> {
  const callbacks: ForttranStreamCallbacks =
    typeof callbacksOrOnChunk === 'function'
      ? { onChunk: callbacksOrOnChunk }
      : callbacksOrOnChunk;

  const userPrompt = (body.prompt || '').trim();
  const documentText = typeof body.documentText === 'string' ? body.documentText.trim() : '';
  const inlineMedia = parseInlineMedia(body.mediaUrl, body.mediaMime);

  if (!userPrompt && !inlineMedia && !documentText) {
    throw new Error('Prompt or file attachment is required.');
  }

  // Enforce clean 10 MB binary limit on inline uploads
  if (inlineMedia && inlineMedia.data.length > 14_500_000) {
    throw new Error('Attached file exceeds the 10 MB maximum upload limit.');
  }

  // Level 4 NEVER ALLOW hard block
  const blockCheck = detectBlockedSecurityAction(userPrompt);
  if (blockCheck.blocked) {
    callbacks.onMeta?.({ mode: 'chat', provider: 'forttran-guard', model: 'security-policy' });
    callbacks.onChunk(blockCheck.message);
    callbacks.onStatus?.('done');
    return { text: blockCheck.message, mode: 'chat' };
  }

  const mode = body.modeOverride || detectForttranMode(userPrompt);
  const modelParams = MODE_MODEL_PARAMS[mode];
  const enableWebSearch = body.enableWebSearch !== false;
  const shouldAttachSearch =
    enableWebSearch &&
    !inlineMedia &&
    !isCasualShortTurn(userPrompt) &&
    (mode === 'chat' || mode === 'coding');
  const isCreativeOrAdviceOnly =
    /\b(write\s+(a|an|me)|draft|compose|poem|story|essay|speech|email|letter|joke|tips\s+to)\b/i.test(
      userPrompt,
    ) && !/\b(news|headline|rate|price|weather|score)\b/i.test(userPrompt);
  const liveSearchNeeded =
    shouldAttachSearch &&
    !isCreativeOrAdviceOnly &&
    (needsLiveWebSearch(userPrompt) ||
      /\b(search|news|headline|headlines|rate|price|weather|score)\b/i.test(userPrompt));

  const liveBundle: LiveSearchBundle = liveSearchNeeded
    ? await fetchLiveWebSearch(userPrompt)
    : { contextText: '', sources: [], images: [] };
  const hasGroundedResults = Boolean(liveBundle.contextText);
  const useProviderSearchTool = shouldAttachSearch && !hasGroundedResults && !isCreativeOrAdviceOnly;

  // Send verified news/search reference photos immediately instead of waiting for the full text stream
  if (liveBundle.images.length > 0) {
    callbacks.onStatus?.('references', { mode, references: liveBundle.images });
  }

  // Fetch reasonable reference images in parallel during normal chat inference when search didn't already run
  const visualImagesPromise: Promise<AiReferenceImage[]> =
    !liveSearchNeeded && !inlineMedia && !documentText && mode === 'chat'
      ? fetchReferenceImagesOnly(userPrompt, mode).catch(() => [])
      : Promise.resolve([]);

  const systemInstruction = buildSystemInstruction(mode, userPrompt, body.knowledgeContext, {
    enableWebSearch: shouldAttachSearch,
    hasGroundedResults,
    responseStyle: body.responseStyle,
  });

  const isAudio = Boolean(inlineMedia?.mimeType.startsWith('audio/'));
  const isPdfOrDoc = Boolean(
    inlineMedia &&
      (inlineMedia.mimeType === 'application/pdf' ||
        inlineMedia.mimeType.startsWith('application/')),
  );
  const fileLabel = body.fileName ? `"${body.fileName}"` : 'this attached file';
  const fileSizeLabel = formatReadableBytes(body.fileSizeBytes);
  const baseRequestPrompt =
    userPrompt ||
    (isAudio
      ? 'Transcribe this voice note clearly and summarize key points.'
      : isPdfOrDoc
        ? `Read ${fileLabel} carefully and provide a clear summary and key points.`
        : documentText
          ? `Read ${fileLabel} and explain its contents and key points.`
          : `Read and analyze ${fileLabel} thoroughly.`);

  const effectivePrompt = documentText
    ? `The user attached the document ${fileLabel}${fileSizeLabel ? ` (${fileSizeLabel})` : ''}. Read its exact contents below and answer strictly based on this file:\n\n\`\`\`\n${documentText.slice(0, 180_000)}\n\`\`\`\n\nUser request: ${baseRequestPrompt}`
    : isPdfOrDoc && body.fileName
      ? `The user attached the PDF file ${fileLabel}${fileSizeLabel ? ` (${fileSizeLabel})` : ''}. Read the attached document carefully and answer strictly based on its real contents.\n\nUser request: ${baseRequestPrompt}`
      : baseRequestPrompt;

  const promptForModel = hasGroundedResults
    ? `${effectivePrompt}\n\n${liveBundle.contextText}`
    : effectivePrompt;

  // Transcribe voice attachment with Groq Whisper v3 Turbo first when no custom complex prompt needs Gemini audio
  if (isAudio && inlineMedia && process.env.GROQ_API_KEY && !userPrompt) {
    try {
      const transcript = await transcribeAudioWithGroq(inlineMedia.data, inlineMedia.mimeType);
      if (transcript) {
        const formatted = `Voice note transcription (single attached file):\n\n"${transcript}"`;
        callbacks.onMeta?.({ mode: 'in_app_read', provider: 'groq', model: GROQ_WHISPER_MODEL });
        callbacks.onChunk(formatted);
        callbacks.onStatus?.('done');
        return { text: formatted, mode: 'in_app_read' };
      }
    } catch {
      // Fall through cleanly to Gemini multimodal audio
    }
  }

  // Check 10-minute response cache for stateless non-live text prompts (never cache attached files or live web search)
  const rawHistory = normalizeAlternatingHistory(Array.isArray(body.history) ? body.history : []);
  const canCache =
    !inlineMedia &&
    !documentText &&
    !liveSearchNeeded &&
    !shouldAttachSearch &&
    mode !== 'in_app_read' &&
    mode !== 'in_app_send' &&
    rawHistory.length === 0;
  const cacheKey = canCache
    ? `${getCacheKey(mode, effectivePrompt, 0)}::${body.responseStyle || 'balanced'}::${shouldAttachSearch ? 'ws1' : 'ws0'}`
    : '';

  if (canCache) {
    const cached = getCachedResponse(cacheKey);
    if (cached) {
      callbacks.onMeta?.({
        mode: cached.mode,
        provider: cached.provider,
        model: cached.model,
        cached: true,
      });
      callbacks.onChunk(cached.text);
      callbacks.onStatus?.('done', {
        mode: cached.mode,
        ...(cached.references?.length ? { references: cached.references } : {}),
      });
      return { text: cached.text, mode: cached.mode };
    }
  }

  const trimmedHistory = trimHistoryToContextWindow(systemInstruction, rawHistory, promptForModel);
  const baseMessages: { role: 'user' | 'assistant'; content: string }[] = [
    ...trimmedHistory.map((h) => ({
      role: (h.role === 'model' ? 'assistant' : 'user') as 'user' | 'assistant',
      content: h.text,
    })),
    { role: 'user', content: promptForModel },
  ];

  const candidates = await buildSmartCandidateList({
    hasMedia: Boolean(inlineMedia),
    preference: body.providerPreference,
    promptLength: promptForModel.length,
    mode,
    preferSearch: useProviderSearchTool,
  });

  if (candidates.length === 0) {
    throw new Error('FortTran AI is temporarily unavailable right now. Please try again shortly.');
  }

  let activeTarget: CandidateTarget | null = null;
  let fullText = '';
  let finishReason = 'stop';
  let lastErr: unknown;

  // Parallel first-valid-byte race across top 2 different providers ONLY when Gemini tool search isn't required
  let sequentialStartIdx = 0;
  const canParallelRace =
    !inlineMedia &&
    !useProviderSearchTool &&
    (!body.providerPreference || body.providerPreference === 'auto_failover') &&
    candidates.length >= 2 &&
    candidates[0].provider !== candidates[1].provider;

  if (canParallelRace) {
    sequentialStartIdx = 2;
    try {
      const raceWin = await runTopProviderRace({
        racers: candidates.slice(0, 2),
        mode,
        systemInstruction,
        messages: baseMessages,
        temperature: modelParams.temperature,
        maxTokens: modelParams.maxTokens,
        topP: modelParams.topP,
        enableWebSearch: useProviderSearchTool,
        callbacks,
      });
      activeTarget = raceWin.target;
      fullText = raceWin.result.text;
      finishReason = raceWin.result.finishReason;
    } catch (err) {
      lastErr = err;
    }
  }

  // Sequential failover across remaining providers (or all providers for media/pinned preference)
  if (!activeTarget) {
    for (const target of candidates.slice(sequentialStartIdx)) {
      let localAccumulated = '';
      try {
        const result =
          target.provider === 'gemini'
            ? await streamGeminiInteractionOnce({
                model: target.model,
                mode,
                systemInstruction,
                messages: baseMessages,
                inlineMedia,
                enableWebSearch: useProviderSearchTool,
                onChunk: (piece) => {
                  if (!localAccumulated) {
                    callbacks.onMeta?.({ mode, provider: target.provider, model: target.model });
                  }
                  localAccumulated += piece;
                  callbacks.onChunk(piece);
                },
              })
            : await streamOpenAiCompatibleOnce({
                provider: target.provider,
                model: target.model,
                systemInstruction,
                messages: baseMessages,
                temperature: modelParams.temperature,
                maxTokens: modelParams.maxTokens,
                topP: modelParams.topP,
                onChunk: (piece) => {
                  if (!localAccumulated) {
                    callbacks.onMeta?.({ mode, provider: target.provider, model: target.model });
                  }
                  localAccumulated += piece;
                  callbacks.onChunk(piece);
                },
              });

        activeTarget = target;
        fullText = result.text;
        finishReason = result.finishReason;
        break;
      } catch (err) {
        lastErr = err;
        if (localAccumulated) {
          fullText = localAccumulated;
          activeTarget = target;
          break;
        }
      }
    }
  }

  if (!activeTarget) {
    throw formatCleanAiError(lastErr || new Error('All AI providers failed or timed out.'));
  }

  if (isSafetyFinishReason(finishReason)) {
    const safeMsg = fullText || 'I cannot provide a response to that request safely.';
    if (!fullText) callbacks.onChunk(safeMsg);
    callbacks.onStatus?.('done');
    return { text: safeMsg, mode };
  }

  // Token Finish Fix: Auto-continue up to MAX_CONTINUE_LOOPS (3) when cut mid-answer
  let continueCount = 0;
  while (isTruncatedFinishReason(finishReason) && continueCount < MAX_CONTINUE_LOOPS) {
    continueCount += 1;
    callbacks.onStatus?.('continuing', { mode, attempt: continueCount });

    const continuationMessages: { role: 'user' | 'assistant'; content: string }[] = [
      ...baseMessages,
      { role: 'assistant', content: fullText.slice(-6000) },
      { role: 'user', content: CONTINUATION_INSTRUCTION },
    ];

    try {
      const contRes =
        activeTarget.provider === 'gemini'
          ? await streamGeminiInteractionOnce({
              model: activeTarget.model,
              mode,
              systemInstruction,
              messages: continuationMessages,
              inlineMedia: null,
              onChunk: (piece) => callbacks.onChunk(piece),
            })
          : await streamOpenAiCompatibleOnce({
              provider: activeTarget.provider,
              model: activeTarget.model,
              systemInstruction,
              messages: continuationMessages,
              temperature: modelParams.temperature,
              maxTokens: modelParams.maxTokens,
              topP: modelParams.topP,
              onChunk: (piece) => callbacks.onChunk(piece),
            });

      fullText += contRes.text;
      finishReason = contRes.finishReason;
      if (isSafetyFinishReason(finishReason)) break;
    } catch {
      break;
    }
  }

  if (isTruncatedFinishReason(finishReason) && continueCount >= MAX_CONTINUE_LOOPS) {
    fullText += CUT_NOTICE;
    callbacks.onChunk(CUT_NOTICE);
  }

  if (
    hasGroundedResults &&
    liveBundle.sources.length > 0 &&
    !liveBundle.sources.some((s) => fullText.includes(s.url))
  ) {
    const sourceLines = liveBundle.sources
      .map((s) => {
        const cleanTitle = (s.title || s.sourceName || 'Source')
          .replace(/[\[\]\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        return `- [${cleanTitle}](${s.url.trim()})`;
      })
      .join('\n');
    const appendix = `\n\n**Sources:**\n${sourceLines}`;
    fullText += appendix;
    callbacks.onChunk(appendix);
  }

  const extraImages = await visualImagesPromise;
  const referenceImages = (liveBundle.images.length > 0 ? liveBundle.images : extraImages).slice(0, 3);

  if (
    canCache &&
    fullText &&
    !isTruncatedFinishReason(finishReason) &&
    !isStaleSearchRefusalText(fullText)
  ) {
    setCachedResponse(cacheKey, {
      text: fullText,
      mode,
      provider: activeTarget.provider,
      model: activeTarget.model,
      ...(referenceImages.length > 0 ? { references: referenceImages } : {}),
    });
  }

  callbacks.onStatus?.('done', {
    mode,
    ...(referenceImages.length > 0 ? { references: referenceImages } : {}),
  });
  return { text: fullText, mode };
}

/**
 * Transcribes a single user-picked voice note using Groq whisper-large-v3-turbo.
 */
export async function transcribeAudioWithGroq(base64Data: string, mimeType: string): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('Voice transcription service is currently unavailable.');
  }

  const ext = mimeType.includes('mp4')
    ? 'm4a'
    : mimeType.includes('ogg')
      ? 'ogg'
      : mimeType.includes('wav')
        ? 'wav'
        : mimeType.includes('mpeg') || mimeType.includes('mp3')
          ? 'mp3'
          : 'webm';

  const buffer = Buffer.from(base64Data, 'base64');
  const form = new FormData();
  const blob = new Blob([buffer], { type: mimeType || 'audio/webm' });
  form.append('file', blob, `voice_note.${ext}`);
  form.append('model', GROQ_WHISPER_MODEL);
  form.append('response_format', 'json');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(GROQ_TRANSCRIBE_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Groq Whisper HTTP ${res.status}: ${errText.slice(0, 150)}`);
    }
    const json = (await res.json()) as { text?: string };
    return (json.text || '').trim();
  } finally {
    clearTimeout(timeout);
  }
}

export async function handleAiAction(body: AiRequestBody): Promise<Record<string, unknown>> {
  const action = body.action || 'chat';

  if (action === 'generate_image') {
    const prompt = (body.prompt || '').trim();
    if (!prompt) throw new Error('Image description prompt is required.');

    const ai = getAiClient();
    if (!ai) throw new Error('Image generation service is currently unavailable.');

    const aspectRatio = body.aspectRatio || '1:1';
    const inlineMedia = parseInlineMedia(body.mediaUrl, body.mediaMime);
    const input =
      inlineMedia && inlineMedia.mimeType.startsWith('image/')
        ? [
            { type: 'image' as const, mime_type: inlineMedia.mimeType, data: inlineMedia.data },
            { type: 'text' as const, text: prompt },
          ]
        : prompt;

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_IMAGE_MODEL,
        contents:
          typeof input === 'string'
            ? input
            : {
                parts: [
                  { inlineData: { mimeType: inlineMedia!.mimeType, data: inlineMedia!.data } },
                  { text: prompt },
                ],
              },
        config: { imageConfig: { aspectRatio } },
      });

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      let imageUrl = '';
      let mimeType = 'image/png';
      const textNotes: string[] = [];

      for (const part of parts) {
        if (part.thought) continue;
        if (part.inlineData?.data && !imageUrl) {
          mimeType = part.inlineData.mimeType || 'image/png';
          imageUrl = `data:${mimeType};base64,${part.inlineData.data}`;
        } else if (part.text) {
          textNotes.push(part.text.trim());
        }
      }

      if (!imageUrl) {
        throw new Error(textNotes.join(' ') || 'No image was returned for that prompt.');
      }

      return { imageUrl, mimeType, text: textNotes.join('\n').trim() };
    } catch (err) {
      throw formatCleanAiError(err);
    }
  }

  if (action === 'summarize') {
    const transcript = (body.messages || [])
      .slice(-40)
      .map((m) => `${m.sender}: ${m.text}`)
      .join('\n');

    if (!transcript.trim()) {
      return { summary: 'No messages to summarize yet.' };
    }

    const msgCount = (body.messages || []).length;
    const chatLabel = body.chatTitle ? `"${body.chatTitle}"` : 'this chat';
    let out = '';
    await handleAiStream(
      {
        modeOverride: 'in_app_read',
        prompt: `Summarise ${chatLabel} (${msgCount} messages read). Key points and action items only:\n\n${transcript}`,
        providerPreference: body.providerPreference,
      },
      (piece) => {
        out += piece;
      },
    );
    return { summary: out.trim() || 'Unable to generate summary.' };
  }

  if (action === 'smart_replies') {
    const transcript = (body.messages || [])
      .slice(-10)
      .map((m) => `${m.sender}: ${m.text}`)
      .join('\n');
    const ai = getAiClient();
    const smartModel = isModelInCooldown(GEMINI_TEXT_MODEL) ? GEMINI_FAST_MODEL : GEMINI_TEXT_MODEL;
    if (ai) {
      try {
        const controller = new AbortController();
        const interaction = await Promise.race([
          ai.interactions.create(
            {
              model: smartModel,
              input: `Based on this recent conversation, suggest 3 short, natural replies in plain English (each under 12 words):\n\n${transcript}`,
              system_instruction: FORTTRAN_SYSTEM_PROMPTS.chat,
              generation_config: {
                thinking_level: smartModel === GEMINI_FAST_MODEL ? 'minimal' : 'low',
              },
              store: false,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    replies: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['replies'],
                },
              },
            },
            { signal: controller.signal },
          ),
          new Promise<never>((_, reject) =>
            setTimeout(() => {
              controller.abort();
              reject(new Error('smart_replies timeout'));
            }, 5000),
          ),
        ]);
        const parsed = JSON.parse((interaction.output_text ?? '{}').trim()) as {
          replies?: string[];
        };
        if (Array.isArray(parsed.replies) && parsed.replies.length > 0) {
          return { replies: parsed.replies.slice(0, 3) };
        }
      } catch {
        // fallback below
      }
    }
    return {
      replies: ['Sounds good!', 'Let me check and get back to you.', 'Thanks for the update!'],
    };
  }

  if (action === 'rewrite') {
    const draft = (body.prompt || '').trim();
    const tone = (body.tone || 'clear and natural').trim();
    if (!draft) return { text: '' };
    let out = '';
    await handleAiStream(
      {
        modeOverride: 'chat',
        prompt: `Rewrite or translate this message draft to be ${tone}. Return only the revised message text with no quotes or preamble:\n\n${draft}`,
        providerPreference: body.providerPreference,
      },
      (piece) => {
        out += piece;
      },
    );
    return { text: out.trim() || draft };
  }

  if (action === 'translate') {
    const sourceText = (body.prompt || '').trim();
    const targetLang = (body.targetLanguage || 'English').trim();
    if (!sourceText) return { text: '' };
    let out = '';
    await handleAiStream(
      {
        modeOverride: 'translator',
        prompt: `Translate to ${targetLang}: ${sourceText}`,
        providerPreference: body.providerPreference,
      },
      (piece) => {
        out += piece;
      },
    );
    return { text: out.trim() || sourceText };
  }

  // Standard chat with automatic mode detection
  let text = '';
  let references: AiReferenceImage[] | undefined;
  const result = await handleAiStream(body, {
    onChunk: (piece) => {
      text += piece;
    },
    onStatus: (_status, detail) => {
      if (detail && Array.isArray(detail.references)) {
        references = detail.references as AiReferenceImage[];
      }
    },
  });
  return {
    text: result.text || text.trim(),
    mode: result.mode,
    ...(references?.length ? { references } : {}),
  };
}

// ---------------------------------------------------------------------------
// Permission-Verified Action Endpoint Handler (/api/forttran-action)
// ---------------------------------------------------------------------------
export interface ForttranActionBody {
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
}

export async function handleForttranAction(
  body: ForttranActionBody,
  authHeader?: string,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const action = body?.action;
  if (!action || !['read', 'draft', 'send', 'transcribe'].includes(action)) {
    return { status: 400, payload: { error: 'Unsupported action type.' } };
  }

  // Enforce Level 4 NEVER ALLOW hard block on server
  const textToCheck = [body.question || '', body.messageText || ''].join(' ').trim();
  const blocked = detectBlockedSecurityAction(textToCheck);
  if (blocked.blocked) {
    return { status: 403, payload: { error: blocked.message, blocked: true } };
  }

  const authInfo = extractUidFromBearerToken(authHeader);
  if (!authInfo) {
    return { status: 401, payload: { error: 'Authentication token required for in-app actions.' } };
  }

  const { idToken, claims } = authInfo;

  // Transcribe action: verify permission if tied to an in-chat voice note
  if (action === 'transcribe') {
    const inline = parseInlineMedia(body.mediaUrl, body.mediaMime);
    if (!inline) {
      return { status: 400, payload: { error: 'Valid audio attachment is required.' } };
    }
    if (body.chatId) {
      const check = await verifyFirestorePermission({
        permissionId: body.permissionId || '',
        expectedUid: claims.uid,
        expectedChatId: body.chatId,
        expectedType: 'read',
        idToken,
      });
      if (!check.ok) {
        return { status: check.status, payload: { error: check.error } };
      }
      if (body.consumeAfterUse) {
        await consumePermissionInFirestore(check.permission.id, idToken);
      }
    }

    try {
      if (process.env.GROQ_API_KEY) {
        const transcript = await transcribeAudioWithGroq(inline.data, inline.mimeType);
        return {
          status: 200,
          payload: {
            ok: true,
            transcript,
            provider: 'groq',
            model: GROQ_WHISPER_MODEL,
          },
        };
      }
    } catch {
      // fall back to Gemini audio
    }

    const ai = getAiClient();
    if (!ai) {
      return { status: 500, payload: { error: 'No transcription service available on server.' } };
    }
    const interaction = await ai.interactions.create({
      model: GEMINI_TEXT_MODEL,
      input: [
        { type: 'audio', mime_type: inline.mimeType, data: inline.data },
        {
          type: 'text',
          text: 'Transcribe this single voice note accurately in simple English. Return the transcription cleanly.',
        },
      ],
      store: false,
    });
    return {
      status: 200,
      payload: {
        ok: true,
        transcript: (interaction.output_text || '').trim(),
        provider: 'gemini',
        model: GEMINI_TEXT_MODEL,
      },
    };
  }

  const chatId = (body.chatId || '').trim();
  const permissionId = (body.permissionId || '').trim();

  if (!chatId || !permissionId) {
    return { status: 400, payload: { error: 'chatId and permissionId are required.' } };
  }

  const expectedType: 'read' | 'draft' | 'send' = action;
  const verification = await verifyFirestorePermission({
    permissionId,
    expectedUid: claims.uid,
    expectedChatId: chatId,
    expectedType,
    idToken,
  });

  if (!verification.ok) {
    return { status: verification.status, payload: { error: verification.error } };
  }

  if (action === 'read') {
    const inline = parseInlineMedia(body.mediaUrl, body.mediaMime);
    const msgs = Array.isArray(body.messages) ? body.messages.slice(-50) : [];
    const question = (body.question || 'Summarise this chat clearly.').trim();
    const chatLabel = (body.chatTitle || chatId).trim();

    if (inline && inline.mimeType.startsWith('audio/')) {
      let transcript = '';
      if (process.env.GROQ_API_KEY) {
        transcript = await transcribeAudioWithGroq(inline.data, inline.mimeType).catch(() => '');
      }
      if (transcript) {
        if (body.consumeAfterUse) await consumePermissionInFirestore(permissionId, idToken);
        return {
          status: 200,
          payload: {
            ok: true,
            mode: 'in_app_read',
            answer: `Read 1 voice note in ${chatLabel}:\n\n"${transcript}"`,
            messageCount: 1,
          },
        };
      }
    }

    const transcriptText = msgs.map((m) => `${m.sender}: ${m.text}`).join('\n');
    const promptText = inline
      ? `Chat: "${chatLabel}". User request: ${question}`
      : `Chat: "${chatLabel}" (${msgs.length} messages provided).\nUser question: ${question}\n\nMessages:\n${transcriptText || '[No text messages in this window]'}`;

    let answer = '';
    await handleAiStream(
      {
        modeOverride: 'in_app_read',
        prompt: promptText,
        mediaUrl: body.mediaUrl,
        mediaMime: body.mediaMime,
      },
      (piece) => {
        answer += piece;
      },
    );

    if (body.consumeAfterUse) {
      await consumePermissionInFirestore(permissionId, idToken);
    }

    return {
      status: 200,
      payload: {
        ok: true,
        mode: 'in_app_read',
        answer: answer.trim(),
        chatId,
        messageCount: msgs.length,
      },
    };
  }

  if (action === 'draft') {
    const question = (body.question || '').trim();
    const msgs = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
    const context = msgs.map((m) => `${m.sender}: ${m.text}`).join('\n');

    let draft = '';
    await handleAiStream(
      {
        modeOverride: 'in_app_send',
        prompt: `Draft a clear reply for FortTran chat "${body.chatTitle || chatId}" based on this instruction: "${question}". Return ONLY the draft message text ready to send.${context ? `\n\nRecent context:\n${context}` : ''}`,
      },
      (piece) => {
        draft += piece;
      },
    );

    await consumePermissionInFirestore(permissionId, idToken);
    return {
      status: 200,
      payload: { ok: true, mode: 'in_app_send', draft: draft.trim(), chatId },
    };
  }

  // action === 'send': strict single-use verification + real Firestore message write returning real messageId
  const messageText = (body.messageText || '').trim();
  if (!messageText) {
    return { status: 400, payload: { error: 'Exact message text is required to send.' } };
  }

  const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const sendRes = await sendChatMessageViaFirestoreRest({
    idToken,
    chatId,
    messageId,
    senderUid: claims.uid,
    senderName: body.senderName || 'FortTran User',
    senderPhotoURL: body.senderPhotoURL || '',
    text: messageText,
    permissionId,
  });

  if (!sendRes.ok) {
    return { status: sendRes.status, payload: { error: sendRes.error } };
  }

  return {
    status: 200,
    payload: {
      ok: true,
      messageId: sendRes.messageId,
      chatId,
      sentAt: new Date().toISOString(),
    },
  };
}
