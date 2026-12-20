import type { User } from 'firebase/auth';
import { isPrimaryAdmin } from '../config/adminWhitelist';
import {
  adminDeleteAnnouncement,
  adminDeleteUserAccountData,
  adminPublishAnnouncement,
  adminResetUserWarnings,
  adminResolveReport,
  adminSetUserStatus,
  adminSetUserVerified,
  adminToggleAnnouncement,
  adminUpdateAiKnowledge,
  adminUpdateAnnouncement,
  adminUpdateSystemConfig,
  fetchAdminAuditLogs,
  fetchAdminReports,
  fetchAdminUsers,
  fetchAiKnowledgeOnce,
  fetchAllAnnouncements,
  fetchSystemConfigOnce,
  type AdminUserRecord,
} from './adminAndReportService';
import type {
  AbuseReport,
  AdminAiPreferredProvider,
  AdminAuditLog,
  AiProviderMode,
  AiResponseStyle,
  GlobalBannerTone,
  SystemAnnouncement,
  SystemConfig,
} from '../types/chat';

export type AdminTabId =
  | 'overview'
  | 'ai_assistant'
  | 'controls'
  | 'knowledge'
  | 'users'
  | 'moderation'
  | 'announcements'
  | 'compliance';

export interface AdminAiSettingChange {
  key: string;
  label: string;
  before: string;
  after: string;
}

export interface AdminAiActionReceipt {
  id: string;
  toolName: string;
  title: string;
  summary: string;
  status: 'success' | 'error' | 'awaiting_confirmation' | 'cancelled';
  changes?: AdminAiSettingChange[];
  undoAvailable?: boolean;
  undone?: boolean;
  undoData?: {
    type:
      | 'restore_settings'
      | 'restore_knowledge'
      | 'toggle_announcement'
      | 'restore_user_status'
      | 'restore_user_verified';
    payload: Record<string, unknown>;
  };
}

export interface AdminAiPendingConfirmation {
  id: string;
  toolName: 'delete_announcement' | 'delete_user_account' | 'set_user_status' | 'resolve_report';
  title: string;
  description: string;
  dangerLabel: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'failed';
  errorMessage?: string;
  args: Record<string, unknown>;
  resolvedTargetId?: string;
  resolvedTargetLabel?: string;
}

export interface AdminAiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  receipts?: AdminAiActionReceipt[];
  confirmations?: AdminAiPendingConfirmation[];
  modelUsed?: string;
  providerUsed?: 'gemini' | 'groq' | 'openrouter';
  providerNote?: string;
  error?: boolean;
}

export interface AdminAiProvidersStatus {
  providers: { gemini: boolean; groq: boolean; openrouter: boolean };
  topOpenRouterFreeModels: string[];
  geminiModels: string[];
  groqModels: string[];
}

interface AdminToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

interface AdminToolResult {
  call_id: string;
  name: string;
  result: string;
}

interface AdminAiApiResponse {
  text: string;
  toolCalls: AdminToolCall[];
  steps: unknown[];
  modelUsed: string;
  providerUsed?: 'gemini' | 'groq' | 'openrouter';
  providerNote?: string;
  providersStatus?: { gemini: boolean; groq: boolean; openrouter: boolean };
  error?: string;
}

export interface AdminAiRuntimeEnv {
  user: User;
  users: AdminUserRecord[];
  reports: AbuseReport[];
  announcements: SystemAnnouncement[];
  auditLogs: AdminAuditLog[];
  systemConfig: SystemConfig;
  aiKnowledge: string;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: AdminTabId) => void;
  onStatus?: (label: string) => void;
}

const SETTING_LABELS: Record<string, string> = {
  maintenanceMode: 'Maintenance Mode',
  maintenanceMessage: 'Maintenance Message',
  readOnlyMode: 'Read-Only Mode',
  allowSignups: 'New Signups',
  allowGuestAccess: 'Guest Access',
  requireVerifiedEmailForChat: 'Require Verified Email',
  enforceAnnouncementConfirm: 'Announcement Confirmation',
  showWelcomeAdModal: 'Welcome Modal',
  playStartupSound: 'Startup Sound',
  platformName: 'Platform Name',
  companyTagline: 'Tagline',
  supportEmail: 'Support Email',
  allowCalls: 'Voice & Video Calls',
  allowScreenShare: 'Screen Sharing',
  callMaxVideoKbps: 'Max Video Bitrate (kbps)',
  callRingTimeoutSec: 'Call Ring Timeout (sec)',
  allowMediaUploads: 'Media Uploads',
  allowVoiceNotes: 'Voice Notes',
  maxVoiceNoteSec: 'Max Voice Note (sec)',
  maxDocumentKb: 'Max Document Size (KB)',
  allowStatusUpdates: 'Status Updates',
  statusExpiryHours: 'Status Expiry (hours)',
  allowGroupCreation: 'Group Creation',
  maxGroupSize: 'Max Group Size',
  allowDisappearingMessages: 'Disappearing Messages',
  defaultDisappearingTimerSec: 'Default Disappearing Timer',
  allowPolls: 'Polls',
  maxPollOptions: 'Max Poll Options',
  allowMessageEditing: 'Message Editing',
  allowMessageDeletion: 'Message Deletion',
  allowForwarding: 'Message Forwarding',
  allowReactions: 'Emoji Reactions',
  allowAbuseReporting: 'Abuse Reporting',
  maxPinnedChats: 'Max Pinned Chats',
  allowAiAssistant: 'FortTran AI Assistant',
  activeAiProvider: 'Active AI Provider',
  adminAiPreferredProvider: 'Admin AI Model Provider',
  aiDailyLimit: 'AI Daily Limit',
  aiResponseStyle: 'AI Response Style',
  allowAiWebSearch: 'AI Live Web Search',
  allowAiReferenceImages: 'AI Reference Images',
  allowAiSmartReplies: 'AI Smart Replies',
  allowAiInChatRead: 'AI In-Chat Context Read',
  allowLinkPreviews: 'Link Highlights & Previews',
  showTypingIndicators: 'Typing Indicators',
  showReadReceiptsGlobal: 'Global Read Receipts',
  allowUserProfileEditing: 'User Profile Editing',
  maxMessageLength: 'Max Message Length',
  slowModeSec: 'Slow Mode Cooldown (sec)',
  autoArchiveInactiveDays: 'Auto-Archive Inactive (days)',
  globalBannerText: 'Global Notice Banner',
  globalBannerTone: 'Global Banner Tone',
  allowChatExport: 'Chat Transcript Export',
  allowQuickReplies: 'Quick Replies (/shortcuts)',
  allowVoiceNoteAutoPlay: 'Voice Note Auto-Play',
  maxQuickReplies: 'Max Quick Replies per User',
};

const BOOLEAN_CONFIG_KEYS = new Set<string>([
  'maintenanceMode',
  'readOnlyMode',
  'allowSignups',
  'allowGuestAccess',
  'requireVerifiedEmailForChat',
  'enforceAnnouncementConfirm',
  'showWelcomeAdModal',
  'playStartupSound',
  'allowCalls',
  'allowScreenShare',
  'allowMediaUploads',
  'allowVoiceNotes',
  'allowStatusUpdates',
  'allowGroupCreation',
  'allowDisappearingMessages',
  'allowPolls',
  'allowMessageEditing',
  'allowMessageDeletion',
  'allowForwarding',
  'allowReactions',
  'allowAbuseReporting',
  'allowAiAssistant',
  'allowAiWebSearch',
  'allowAiReferenceImages',
  'allowAiSmartReplies',
  'allowAiInChatRead',
  'allowLinkPreviews',
  'showTypingIndicators',
  'showReadReceiptsGlobal',
  'allowUserProfileEditing',
  'allowChatExport',
  'allowQuickReplies',
  'allowVoiceNoteAutoPlay',
]);

const NUMBER_CONFIG_BOUNDS: Record<string, [number, number]> = {
  aiDailyLimit: [1, 5000],
  callMaxVideoKbps: [250, 2500],
  callRingTimeoutSec: [15, 120],
  statusExpiryHours: [6, 72],
  maxGroupSize: [5, 250],
  maxVoiceNoteSec: [15, 180],
  maxDocumentKb: [50, 250],
  maxPinnedChats: [1, 15],
  maxPollOptions: [2, 10],
  maxMessageLength: [500, 4000],
  slowModeSec: [0, 60],
  autoArchiveInactiveDays: [0, 365],
  maxQuickReplies: [5, 50],
};

const STRING_CONFIG_BOUNDS: Record<string, number> = {
  maintenanceMessage: 400,
  platformName: 40,
  companyTagline: 100,
  supportEmail: 160,
  globalBannerText: 180,
};

function stripMeta(cfg: SystemConfig): Omit<SystemConfig, 'updatedBy' | 'updatedAt'> {
  const { updatedBy: _u, updatedAt: _t, ...rest } = cfg;
  void _u;
  void _t;
  return { ...rest };
}

function formatVal(v: unknown): string {
  if (typeof v === 'boolean') return v ? 'On' : 'Off';
  if (v === 0) return '0';
  return String(v ?? '');
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function matchUser(users: AdminUserRecord[], rawQuery: string): {
  exact?: AdminUserRecord;
  candidates: AdminUserRecord[];
} {
  const q = rawQuery.trim().toLowerCase().replace(/^@/, '');
  if (!q) return { candidates: [] };

  const byUid = users.find((u) => u.publicProfile.uid.toLowerCase() === q);
  if (byUid) return { exact: byUid, candidates: [byUid] };

  const byEmail = users.find((u) => (u.privateUser?.email || '').toLowerCase() === q);
  if (byEmail) return { exact: byEmail, candidates: [byEmail] };

  const byHandle = users.find((u) => (u.publicProfile.handle || '').toLowerCase() === q);
  if (byHandle) return { exact: byHandle, candidates: [byHandle] };

  const byExactName = users.find((u) => (u.publicProfile.displayName || '').toLowerCase() === q);
  if (byExactName) return { exact: byExactName, candidates: [byExactName] };

  const partials = users.filter((u) => {
    const name = (u.publicProfile.displayName || '').toLowerCase();
    const handle = (u.publicProfile.handle || '').toLowerCase();
    const email = (u.privateUser?.email || '').toLowerCase();
    return name.includes(q) || handle.includes(q) || email.includes(q);
  });

  if (partials.length === 1) return { exact: partials[0], candidates: partials };
  return { candidates: partials.slice(0, 6) };
}

function matchAnnouncement(
  announcements: SystemAnnouncement[],
  announcementId?: string,
  titleQuery?: string,
): { exact?: SystemAnnouncement; candidates: SystemAnnouncement[] } {
  const id = (announcementId || '').trim();
  if (id) {
    const hit = announcements.find((a) => a.id === id);
    if (hit) return { exact: hit, candidates: [hit] };
  }
  const q = (titleQuery || '').trim().toLowerCase();
  if (!q) return { candidates: [] };
  const exactTitle = announcements.find((a) => a.title.toLowerCase() === q);
  if (exactTitle) return { exact: exactTitle, candidates: [exactTitle] };
  const matches = announcements.filter((a) => a.title.toLowerCase().includes(q));
  if (matches.length === 1) return { exact: matches[0], candidates: matches };
  return { candidates: matches.slice(0, 6) };
}

const TOOL_STATUS_LABELS: Record<string, string> = {
  get_admin_summary: 'Checking admin overview…',
  get_current_settings: 'Reading current settings…',
  update_system_settings: 'Updating platform settings…',
  update_ai_knowledge: 'Updating AI knowledge…',
  list_announcements: 'Checking announcements…',
  publish_announcement: 'Publishing announcement…',
  toggle_announcement: 'Updating announcement status…',
  update_announcement: 'Editing announcement…',
  delete_announcement: 'Preparing announcement deletion…',
  list_users: 'Searching user directory…',
  set_user_status: 'Updating user account status…',
  set_user_verified: 'Updating verified badge…',
  reset_user_warnings: 'Resetting user warnings…',
  delete_user_account: 'Preparing account deletion…',
  list_reports: 'Checking moderation queue…',
  resolve_report: 'Processing moderation report…',
  navigate_admin_tab: 'Opening admin section…',
};

function sanitizeConfigPatch(
  rawArgs: Record<string, unknown>,
  current: Omit<SystemConfig, 'updatedBy' | 'updatedAt'>,
): {
  next: Omit<SystemConfig, 'updatedBy' | 'updatedAt'>;
  changes: AdminAiSettingChange[];
  previousSubset: Record<string, unknown>;
} {
  const next: Record<string, unknown> = { ...current };
  const changes: AdminAiSettingChange[] = [];
  const previousSubset: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(rawArgs)) {
    if (BOOLEAN_CONFIG_KEYS.has(key) && typeof val === 'boolean') {
      const before = Boolean(next[key]);
      if (before !== val) {
        previousSubset[key] = before;
        next[key] = val;
        changes.push({
          key,
          label: SETTING_LABELS[key] || key,
          before: formatVal(before),
          after: formatVal(val),
        });
      }
      continue;
    }

    if (key in NUMBER_CONFIG_BOUNDS && typeof val === 'number' && Number.isFinite(val)) {
      const [min, max] = NUMBER_CONFIG_BOUNDS[key];
      const clamped = Math.max(min, Math.min(max, Math.round(val)));
      const before = Number(next[key]);
      if (before !== clamped) {
        previousSubset[key] = before;
        next[key] = clamped;
        changes.push({
          key,
          label: SETTING_LABELS[key] || key,
          before: formatVal(before),
          after: formatVal(clamped),
        });
      }
      continue;
    }

    if (key in STRING_CONFIG_BOUNDS && typeof val === 'string') {
      const maxLen = STRING_CONFIG_BOUNDS[key];
      const cleaned = val.trim().slice(0, maxLen);
      const before = String(next[key] ?? '');
      const allowEmpty = key === 'supportEmail' || key === 'globalBannerText';
      if (before !== cleaned && (cleaned.length > 0 || allowEmpty)) {
        previousSubset[key] = before;
        next[key] = cleaned;
        changes.push({
          key,
          label: SETTING_LABELS[key] || key,
          before: before || '(empty)',
          after: cleaned || '(empty)',
        });
      }
      continue;
    }

    if (key === 'adminAiPreferredProvider' && typeof val === 'string') {
      const allowed: AdminAiPreferredProvider[] = ['auto', 'gemini', 'groq', 'openrouter'];
      if (allowed.includes(val as AdminAiPreferredProvider)) {
        const before = String(next[key] ?? 'auto');
        if (before !== val) {
          previousSubset[key] = before;
          next[key] = val;
          changes.push({
            key,
            label: SETTING_LABELS[key] || key,
            before,
            after: val,
          });
        }
      }
      continue;
    }

    if (key === 'globalBannerTone' && typeof val === 'string') {
      const allowed: GlobalBannerTone[] = ['info', 'warning', 'success'];
      if (allowed.includes(val as GlobalBannerTone)) {
        const before = String(next[key] ?? 'info');
        if (before !== val) {
          previousSubset[key] = before;
          next[key] = val;
          changes.push({
            key,
            label: SETTING_LABELS[key] || key,
            before,
            after: val,
          });
        }
      }
      continue;
    }

    if (key === 'defaultDisappearingTimerSec' && typeof val === 'number') {
      const allowed = [0, 86400, 604800, 7776000];
      if (allowed.includes(val)) {
        const before = Number(next[key]);
        if (before !== val) {
          previousSubset[key] = before;
          next[key] = val;
          const labelTimer = (sec: number) =>
            sec === 86400 ? '24h' : sec === 604800 ? '7d' : sec === 7776000 ? '90d' : 'Off';
          changes.push({
            key,
            label: SETTING_LABELS[key] || key,
            before: labelTimer(before),
            after: labelTimer(val),
          });
        }
      }
      continue;
    }

    if (key === 'activeAiProvider' && typeof val === 'string') {
      const allowed: AiProviderMode[] = ['auto_failover', 'gemini', 'groq', 'openrouter'];
      if (allowed.includes(val as AiProviderMode)) {
        const before = String(next[key]);
        if (before !== val) {
          previousSubset[key] = before;
          next[key] = val;
          changes.push({
            key,
            label: SETTING_LABELS[key] || key,
            before,
            after: val,
          });
        }
      }
      continue;
    }

    if (key === 'aiResponseStyle' && typeof val === 'string') {
      const allowed: AiResponseStyle[] = ['concise', 'balanced', 'detailed'];
      if (allowed.includes(val as AiResponseStyle)) {
        const before = String(next[key]);
        if (before !== val) {
          previousSubset[key] = before;
          next[key] = val;
          changes.push({
            key,
            label: SETTING_LABELS[key] || key,
            before,
            after: val,
          });
        }
      }
    }
  }

  return {
    next: next as Omit<SystemConfig, 'updatedBy' | 'updatedAt'>,
    changes,
    previousSubset,
  };
}

async function executeSingleTool(
  call: AdminToolCall,
  env: AdminAiRuntimeEnv,
  receipts: AdminAiActionReceipt[],
  confirmations: AdminAiPendingConfirmation[],
): Promise<Record<string, unknown>> {
  const adminUid = env.user.uid;
  const adminEmail = env.user.email || 'admin';
  const args = call.arguments || {};

  env.onStatus?.(TOOL_STATUS_LABELS[call.name] || 'Running admin action…');

  try {
    switch (call.name) {
      case 'get_admin_summary': {
        const [freshUsers, freshReports, freshAnns, freshLogs, freshCfg] = await Promise.all([
          fetchAdminUsers(100),
          fetchAdminReports(80),
          fetchAllAnnouncements(30),
          fetchAdminAuditLogs(10),
          fetchSystemConfigOnce(),
        ]);
        const suspended = freshUsers.filter((u) => u.publicProfile.accountStatus === 'suspended').length;
        const verified = freshUsers.filter((u) => u.publicProfile.isVerified).length;
        const openReports = freshReports.filter((r) => r.status === 'open').length;
        const activeAnns = freshAnns.filter((a) => a.active).length;

        return {
          ok: true,
          users: {
            total: freshUsers.length,
            active: freshUsers.length - suspended,
            suspended,
            verified,
          },
          reports: {
            total: freshReports.length,
            open: openReports,
          },
          announcements: {
            total: freshAnns.length,
            active: activeAnns,
          },
          keySettings: {
            platformName: freshCfg.platformName,
            maintenanceMode: freshCfg.maintenanceMode,
            readOnlyMode: freshCfg.readOnlyMode,
            allowSignups: freshCfg.allowSignups,
            allowCalls: freshCfg.allowCalls,
            allowAiAssistant: freshCfg.allowAiAssistant,
            activeAiProvider: freshCfg.activeAiProvider,
            aiDailyLimit: freshCfg.aiDailyLimit,
          },
          recentAuditLogs: freshLogs.slice(0, 6).map((l) => ({
            action: l.action,
            details: l.details,
            adminEmail: l.adminEmail,
          })),
        };
      }

      case 'get_current_settings': {
        const [cfg, knowledge] = await Promise.all([
          fetchSystemConfigOnce(),
          fetchAiKnowledgeOnce(),
        ]);
        return {
          ok: true,
          systemConfig: stripMeta(cfg),
          aiKnowledgeLength: knowledge.content.length,
          aiKnowledge: knowledge.content.slice(0, 1500),
        };
      }

      case 'update_system_settings': {
        const liveCfg = await fetchSystemConfigOnce();
        const current = stripMeta(liveCfg);
        const { next, changes, previousSubset } = sanitizeConfigPatch(args, current);

        if (changes.length === 0) {
          return {
            ok: true,
            changed: false,
            message: 'Those settings are already set to the requested values.',
          };
        }

        await adminUpdateSystemConfig({
          adminUid,
          adminEmail,
          config: next,
        });
        await env.onRefresh();

        receipts.push({
          id: makeId('rcpt'),
          toolName: call.name,
          title: `Updated ${changes.length} setting${changes.length === 1 ? '' : 's'}`,
          summary: changes.map((c) => `${c.label}: ${c.before} → ${c.after}`).join(' · '),
          status: 'success',
          changes,
          undoAvailable: true,
          undoData: {
            type: 'restore_settings',
            payload: previousSubset,
          },
        });

        return {
          ok: true,
          changed: true,
          appliedChanges: changes,
        };
      }

      case 'update_ai_knowledge': {
        const mode = String(args.mode || 'replace') as 'append' | 'replace' | 'clear';
        const incoming = typeof args.content === 'string' ? args.content.trim() : '';
        const currentDoc = await fetchAiKnowledgeOnce();
        const previousContent = currentDoc.content || '';

        let nextContent = previousContent;
        if (mode === 'clear') {
          nextContent = '';
        } else if (mode === 'append') {
          if (!incoming) {
            return { ok: false, error: 'Please provide knowledge text to append.' };
          }
          nextContent = previousContent ? `${previousContent.trim()}\n\n${incoming}` : incoming;
        } else {
          if (!incoming) {
            return { ok: false, error: 'Please provide knowledge text to save, or use clear mode.' };
          }
          nextContent = incoming;
        }
        nextContent = nextContent.slice(0, 4000);

        await adminUpdateAiKnowledge({
          adminUid,
          adminEmail,
          content: nextContent,
        });
        await env.onRefresh();

        receipts.push({
          id: makeId('rcpt'),
          toolName: call.name,
          title: mode === 'clear' ? 'Cleared AI Knowledge' : mode === 'append' ? 'Added to AI Knowledge' : 'Updated AI Knowledge',
          summary:
            mode === 'clear'
              ? `Removed ${previousContent.length} characters`
              : `Saved ${nextContent.length} characters of live instructions`,
          status: 'success',
          undoAvailable: true,
          undoData: {
            type: 'restore_knowledge',
            payload: { content: previousContent },
          },
        });

        return {
          ok: true,
          mode,
          previousLength: previousContent.length,
          newLength: nextContent.length,
        };
      }

      case 'list_announcements': {
        const list = await fetchAllAnnouncements(30);
        return {
          ok: true,
          count: list.length,
          announcements: list.map((a) => ({
            id: a.id,
            title: a.title,
            bodyPreview: a.body.slice(0, 140),
            severity: a.severity,
            active: a.active,
          })),
        };
      }

      case 'publish_announcement': {
        const title = typeof args.title === 'string' ? args.title.trim() : '';
        const body = typeof args.body === 'string' ? args.body.trim() : '';
        const severityRaw = String(args.severity || 'info');
        const severity: 'info' | 'warning' | 'critical' =
          severityRaw === 'warning' || severityRaw === 'critical' ? severityRaw : 'info';

        if (!title || !body) {
          return { ok: false, error: 'Announcement title and body are both required.' };
        }

        await adminPublishAnnouncement({ adminUid, adminEmail, title, body, severity });
        const fresh = await fetchAllAnnouncements(10);
        const created = fresh.find((a) => a.title === title.slice(0, 100)) || fresh[0];
        await env.onRefresh();

        receipts.push({
          id: makeId('rcpt'),
          toolName: call.name,
          title: 'Published announcement',
          summary: `[${severity.toUpperCase()}] ${title}`,
          status: 'success',
          undoAvailable: Boolean(created?.id),
          undoData: created?.id
            ? {
                type: 'toggle_announcement',
                payload: { announcementId: created.id, active: false },
              }
            : undefined,
        });

        return {
          ok: true,
          announcementId: created?.id || '',
          title,
          severity,
          active: true,
        };
      }

      case 'toggle_announcement': {
        const active = Boolean(args.active);
        const list = await fetchAllAnnouncements(30);
        const match = matchAnnouncement(
          list,
          typeof args.announcementId === 'string' ? args.announcementId : undefined,
          typeof args.titleQuery === 'string' ? args.titleQuery : undefined,
        );
        if (!match.exact) {
          return {
            ok: false,
            error:
              match.candidates.length > 1
                ? 'Multiple announcements matched. Please specify which one.'
                : 'No matching announcement found.',
            candidates: match.candidates.map((a) => ({ id: a.id, title: a.title, active: a.active })),
          };
        }

        await adminToggleAnnouncement({
          adminUid,
          adminEmail,
          announcementId: match.exact.id,
          active,
        });
        await env.onRefresh();

        receipts.push({
          id: makeId('rcpt'),
          toolName: call.name,
          title: active ? 'Activated announcement' : 'Deactivated announcement',
          summary: match.exact.title,
          status: 'success',
          undoAvailable: true,
          undoData: {
            type: 'toggle_announcement',
            payload: { announcementId: match.exact.id, active: match.exact.active },
          },
        });

        return { ok: true, id: match.exact.id, title: match.exact.title, active };
      }

      case 'update_announcement': {
        const list = await fetchAllAnnouncements(30);
        const match = matchAnnouncement(
          list,
          typeof args.announcementId === 'string' ? args.announcementId : undefined,
          typeof args.titleQuery === 'string' ? args.titleQuery : undefined,
        );
        if (!match.exact) {
          return {
            ok: false,
            error:
              match.candidates.length > 1
                ? 'Multiple announcements matched. Please specify which one.'
                : 'No matching announcement found.',
            candidates: match.candidates.map((a) => ({ id: a.id, title: a.title })),
          };
        }

        const nextTitle =
          typeof args.title === 'string' && args.title.trim() ? args.title.trim() : match.exact.title;
        const nextBody =
          typeof args.body === 'string' && args.body.trim() ? args.body.trim() : match.exact.body;
        const sevRaw = typeof args.severity === 'string' ? args.severity : match.exact.severity;
        const nextSeverity: 'info' | 'warning' | 'critical' =
          sevRaw === 'warning' || sevRaw === 'critical' ? sevRaw : 'info';

        await adminUpdateAnnouncement({
          adminUid,
          adminEmail,
          announcementId: match.exact.id,
          title: nextTitle,
          body: nextBody,
          severity: nextSeverity,
        });
        await env.onRefresh();

        receipts.push({
          id: makeId('rcpt'),
          toolName: call.name,
          title: 'Updated announcement',
          summary: `[${nextSeverity.toUpperCase()}] ${nextTitle}`,
          status: 'success',
        });

        return { ok: true, id: match.exact.id, title: nextTitle, severity: nextSeverity };
      }

      case 'delete_announcement': {
        const list = await fetchAllAnnouncements(30);
        const match = matchAnnouncement(
          list,
          typeof args.announcementId === 'string' ? args.announcementId : undefined,
          typeof args.titleQuery === 'string' ? args.titleQuery : undefined,
        );
        if (!match.exact) {
          return {
            ok: false,
            error:
              match.candidates.length > 1
                ? 'Multiple announcements matched. Please clarify which one.'
                : 'No matching announcement found.',
            candidates: match.candidates.map((a) => ({ id: a.id, title: a.title })),
          };
        }

        confirmations.push({
          id: makeId('conf'),
          toolName: 'delete_announcement',
          title: `Delete "${match.exact.title}"?`,
          description: 'This permanently removes the announcement for all users.',
          dangerLabel: 'Delete Announcement',
          status: 'pending',
          args: { announcementId: match.exact.id, title: match.exact.title },
          resolvedTargetId: match.exact.id,
          resolvedTargetLabel: match.exact.title,
        });

        return {
          ok: true,
          status: 'awaiting_confirmation',
          message: `Confirmation card shown to delete announcement "${match.exact.title}".`,
        };
      }

      case 'list_users': {
        const freshUsers = await fetchAdminUsers(100);
        const q = typeof args.query === 'string' ? args.query.trim().toLowerCase().replace(/^@/, '') : '';
        const statusFilter = typeof args.status === 'string' ? args.status : 'all';
        const verifiedOnly = Boolean(args.verifiedOnly);

        const filtered = freshUsers.filter((u) => {
          const st = u.publicProfile.accountStatus === 'suspended' ? 'suspended' : 'active';
          if (statusFilter !== 'all' && st !== statusFilter) return false;
          if (verifiedOnly && !u.publicProfile.isVerified) return false;
          if (!q) return true;
          return (
            u.publicProfile.displayName.toLowerCase().includes(q) ||
            (u.publicProfile.handle || '').toLowerCase().includes(q) ||
            (u.privateUser?.email || '').toLowerCase().includes(q) ||
            u.publicProfile.uid.toLowerCase().includes(q)
          );
        });

        return {
          ok: true,
          totalMatched: filtered.length,
          users: filtered.slice(0, 25).map((u) => ({
            uid: u.publicProfile.uid,
            displayName: u.publicProfile.displayName,
            handle: u.publicProfile.handle,
            email: u.privateUser?.email || '',
            status: u.publicProfile.accountStatus || 'active',
            isVerified: Boolean(u.publicProfile.isVerified),
            warningCount: u.publicProfile.warningCount || 0,
          })),
        };
      }

      case 'set_user_status': {
        const freshUsers = await fetchAdminUsers(100);
        const userQuery = typeof args.userQuery === 'string' ? args.userQuery : '';
        const nextStatus = args.status === 'suspended' ? 'suspended' : 'active';
        const reason =
          typeof args.reason === 'string' && args.reason.trim()
            ? args.reason.trim()
            : `Updated via Admin AI to ${nextStatus}`;

        const match = matchUser(freshUsers, userQuery);
        if (!match.exact) {
          return {
            ok: false,
            error:
              match.candidates.length > 1
                ? 'Multiple users matched. Please specify exact handle or email.'
                : `No user found matching "${userQuery}".`,
            candidates: match.candidates.map((u) => ({
              uid: u.publicProfile.uid,
              displayName: u.publicProfile.displayName,
              handle: u.publicProfile.handle,
              email: u.privateUser?.email || '',
            })),
          };
        }

        const target = match.exact;
        const callerIsPrimary = isPrimaryAdmin(adminEmail, env.user.phoneNumber);
        const targetIsPrimary = isPrimaryAdmin(
          target.privateUser?.email,
          target.privateUser?.phoneNumber,
        );
        if (nextStatus === 'suspended' && target.publicProfile.uid === adminUid) {
          return { ok: false, error: 'You cannot suspend your own active administrator account.' };
        }
        if (nextStatus === 'suspended' && !callerIsPrimary && targetIsPrimary) {
          return {
            ok: false,
            error: 'Primary administrator accounts are protected and cannot be suspended by a secondary admin.',
          };
        }

        if (nextStatus === 'suspended') {
          confirmations.push({
            id: makeId('conf'),
            toolName: 'set_user_status',
            title: `Suspend ${target.publicProfile.displayName}?`,
            description: `Handle: @${target.publicProfile.handle}${target.privateUser?.email ? ` (${target.privateUser.email})` : ''}. Reason: ${reason}`,
            dangerLabel: 'Suspend Account',
            status: 'pending',
            args: {
              targetUid: target.publicProfile.uid,
              displayName: target.publicProfile.displayName,
              targetEmail: target.privateUser?.email || '',
              targetPhone: target.privateUser?.phoneNumber || '',
              status: 'suspended',
              reason,
            },
            resolvedTargetId: target.publicProfile.uid,
            resolvedTargetLabel: target.publicProfile.displayName,
          });
          return {
            ok: true,
            status: 'awaiting_confirmation',
            message: `Confirmation card shown to suspend ${target.publicProfile.displayName}.`,
          };
        }

        const prevStatus = target.publicProfile.accountStatus === 'suspended' ? 'suspended' : 'active';
        await adminSetUserStatus({
          adminUid,
          adminEmail,
          adminPhone: env.user.phoneNumber,
          targetUid: target.publicProfile.uid,
          targetEmail: target.privateUser?.email,
          targetPhone: target.privateUser?.phoneNumber,
          status: 'active',
          reason,
        });
        await env.onRefresh();

        receipts.push({
          id: makeId('rcpt'),
          toolName: call.name,
          title: 'Restored user account',
          summary: `${target.publicProfile.displayName} (@${target.publicProfile.handle}) is now active`,
          status: 'success',
          undoAvailable: prevStatus !== 'active',
          undoData:
            prevStatus !== 'active'
              ? {
                  type: 'restore_user_status',
                  payload: { targetUid: target.publicProfile.uid, status: prevStatus },
                }
              : undefined,
        });

        return {
          ok: true,
          uid: target.publicProfile.uid,
          displayName: target.publicProfile.displayName,
          status: 'active',
        };
      }

      case 'set_user_verified': {
        const freshUsers = await fetchAdminUsers(100);
        const userQuery = typeof args.userQuery === 'string' ? args.userQuery : '';
        const isVerified = Boolean(args.isVerified);
        const match = matchUser(freshUsers, userQuery);
        if (!match.exact) {
          return {
            ok: false,
            error:
              match.candidates.length > 1
                ? 'Multiple users matched. Please specify exact handle or email.'
                : `No user found matching "${userQuery}".`,
            candidates: match.candidates.map((u) => ({
              uid: u.publicProfile.uid,
              displayName: u.publicProfile.displayName,
              handle: u.publicProfile.handle,
            })),
          };
        }

        const target = match.exact;
        const prevVerified = Boolean(target.publicProfile.isVerified);
        await adminSetUserVerified({
          adminUid,
          adminEmail,
          targetUid: target.publicProfile.uid,
          isVerified,
        });
        await env.onRefresh();

        receipts.push({
          id: makeId('rcpt'),
          toolName: call.name,
          title: isVerified ? 'Granted verified badge' : 'Removed verified badge',
          summary: `${target.publicProfile.displayName} (@${target.publicProfile.handle})`,
          status: 'success',
          undoAvailable: prevVerified !== isVerified,
          undoData: {
            type: 'restore_user_verified',
            payload: { targetUid: target.publicProfile.uid, isVerified: prevVerified },
          },
        });

        return {
          ok: true,
          uid: target.publicProfile.uid,
          displayName: target.publicProfile.displayName,
          isVerified,
        };
      }

      case 'reset_user_warnings': {
        const freshUsers = await fetchAdminUsers(100);
        const userQuery = typeof args.userQuery === 'string' ? args.userQuery : '';
        const match = matchUser(freshUsers, userQuery);
        if (!match.exact) {
          return {
            ok: false,
            error:
              match.candidates.length > 1
                ? 'Multiple users matched. Please specify exact handle or email.'
                : `No user found matching "${userQuery}".`,
          };
        }

        const target = match.exact;
        await adminResetUserWarnings({
          adminUid,
          adminEmail,
          targetUid: target.publicProfile.uid,
        });
        await env.onRefresh();

        receipts.push({
          id: makeId('rcpt'),
          toolName: call.name,
          title: 'Reset warning count',
          summary: `${target.publicProfile.displayName} warnings set to 0`,
          status: 'success',
        });

        return { ok: true, uid: target.publicProfile.uid, warningCount: 0 };
      }

      case 'delete_user_account': {
        const freshUsers = await fetchAdminUsers(100);
        const userQuery = typeof args.userQuery === 'string' ? args.userQuery : '';
        const match = matchUser(freshUsers, userQuery);
        if (!match.exact) {
          return {
            ok: false,
            error:
              match.candidates.length > 1
                ? 'Multiple users matched. Please specify exact handle or email.'
                : `No user found matching "${userQuery}".`,
            candidates: match.candidates.map((u) => ({
              uid: u.publicProfile.uid,
              displayName: u.publicProfile.displayName,
              handle: u.publicProfile.handle,
            })),
          };
        }

        const target = match.exact;
        if (target.publicProfile.uid === adminUid) {
          return { ok: false, error: 'You cannot delete your own active administrator account.' };
        }
        const callerIsPrimary = isPrimaryAdmin(adminEmail, env.user.phoneNumber);
        const targetIsPrimary = isPrimaryAdmin(
          target.privateUser?.email,
          target.privateUser?.phoneNumber,
        );
        if (!callerIsPrimary && targetIsPrimary) {
          return {
            ok: false,
            error: 'Primary administrator accounts are protected and cannot be deleted by a secondary admin.',
          };
        }

        confirmations.push({
          id: makeId('conf'),
          toolName: 'delete_user_account',
          title: `Delete ${target.publicProfile.displayName}'s profile?`,
          description: `Permanently removes @${target.publicProfile.handle} directory and private account records. This cannot be undone.`,
          dangerLabel: 'Delete Account Data',
          status: 'pending',
          args: {
            targetUid: target.publicProfile.uid,
            displayName: target.publicProfile.displayName,
            targetEmail: target.privateUser?.email || '',
            targetPhone: target.privateUser?.phoneNumber || '',
          },
          resolvedTargetId: target.publicProfile.uid,
          resolvedTargetLabel: target.publicProfile.displayName,
        });

        return {
          ok: true,
          status: 'awaiting_confirmation',
          message: `Confirmation card shown to delete ${target.publicProfile.displayName}'s account data.`,
        };
      }

      case 'list_reports': {
        const statusFilter = typeof args.status === 'string' ? args.status : 'open';
        const list = await fetchAdminReports(80);
        const filtered =
          statusFilter === 'all' ? list : list.filter((r) => r.status === statusFilter);
        return {
          ok: true,
          count: filtered.length,
          reports: filtered.slice(0, 20).map((r) => ({
            id: r.id,
            status: r.status,
            reason: r.reason,
            reportedUid: r.reportedUid,
            reportedName: r.reportedName,
            reporterName: r.reporterName,
            details: r.details.slice(0, 180),
          })),
        };
      }

      case 'resolve_report': {
        const reportId = typeof args.reportId === 'string' ? args.reportId.trim() : '';
        const resolution = String(args.resolution || '') as 'dismissed' | 'warned' | 'banned';
        const notes = typeof args.notes === 'string' ? args.notes.trim() : `Resolved via Admin AI`;
        if (!reportId || !['dismissed', 'warned', 'banned'].includes(resolution)) {
          return { ok: false, error: 'Valid reportId and resolution (dismissed, warned, banned) required.' };
        }

        const list = await fetchAdminReports(80);
        const targetReport = list.find((r) => r.id === reportId);
        if (!targetReport) {
          return { ok: false, error: `Report ${reportId} not found.` };
        }

        if (resolution === 'banned') {
          confirmations.push({
            id: makeId('conf'),
            toolName: 'resolve_report',
            title: `Ban ${targetReport.reportedName}?`,
            description: `Resolves report ${reportId} (${targetReport.reason}) and suspends the user account.`,
            dangerLabel: 'Ban & Suspend User',
            status: 'pending',
            args: {
              reportId,
              targetUid: targetReport.reportedUid,
              reportedName: targetReport.reportedName,
              resolution: 'banned',
              notes,
            },
            resolvedTargetId: reportId,
            resolvedTargetLabel: targetReport.reportedName,
          });
          return {
            ok: true,
            status: 'awaiting_confirmation',
            message: `Confirmation card shown to ban ${targetReport.reportedName} for report ${reportId}.`,
          };
        }

        await adminResolveReport({
          adminUid,
          adminEmail,
          reportId,
          targetUid: targetReport.reportedUid,
          resolution,
          notes,
        });
        await env.onRefresh();

        receipts.push({
          id: makeId('rcpt'),
          toolName: call.name,
          title: `Report marked ${resolution}`,
          summary: `${targetReport.reportedName} · ${targetReport.reason}`,
          status: 'success',
        });

        return { ok: true, reportId, resolution, reportedName: targetReport.reportedName };
      }

      case 'navigate_admin_tab': {
        const tab = String(args.tab || '') as AdminTabId;
        const allowedTabs: AdminTabId[] = [
          'overview',
          'controls',
          'knowledge',
          'users',
          'moderation',
          'announcements',
          'compliance',
        ];
        if (!allowedTabs.includes(tab)) {
          return { ok: false, error: 'Unknown admin tab.' };
        }
        env.onNavigateTab(tab);
        receipts.push({
          id: makeId('rcpt'),
          toolName: call.name,
          title: `Opened ${tab} tab`,
          summary: `Switched view to ${tab}`,
          status: 'success',
        });
        return { ok: true, navigatedTo: tab };
      }

      default:
        return { ok: false, error: `Unknown tool: ${call.name}` };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Action failed.';
    receipts.push({
      id: makeId('rcpt'),
      toolName: call.name,
      title: `Action failed (${call.name})`,
      summary: msg,
      status: 'error',
    });
    return { ok: false, error: msg };
  }
}

export async function fetchAdminProviderStatus(
  user: User,
): Promise<AdminAiProvidersStatus | null> {
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/admin-ai/providers', {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return null;
    return (await res.json()) as AdminAiProvidersStatus;
  } catch {
    return null;
  }
}

export async function runAdminAiTurn(params: {
  prompt: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  preferredProvider?: AdminAiPreferredProvider;
  env: AdminAiRuntimeEnv;
}): Promise<{
  text: string;
  receipts: AdminAiActionReceipt[];
  confirmations: AdminAiPendingConfirmation[];
  modelUsed: string;
  providerUsed?: 'gemini' | 'groq' | 'openrouter';
  providerNote?: string;
  error?: string;
}> {
  const idToken = await params.env.user.getIdToken();
  const suspendedCount = params.env.users.filter((u) => u.publicProfile.accountStatus === 'suspended').length;
  const verifiedCount = params.env.users.filter((u) => u.publicProfile.isVerified).length;
  const openReportCount = params.env.reports.filter((r) => r.status === 'open').length;
  const activeAnnCount = params.env.announcements.filter((a) => a.active).length;

  const contextSnapshot = {
    adminEmail: params.env.user.email || '',
    systemConfig: stripMeta(params.env.systemConfig),
    aiKnowledgeLength: params.env.aiKnowledge.length,
    aiKnowledgePreview: params.env.aiKnowledge.slice(0, 240),
    stats: {
      totalUsers: params.env.users.length,
      activeUsers: params.env.users.length - suspendedCount,
      suspendedUsers: suspendedCount,
      verifiedUsers: verifiedCount,
      openReports: openReportCount,
      totalReports: params.env.reports.length,
      activeAnnouncements: activeAnnCount,
      totalAnnouncements: params.env.announcements.length,
    },
  };

  const receipts: AdminAiActionReceipt[] = [];
  const confirmations: AdminAiPendingConfirmation[] = [];
  let steps: unknown[] = [];
  let toolResults: AdminToolResult[] = [];
  let finalText = '';
  let lastModel = '';
  let lastProvider: 'gemini' | 'groq' | 'openrouter' | undefined;
  let lastProviderNote: string | undefined;

  const chosenProvider =
    params.preferredProvider || params.env.systemConfig.adminAiPreferredProvider || 'auto';

  const MAX_ROUNDS = 6;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const body =
      round === 0
        ? {
            prompt: params.prompt,
            history: params.history.slice(-10),
            preferredProvider: chosenProvider,
            context: contextSnapshot,
          }
        : {
            steps,
            toolResults,
            preferredProvider: chosenProvider,
            context: contextSnapshot,
          };

    const res = await fetch('/api/admin-ai', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(body),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<AdminAiApiResponse>;
    if (!res.ok || data.error) {
      return {
        text: data.error || `Admin AI request failed (${res.status}).`,
        receipts,
        confirmations,
        modelUsed: lastModel,
        providerUsed: lastProvider,
        providerNote: lastProviderNote,
        error: data.error || `HTTP ${res.status}`,
      };
    }

    lastModel = data.modelUsed || lastModel;
    if (data.providerUsed) lastProvider = data.providerUsed;
    if (data.providerNote) lastProviderNote = data.providerNote;
    const calls = Array.isArray(data.toolCalls) ? data.toolCalls : [];
    steps = Array.isArray(data.steps) ? data.steps : [];
    if (typeof data.text === 'string' && data.text.trim()) {
      finalText = data.text.trim();
    }

    if (calls.length === 0) {
      break;
    }

    toolResults = [];
    for (const call of calls) {
      const resultObj = await executeSingleTool(call, params.env, receipts, confirmations);
      toolResults.push({
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(resultObj),
      });
    }
  }

  return {
    text:
      finalText ||
      (confirmations.length > 0
        ? 'Please confirm the action below before I execute it.'
        : receipts.length > 0
          ? 'Done — your admin actions have been applied.'
          : 'I checked your admin panel and everything looks ready.'),
    receipts,
    confirmations,
    modelUsed: lastModel,
    providerUsed: lastProvider,
    providerNote: lastProviderNote,
  };
}

export async function executeConfirmedAction(params: {
  confirmation: AdminAiPendingConfirmation;
  user: User;
  onRefresh: () => Promise<void>;
}): Promise<{ ok: boolean; receipt?: AdminAiActionReceipt; error?: string }> {
  const { confirmation, user, onRefresh } = params;
  const adminUid = user.uid;
  const adminEmail = user.email || 'admin';
  const args = confirmation.args;

  try {
    if (confirmation.toolName === 'delete_announcement') {
      const announcementId = String(args.announcementId || '');
      const title = String(args.title || announcementId);
      await adminDeleteAnnouncement({ adminUid, adminEmail, announcementId, title });
      await onRefresh();
      return {
        ok: true,
        receipt: {
          id: makeId('rcpt'),
          toolName: confirmation.toolName,
          title: 'Deleted announcement',
          summary: title,
          status: 'success',
        },
      };
    }

    if (confirmation.toolName === 'delete_user_account') {
      const targetUid = String(args.targetUid || '');
      const displayName = String(args.displayName || targetUid);
      const targetEmail = typeof args.targetEmail === 'string' ? args.targetEmail : '';
      const targetPhone = typeof args.targetPhone === 'string' ? args.targetPhone : '';
      await adminDeleteUserAccountData({
        adminUid,
        adminEmail,
        adminPhone: user.phoneNumber,
        targetUid,
        targetDisplayName: displayName,
        targetEmail,
        targetPhone,
      });
      await onRefresh();
      return {
        ok: true,
        receipt: {
          id: makeId('rcpt'),
          toolName: confirmation.toolName,
          title: 'Deleted user profile data',
          summary: displayName,
          status: 'success',
        },
      };
    }

    if (confirmation.toolName === 'set_user_status') {
      const targetUid = String(args.targetUid || '');
      const displayName = String(args.displayName || targetUid);
      const targetEmail = typeof args.targetEmail === 'string' ? args.targetEmail : '';
      const targetPhone = typeof args.targetPhone === 'string' ? args.targetPhone : '';
      const reason = String(args.reason || 'Suspended via Admin AI');
      await adminSetUserStatus({
        adminUid,
        adminEmail,
        adminPhone: user.phoneNumber,
        targetUid,
        targetEmail,
        targetPhone,
        status: 'suspended',
        reason,
      });
      await onRefresh();
      return {
        ok: true,
        receipt: {
          id: makeId('rcpt'),
          toolName: confirmation.toolName,
          title: 'Suspended user account',
          summary: `${displayName} · ${reason}`,
          status: 'success',
          undoAvailable: true,
          undoData: {
            type: 'restore_user_status',
            payload: { targetUid, status: 'active' },
          },
        },
      };
    }

    if (confirmation.toolName === 'resolve_report') {
      const reportId = String(args.reportId || '');
      const targetUid = String(args.targetUid || '');
      const reportedName = String(args.reportedName || targetUid);
      const notes = String(args.notes || 'Banned via Admin AI');
      await adminResolveReport({
        adminUid,
        adminEmail,
        reportId,
        targetUid,
        resolution: 'banned',
        notes,
      });
      await onRefresh();
      return {
        ok: true,
        receipt: {
          id: makeId('rcpt'),
          toolName: confirmation.toolName,
          title: 'Banned user & resolved report',
          summary: `${reportedName} · ${reportId}`,
          status: 'success',
          undoAvailable: Boolean(targetUid),
          undoData: targetUid
            ? {
                type: 'restore_user_status',
                payload: { targetUid, status: 'active' },
              }
            : undefined,
        },
      };
    }

    return { ok: false, error: 'Unsupported confirmation action.' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Action failed.' };
  }
}

export async function undoAdminReceipt(params: {
  receipt: AdminAiActionReceipt;
  user: User;
  onRefresh: () => Promise<void>;
}): Promise<{ ok: boolean; error?: string }> {
  const { receipt, user, onRefresh } = params;
  if (!receipt.undoData) return { ok: false, error: 'This action cannot be undone.' };
  const adminUid = user.uid;
  const adminEmail = user.email || 'admin';

  try {
    switch (receipt.undoData.type) {
      case 'restore_settings': {
        const live = await fetchSystemConfigOnce();
        const merged = { ...stripMeta(live), ...receipt.undoData.payload };
        await adminUpdateSystemConfig({
          adminUid,
          adminEmail,
          config: merged as Omit<SystemConfig, 'updatedBy' | 'updatedAt'>,
        });
        break;
      }
      case 'restore_knowledge': {
        await adminUpdateAiKnowledge({
          adminUid,
          adminEmail,
          content: String(receipt.undoData.payload.content || ''),
        });
        break;
      }
      case 'toggle_announcement': {
        await adminToggleAnnouncement({
          adminUid,
          adminEmail,
          announcementId: String(receipt.undoData.payload.announcementId || ''),
          active: Boolean(receipt.undoData.payload.active),
        });
        break;
      }
      case 'restore_user_status': {
        await adminSetUserStatus({
          adminUid,
          adminEmail,
          targetUid: String(receipt.undoData.payload.targetUid || ''),
          status: receipt.undoData.payload.status === 'suspended' ? 'suspended' : 'active',
          reason: 'Reverted via Admin AI Undo',
        });
        break;
      }
      case 'restore_user_verified': {
        await adminSetUserVerified({
          adminUid,
          adminEmail,
          targetUid: String(receipt.undoData.payload.targetUid || ''),
          isVerified: Boolean(receipt.undoData.payload.isVerified),
        });
        break;
      }
    }
    await onRefresh();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Undo failed.' };
  }
}
