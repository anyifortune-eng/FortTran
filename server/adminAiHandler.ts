import { GoogleGenAI } from '@google/genai';
import {
  extractUidFromBearerToken,
  verifyAdminViaFirestoreRest,
} from './firestoreRest.ts';

export type AdminAiProviderChoice = 'auto' | 'gemini' | 'groq' | 'openrouter';

const GEMINI_MODELS = ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;
const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'] as const;

const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
const OPENROUTER_FREE_PRIORITY = [
  'anthropic/claude-opus-4:free',
  'anthropic/claude-sonnet-4:free',
  'anthropic/claude-3.7-sonnet:free',
  'anthropic/claude-3.5-sonnet:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'z-ai/glm-5.3:free',
  'google/gemma-4-31b-it:free',
  'openrouter/free',
];

const ADMIN_AI_TIMEOUT_MS = 28_000;
const MODELS_CACHE_TTL_MS = 10 * 60 * 1000;

let cachedAiClient: GoogleGenAI | null = null;
let cachedOpenRouterFreeModels: { models: string[]; expiresAt: number } | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: ADMIN_AI_TIMEOUT_MS,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

export function getAdminProviderAvailability() {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY),
    groq: Boolean(process.env.GROQ_API_KEY),
    openrouter: Boolean(process.env.OPENROUTER_API_KEY),
  };
}

async function getTopFreeOpenRouterModels(): Promise<string[]> {
  if (cachedOpenRouterFreeModels && Date.now() < cachedOpenRouterFreeModels.expiresAt) {
    return cachedOpenRouterFreeModels.models;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(OPENROUTER_MODELS_URL, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return OPENROUTER_FREE_PRIORITY.slice(-4);
    const json = (await res.json()) as {
      data?: Array<{ id?: string; pricing?: { prompt?: string; completion?: string } }>;
    };
    const freeIds = (json.data || [])
      .filter((m) => {
        if (!m.id || !m.pricing) return false;
        const p = Number(m.pricing.prompt);
        const c = Number(m.pricing.completion);
        return Number.isFinite(p) && Number.isFinite(c) && p === 0 && c === 0;
      })
      .map((m) => m.id as string);

    // Prioritize any free Anthropic/Claude models first if OpenRouter ever lists one free
    const freeClaude = freeIds.filter((id) => /anthropic|claude/i.test(id));
    const prioritized = [
      ...freeClaude,
      ...OPENROUTER_FREE_PRIORITY.filter(
        (id) => !freeClaude.includes(id) && (id === 'openrouter/free' || freeIds.includes(id)),
      ),
      ...freeIds.filter(
        (id) => !freeClaude.includes(id) && !OPENROUTER_FREE_PRIORITY.includes(id),
      ).slice(0, 4),
    ];

    const finalList = prioritized.length > 0 ? prioritized.slice(0, 6) : ['openrouter/free'];
    cachedOpenRouterFreeModels = { models: finalList, expiresAt: Date.now() + MODELS_CACHE_TTL_MS };
    return finalList;
  } catch {
    return ['nvidia/nemotron-3-ultra-550b-a55b:free', 'z-ai/glm-5.3:free', 'openrouter/free'];
  } finally {
    clearTimeout(timer);
  }
}

export interface AdminAiToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface AdminAiToolResult {
  call_id: string;
  name: string;
  result: string;
}

export interface AdminAiContextSnapshot {
  adminEmail?: string;
  systemConfig?: Record<string, unknown>;
  aiKnowledgeLength?: number;
  aiKnowledgePreview?: string;
  stats?: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    verifiedUsers: number;
    openReports: number;
    totalReports: number;
    activeAnnouncements: number;
    totalAnnouncements: number;
  };
}

export interface AdminAiRequestBody {
  prompt?: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  steps?: unknown[];
  toolResults?: AdminAiToolResult[];
  context?: AdminAiContextSnapshot;
  preferredProvider?: AdminAiProviderChoice;
}

export interface AdminAiResponsePayload {
  text: string;
  toolCalls: AdminAiToolCall[];
  steps: unknown[];
  modelUsed: string;
  providerUsed?: 'gemini' | 'groq' | 'openrouter';
  providerNote?: string;
  providersStatus?: { gemini: boolean; groq: boolean; openrouter: boolean };
  error?: string;
}

const ADMIN_SYSTEM_INSTRUCTION = `You are the FortTran Admin AI Operator — a sharp, calm, capable executive assistant built inside the FortTran Admin & Safety Portal.
You help the verified administrator manage the entire app through natural conversation and real tool execution.

RULES:
1. ACT, DON'T JUST EXPLAIN: Whenever the admin instructs you to inspect data, change any setting, update AI knowledge, publish/edit/toggle/delete an announcement, verify/restore/warn/suspend/delete a user, resolve a moderation report, or open an admin tab, immediately call the right tool(s). You may call multiple tools in one turn when the instruction covers several things.
2. BE ACCURATE WITH REAL DATA: Never guess user IDs, announcement IDs, report IDs, or current settings. Use the live snapshot provided or call list_users / list_reports / list_announcements / get_current_settings first, then act using exact IDs.
3. RESPECT SAFETY CONFIRMATIONS: Destructive actions (deleting a user account, deleting an announcement, suspending a user, banning via a report) are handled by the app's inline confirmation card — call the tool when instructed, and if the tool result says awaiting_confirmation, let the admin know cleanly that a confirmation card is ready for their approval. Never claim an action succeeded if the tool result says error, awaiting_confirmation, or cancelled.
4. NATURAL, CONCISE REPLIES: Speak clearly in plain English. Confirm exactly what changed (old value -> new value) or what was found, with zero fluff.
5. SETTING NAMES & BOUNDS: When updating settings via update_system_settings, only pass the exact fields the admin asked to change:
   - aiDailyLimit: 1..5000
   - callMaxVideoKbps: 250..2500
   - callRingTimeoutSec: 15..120
   - statusExpiryHours: 6..72
   - maxGroupSize: 5..250
   - maxVoiceNoteSec: 15..180
   - maxDocumentKb: 50..250
   - maxPinnedChats: 1..15
   - maxPollOptions: 2..10
   - maxMessageLength: 500..4000
   - slowModeSec: 0..60
   - autoArchiveInactiveDays: 0..365
   - maxQuickReplies: 5..50
   - defaultDisappearingTimerSec: 0 | 86400 | 604800 | 7776000
   - activeAiProvider: "auto_failover" | "gemini" | "groq" | "openrouter"
   - adminAiPreferredProvider: "auto" | "gemini" | "groq" | "openrouter"
   - aiResponseStyle: "concise" | "balanced" | "detailed"
   - globalBannerTone: "info" | "warning" | "success"
   - globalBannerText: max 180 chars (empty string clears the banner)
   - platformName: max 40 chars | companyTagline: max 100 chars | supportEmail: max 160 chars | maintenanceMessage: max 400 chars
6. Never ask for API keys or secrets.`;

export const ADMIN_TOOLS = [
  {
    type: 'function' as const,
    name: 'get_admin_summary',
    description:
      'Fetch live admin overview counts (users, suspended, verified, open reports, active announcements, key config flags, and recent audit log entries).',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'get_current_settings',
    description:
      'Read all current platform system configuration settings and the current AI knowledge instructions.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'update_system_settings',
    description:
      'Update one or more platform settings in Firestore system_config/global. Pass ONLY the fields the admin asked to change.',
    parameters: {
      type: 'object',
      properties: {
        maintenanceMode: { type: 'boolean', description: 'Enable or disable global maintenance mode.' },
        maintenanceMessage: { type: 'string', description: 'Message shown during maintenance mode (max 400 chars).' },
        readOnlyMode: { type: 'boolean', description: 'Put the app into read-only mode.' },
        allowSignups: { type: 'boolean', description: 'Allow new user signups.' },
        allowGuestAccess: { type: 'boolean', description: 'Allow anonymous guest access.' },
        requireVerifiedEmailForChat: { type: 'boolean', description: 'Require verified email before chatting.' },
        enforceAnnouncementConfirm: { type: 'boolean', description: 'Require confirmation on critical announcements.' },
        showWelcomeAdModal: { type: 'boolean', description: 'Show the welcome modal on first visit.' },
        playStartupSound: { type: 'boolean', description: 'Play startup sound effect on launch.' },
        platformName: { type: 'string', description: 'Platform brand name (max 40 chars).' },
        companyTagline: { type: 'string', description: 'Short platform tagline (max 100 chars).' },
        supportEmail: { type: 'string', description: 'Support contact email address (max 160 chars).' },
        globalBannerText: { type: 'string', description: 'Sticky notice bar text at top of app (empty string hides it, max 180 chars).' },
        globalBannerTone: { type: 'string', enum: ['info', 'warning', 'success'], description: 'Visual tone for global banner.' },
        allowCalls: { type: 'boolean', description: 'Allow voice and video calls.' },
        allowScreenShare: { type: 'boolean', description: 'Allow screen sharing in calls.' },
        callMaxVideoKbps: { type: 'integer', description: 'Max video bitrate in kbps (250 to 2500).' },
        callRingTimeoutSec: { type: 'integer', description: 'Incoming call ring timeout in seconds (15 to 120).' },
        allowMediaUploads: { type: 'boolean', description: 'Allow image and document uploads.' },
        allowVoiceNotes: { type: 'boolean', description: 'Allow voice note recording.' },
        maxVoiceNoteSec: { type: 'integer', description: 'Max voice note duration in seconds (15 to 180).' },
        maxDocumentKb: { type: 'integer', description: 'Max document upload size in KB (50 to 250).' },
        allowStatusUpdates: { type: 'boolean', description: 'Allow status/updates stories.' },
        statusExpiryHours: { type: 'integer', description: 'Status expiration window in hours (6 to 72).' },
        allowGroupCreation: { type: 'boolean', description: 'Allow users to create group chats.' },
        maxGroupSize: { type: 'integer', description: 'Max participants per group chat (5 to 250).' },
        allowDisappearingMessages: { type: 'boolean', description: 'Allow disappearing messages.' },
        defaultDisappearingTimerSec: {
          type: 'integer',
          enum: [0, 86400, 604800, 7776000],
          description: 'Default disappearing timer: 0 (off), 86400 (24h), 604800 (7d), 7776000 (90d).',
        },
        allowPolls: { type: 'boolean', description: 'Allow polls in chats.' },
        maxPollOptions: { type: 'integer', description: 'Max choices allowed per poll (2 to 10).' },
        allowMessageEditing: { type: 'boolean', description: 'Allow editing sent messages.' },
        allowMessageDeletion: { type: 'boolean', description: 'Allow deleting messages.' },
        allowForwarding: { type: 'boolean', description: 'Allow message forwarding.' },
        allowReactions: { type: 'boolean', description: 'Allow emoji reactions.' },
        allowLinkPreviews: { type: 'boolean', description: 'Enable rich link highlights and preview cards.' },
        showTypingIndicators: { type: 'boolean', description: 'Show live typing indicators in chats.' },
        showReadReceiptsGlobal: { type: 'boolean', description: 'Allow blue read receipt ticks across chats.' },
        allowUserProfileEditing: { type: 'boolean', description: 'Allow users to edit display name, bio, and avatar.' },
        maxMessageLength: { type: 'integer', description: 'Max characters per message (500 to 4000).' },
        slowModeSec: { type: 'integer', description: 'Anti-spam cooldown seconds between messages (0 to 60).' },
        autoArchiveInactiveDays: { type: 'integer', description: 'Default days before stale chats auto-archive (0 disables, max 365).' },
        allowAbuseReporting: { type: 'boolean', description: 'Allow users to submit moderation reports.' },
        maxPinnedChats: { type: 'integer', description: 'Max pinned chats per user (1 to 15).' },
        allowChatExport: { type: 'boolean', description: 'Allow users to export chat transcripts as .txt files.' },
        allowQuickReplies: { type: 'boolean', description: 'Allow personal /shortcut quick reply templates.' },
        allowVoiceNoteAutoPlay: { type: 'boolean', description: 'Allow sequential auto-play of consecutive voice notes.' },
        maxQuickReplies: { type: 'integer', description: 'Max saved quick reply snippets per user (5 to 50).' },
        allowAiAssistant: { type: 'boolean', description: 'Enable or disable FortTran AI for users.' },
        activeAiProvider: { type: 'string', enum: ['auto_failover', 'gemini', 'groq', 'openrouter'] },
        adminAiPreferredProvider: { type: 'string', enum: ['auto', 'gemini', 'groq', 'openrouter'], description: 'Default model provider for Admin AI Operator.' },
        aiDailyLimit: { type: 'integer', description: 'Daily AI message limit per user (1 to 5000).' },
        aiResponseStyle: { type: 'string', enum: ['concise', 'balanced', 'detailed'] },
        allowAiWebSearch: { type: 'boolean', description: 'Allow FortTran AI live web search.' },
        allowAiReferenceImages: { type: 'boolean', description: 'Show verified reference photo strips in FortTran AI replies.' },
        allowAiSmartReplies: { type: 'boolean', description: 'Allow AI smart reply chips in chats.' },
        allowAiInChatRead: { type: 'boolean', description: 'Allow AI to read chat context when permitted.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'update_ai_knowledge',
    description: 'Update the custom live AI knowledge instructions in system_config/ai_knowledge.',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['append', 'replace', 'clear'] },
        content: { type: 'string', description: 'Knowledge text to append or replace (max 4000 chars total).' },
      },
      required: ['mode'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_announcements',
    description: 'List all platform announcements with IDs, titles, body previews, severity, and active state.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'publish_announcement',
    description: 'Create and immediately publish a new platform-wide announcement.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        body: { type: 'string' },
        severity: { type: 'string', enum: ['info', 'warning', 'critical'] },
      },
      required: ['title', 'body'],
    },
  },
  {
    type: 'function' as const,
    name: 'toggle_announcement',
    description: 'Activate or deactivate an existing announcement by announcementId or matching titleQuery.',
    parameters: {
      type: 'object',
      properties: {
        announcementId: { type: 'string' },
        titleQuery: { type: 'string' },
        active: { type: 'boolean' },
      },
      required: ['active'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_announcement',
    description: 'Edit the title, body, or severity of an existing announcement.',
    parameters: {
      type: 'object',
      properties: {
        announcementId: { type: 'string' },
        titleQuery: { type: 'string' },
        title: { type: 'string' },
        body: { type: 'string' },
        severity: { type: 'string', enum: ['info', 'warning', 'critical'] },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'delete_announcement',
    description: 'Delete an announcement permanently (prompts inline confirmation card).',
    parameters: {
      type: 'object',
      properties: {
        announcementId: { type: 'string' },
        titleQuery: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'list_users',
    description: 'List or search user accounts by name, handle, email, or status.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        status: { type: 'string', enum: ['all', 'active', 'suspended'] },
        verifiedOnly: { type: 'boolean' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'set_user_status',
    description: 'Restore a suspended user immediately, or suspend an active user (suspending prompts confirmation).',
    parameters: {
      type: 'object',
      properties: {
        userQuery: { type: 'string' },
        status: { type: 'string', enum: ['active', 'suspended'] },
        reason: { type: 'string' },
      },
      required: ['userQuery', 'status'],
    },
  },
  {
    type: 'function' as const,
    name: 'set_user_verified',
    description: 'Grant or remove the verified badge for a user account.',
    parameters: {
      type: 'object',
      properties: {
        userQuery: { type: 'string' },
        isVerified: { type: 'boolean' },
      },
      required: ['userQuery', 'isVerified'],
    },
  },
  {
    type: 'function' as const,
    name: 'reset_user_warnings',
    description: "Reset a user's moderation warning count back to 0.",
    parameters: {
      type: 'object',
      properties: {
        userQuery: { type: 'string' },
      },
      required: ['userQuery'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_user_account',
    description: 'Permanently delete a user profile (prompts inline confirmation card).',
    parameters: {
      type: 'object',
      properties: {
        userQuery: { type: 'string' },
      },
      required: ['userQuery'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_reports',
    description: 'List abuse/moderation reports filtered by status.',
    parameters: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['all', 'open', 'dismissed', 'warned', 'banned'] },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'resolve_report',
    description: 'Resolve a moderation report as dismissed, warned, or banned (banning prompts confirmation).',
    parameters: {
      type: 'object',
      properties: {
        reportId: { type: 'string' },
        resolution: { type: 'string', enum: ['dismissed', 'warned', 'banned'] },
        notes: { type: 'string' },
      },
      required: ['reportId', 'resolution'],
    },
  },
  {
    type: 'function' as const,
    name: 'navigate_admin_tab',
    description: 'Jump the admin portal UI directly to a specific tab.',
    parameters: {
      type: 'object',
      properties: {
        tab: {
          type: 'string',
          enum: ['overview', 'controls', 'knowledge', 'users', 'moderation', 'announcements', 'compliance'],
        },
      },
      required: ['tab'],
    },
  },
];

function formatContextBlock(ctx?: AdminAiContextSnapshot): string {
  if (!ctx) return '';
  const lines: string[] = ['LIVE ADMIN SNAPSHOT:'];
  if (ctx.adminEmail) lines.push(`Signed-in Admin: ${ctx.adminEmail}`);
  if (ctx.stats) {
    lines.push(
      `Stats: ${ctx.stats.totalUsers} users (${ctx.stats.activeUsers} active, ${ctx.stats.suspendedUsers} suspended, ${ctx.stats.verifiedUsers} verified), ${ctx.stats.openReports} open reports (${ctx.stats.totalReports} total), ${ctx.stats.activeAnnouncements} active announcements (${ctx.stats.totalAnnouncements} total).`,
    );
  }
  if (typeof ctx.aiKnowledgeLength === 'number') {
    lines.push(
      `AI Knowledge: ${ctx.aiKnowledgeLength} chars${ctx.aiKnowledgePreview ? ` — "${ctx.aiKnowledgePreview.slice(0, 240)}"` : ' (empty)'}`,
    );
  }
  if (ctx.systemConfig) {
    lines.push(`Current SystemConfig JSON: ${JSON.stringify(ctx.systemConfig)}`);
  }
  return lines.join('\n');
}

function buildInitialInput(body: AdminAiRequestBody): unknown[] {
  const input: unknown[] = [];
  const history = Array.isArray(body.history) ? body.history.slice(-12) : [];
  for (const turn of history) {
    if (!turn || typeof turn.text !== 'string' || !turn.text.trim()) continue;
    const text = turn.text.trim().slice(0, 2000);
    input.push({
      type: turn.role === 'user' ? 'user_input' : 'model_output',
      content: [{ type: 'text', text }],
    });
  }
  input.push({
    type: 'user_input',
    content: [{ type: 'text', text: (body.prompt || '').trim().slice(0, 3000) }],
  });
  return input;
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|timed out|aborted|overloaded/i.test(msg);
}

function extractToolCalls(steps: unknown[]): AdminAiToolCall[] {
  const calls: AdminAiToolCall[] = [];
  for (const raw of steps) {
    if (!raw || typeof raw !== 'object') continue;
    const step = raw as Record<string, unknown>;
    if (step.type === 'function_call' && typeof step.name === 'string') {
      const args =
        step.arguments && typeof step.arguments === 'object' && !Array.isArray(step.arguments)
          ? (step.arguments as Record<string, unknown>)
          : {};
      calls.push({
        id: typeof step.id === 'string' && step.id ? step.id : `call_${calls.length}_${Date.now()}`,
        name: step.name,
        arguments: args,
      });
    }
  }
  return calls;
}

function toOpenAiTools() {
  return ADMIN_TOOLS.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

function stepsToOpenAiMessages(systemInstruction: string, steps: unknown[]): Array<Record<string, unknown>> {
  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemInstruction },
  ];

  let pendingToolCalls: Array<Record<string, unknown>> = [];
  const flushAssistantToolCalls = () => {
    if (pendingToolCalls.length > 0) {
      messages.push({ role: 'assistant', content: null, tool_calls: pendingToolCalls });
      pendingToolCalls = [];
    }
  };

  for (const raw of steps) {
    if (!raw || typeof raw !== 'object') continue;
    const step = raw as Record<string, unknown>;
    const type = String(step.type || '');

    if (type === 'user_input') {
      flushAssistantToolCalls();
      const blocks = Array.isArray(step.content) ? step.content : [];
      const text = blocks
        .map((b) => (b && typeof b === 'object' && 'text' in b ? String((b as { text: unknown }).text) : ''))
        .join('\n');
      if (text.trim()) messages.push({ role: 'user', content: text });
    } else if (type === 'model_output') {
      flushAssistantToolCalls();
      const blocks = Array.isArray(step.content) ? step.content : [];
      const text = blocks
        .map((b) => (b && typeof b === 'object' && 'text' in b ? String((b as { text: unknown }).text) : ''))
        .join('\n');
      if (text.trim()) messages.push({ role: 'assistant', content: text });
    } else if (type === 'function_call') {
      pendingToolCalls.push({
        id: String(step.id || `call_${Date.now()}`),
        type: 'function',
        function: {
          name: String(step.name || ''),
          arguments: JSON.stringify(step.arguments && typeof step.arguments === 'object' ? step.arguments : {}),
        },
      });
    } else if (type === 'function_result') {
      flushAssistantToolCalls();
      messages.push({
        role: 'tool',
        tool_call_id: String(step.call_id || ''),
        content: typeof step.result === 'string' ? step.result : JSON.stringify(step.result ?? {}),
      });
    }
  }
  flushAssistantToolCalls();
  return messages;
}

async function runOpenAiCompatibleToolTurn(params: {
  provider: 'groq' | 'openrouter';
  model: string;
  systemInstruction: string;
  steps: unknown[];
}): Promise<{ text: string; toolCalls: AdminAiToolCall[]; returnedSteps: unknown[] }> {
  const isGroq = params.provider === 'groq';
  const apiKey = isGroq ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error(`${params.provider} key not configured`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ADMIN_AI_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (!isGroq) {
      headers['HTTP-Referer'] = process.env.APP_URL || 'https://forttran.app';
      headers['X-Title'] = 'FortTran Admin Operator';
    }

    const res = await fetch(isGroq ? GROQ_CHAT_URL : OPENROUTER_CHAT_URL, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify({
        model: params.model,
        messages: stepsToOpenAiMessages(params.systemInstruction, params.steps),
        tools: toOpenAiTools(),
        tool_choice: 'auto',
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`${params.provider} (${params.model}) HTTP ${res.status}: ${errText.slice(0, 180)}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{
            id?: string;
            function?: { name?: string; arguments?: string };
          }>;
        };
      }>;
    };

    const msg = json.choices?.[0]?.message;
    const text = typeof msg?.content === 'string' ? msg.content : '';
    const returnedSteps: unknown[] = [];
    const toolCalls: AdminAiToolCall[] = [];

    if (Array.isArray(msg?.tool_calls)) {
      for (const tc of msg.tool_calls) {
        const name = tc.function?.name || '';
        if (!name) continue;
        let parsedArgs: Record<string, unknown> = {};
        try {
          const rawParsed = JSON.parse(tc.function?.arguments || '{}');
          if (rawParsed && typeof rawParsed === 'object' && !Array.isArray(rawParsed)) {
            parsedArgs = rawParsed as Record<string, unknown>;
          }
        } catch {
          parsedArgs = {};
        }
        const id = tc.id || `call_${toolCalls.length}_${Date.now()}`;
        toolCalls.push({ id, name, arguments: parsedArgs });
        returnedSteps.push({
          type: 'function_call',
          id,
          name,
          arguments: parsedArgs,
        });
      }
    }

    if (text.trim()) {
      returnedSteps.push({
        type: 'model_output',
        content: [{ type: 'text', text }],
      });
    }

    return { text, toolCalls, returnedSteps };
  } finally {
    clearTimeout(timer);
  }
}

export async function handleAdminProvidersCheck(
  authHeader?: string,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const tokenInfo = extractUidFromBearerToken(authHeader);
  if (!tokenInfo) {
    return { status: 401, payload: { error: 'Sign in required.' } };
  }
  const adminCheck = await verifyAdminViaFirestoreRest(tokenInfo.idToken);
  if (!adminCheck.ok) {
    return { status: adminCheck.status, payload: { error: adminCheck.error } };
  }
  const status = getAdminProviderAvailability();
  const topOpenRouter = status.openrouter ? await getTopFreeOpenRouterModels() : [];
  return {
    status: 200,
    payload: {
      providers: status,
      topOpenRouterFreeModels: topOpenRouter,
      geminiModels: [...GEMINI_MODELS],
      groqModels: [...GROQ_MODELS],
    },
  };
}

export async function handleAdminAiRequest(
  body: AdminAiRequestBody,
  authHeader?: string,
): Promise<{ status: number; payload: AdminAiResponsePayload }> {
  const tokenInfo = extractUidFromBearerToken(authHeader);
  if (!tokenInfo) {
    return {
      status: 401,
      payload: {
        text: '',
        toolCalls: [],
        steps: [],
        modelUsed: '',
        error: 'Please sign in as a verified administrator to use the Admin AI Assistant.',
      },
    };
  }

  const adminCheck = await verifyAdminViaFirestoreRest(tokenInfo.idToken);
  if (!adminCheck.ok) {
    return {
      status: adminCheck.status,
      payload: {
        text: '',
        toolCalls: [],
        steps: [],
        modelUsed: '',
        error: adminCheck.error,
      },
    };
  }

  const providersStatus = getAdminProviderAvailability();
  if (!providersStatus.gemini && !providersStatus.groq && !providersStatus.openrouter) {
    return {
      status: 500,
      payload: {
        text: '',
        toolCalls: [],
        steps: [],
        modelUsed: '',
        providersStatus,
        error: 'Admin AI is temporarily unavailable because no AI provider key is configured on the server.',
      },
    };
  }

  const hasToolContinuation =
    Array.isArray(body.steps) &&
    body.steps.length > 0 &&
    Array.isArray(body.toolResults) &&
    body.toolResults.length > 0;

  if (!hasToolContinuation && (!body.prompt || !body.prompt.trim())) {
    return {
      status: 400,
      payload: {
        text: '',
        toolCalls: [],
        steps: [],
        modelUsed: '',
        providersStatus,
        error: 'Please type an instruction for the Admin AI.',
      },
    };
  }

  const contextBlock = formatContextBlock(body.context);
  const fullSystemInstruction = contextBlock
    ? `${ADMIN_SYSTEM_INSTRUCTION}\n\n${contextBlock}`
    : ADMIN_SYSTEM_INSTRUCTION;

  let interactionInput: unknown[];
  if (hasToolContinuation) {
    const resultSteps = (body.toolResults || []).slice(0, 20).map((r) => ({
      type: 'function_result' as const,
      call_id: String(r.call_id || ''),
      name: String(r.name || ''),
      result: typeof r.result === 'string' ? r.result.slice(0, 16_000) : JSON.stringify(r.result ?? {}),
    }));
    interactionInput = [...(body.steps || []), ...resultSteps];
  } else {
    interactionInput = buildInitialInput(body);
  }

  const preferred: AdminAiProviderChoice =
    body.preferredProvider === 'gemini' ||
    body.preferredProvider === 'groq' ||
    body.preferredProvider === 'openrouter'
      ? body.preferredProvider
      : 'auto';

  const providerOrder: Array<'openrouter' | 'groq' | 'gemini'> =
    preferred === 'openrouter'
      ? ['openrouter', 'groq', 'gemini']
      : preferred === 'groq'
        ? ['groq', 'openrouter', 'gemini']
        : preferred === 'gemini'
          ? ['gemini', 'groq', 'openrouter']
          : ['gemini', 'groq', 'openrouter'];

  let providerNote = '';
  if (preferred === 'groq' && !providersStatus.groq) {
    providerNote = 'Groq key is not set yet in Settings > Secrets — answered using Gemini.';
  } else if (preferred === 'openrouter' && !providersStatus.openrouter) {
    providerNote = 'OpenRouter key is not set yet in Settings > Secrets — answered using Gemini.';
  }

  let lastError: unknown = null;

  for (const provider of providerOrder) {
    if (provider === 'openrouter' && providersStatus.openrouter) {
      const orModels = await getTopFreeOpenRouterModels();
      for (const model of orModels) {
        try {
          const out = await runOpenAiCompatibleToolTurn({
            provider: 'openrouter',
            model,
            systemInstruction: fullSystemInstruction,
            steps: interactionInput,
          });
          return {
            status: 200,
            payload: {
              text: out.text,
              toolCalls: out.toolCalls,
              steps: [...interactionInput, ...out.returnedSteps],
              modelUsed: model,
              providerUsed: 'openrouter',
              providerNote: providerNote || undefined,
              providersStatus,
            },
          };
        } catch (err) {
          lastError = err;
        }
      }
      continue;
    }

    if (provider === 'groq' && providersStatus.groq) {
      for (const model of GROQ_MODELS) {
        try {
          const out = await runOpenAiCompatibleToolTurn({
            provider: 'groq',
            model,
            systemInstruction: fullSystemInstruction,
            steps: interactionInput,
          });
          return {
            status: 200,
            payload: {
              text: out.text,
              toolCalls: out.toolCalls,
              steps: [...interactionInput, ...out.returnedSteps],
              modelUsed: model,
              providerUsed: 'groq',
              providerNote: providerNote || undefined,
              providersStatus,
            },
          };
        } catch (err) {
          lastError = err;
        }
      }
      continue;
    }

    if (provider === 'gemini' && providersStatus.gemini) {
      const ai = getAiClient();
      if (!ai) continue;
      for (const model of GEMINI_MODELS) {
        try {
          const interaction = await ai.interactions.create({
            model,
            input: interactionInput as Parameters<typeof ai.interactions.create>[0]['input'],
            system_instruction: fullSystemInstruction,
            tools: ADMIN_TOOLS,
            generation_config: {
              thinking_level: model === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
            },
            store: false,
          });

          const returnedSteps = Array.isArray(interaction.steps) ? interaction.steps : [];
          const toolCalls = extractToolCalls(returnedSteps);

          return {
            status: 200,
            payload: {
              text: typeof interaction.output_text === 'string' ? interaction.output_text : '',
              toolCalls,
              steps: [...interactionInput, ...returnedSteps],
              modelUsed: model,
              providerUsed: 'gemini',
              providerNote: providerNote || undefined,
              providersStatus,
            },
          };
        } catch (err) {
          lastError = err;
          if (!isTransientError(err)) {
            break;
          }
        }
      }
    }
  }

  const rawMsg = lastError instanceof Error ? lastError.message : String(lastError ?? 'Request failed.');
  const cleanMsg = /403|PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMsg)
    ? 'Unable to reach your AI provider right now. Please check your key in Settings > Secrets.'
    : /429|RESOURCE_EXHAUSTED|quota/i.test(rawMsg)
      ? 'Admin AI reached a temporary rate limit. Please try again in a moment.'
      : 'Admin AI could not complete that instruction right now. Please try again.';

  return {
    status: 500,
    payload: {
      text: '',
      toolCalls: [],
      steps: [],
      modelUsed: '',
      providersStatus,
      error: cleanMsg,
    },
  };
}
