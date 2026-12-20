import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Bot,
  Building2,
  Check,
  Copy,
  HardDrive,
  KeyRound,
  Mail,
  MessageSquare,
  PhoneCall,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  AUTH_ACTION_PATH,
  AUTH_TEMPLATE_REPLY_TO,
  AUTH_TEMPLATE_SENDER_NAME,
  FIREBASE_EMAIL_TEMPLATES,
} from '../../data/authEmailTemplates';
import { formatLastSeen } from '../../lib/formatTime';
import {
  adminUpdateSystemConfig,
  DEFAULT_SYSTEM_CONFIG,
} from '../../services/adminAndReportService';
import type {
  AdminAiPreferredProvider,
  AiProviderMode,
  AiResponseStyle,
  GlobalBannerTone,
  SystemConfig,
} from '../../types/chat';

type SettingsSectionId =
  | 'general'
  | 'access'
  | 'calls'
  | 'messaging'
  | 'media'
  | 'ai'
  | 'safety'
  | 'email';

type EditableConfig = Omit<SystemConfig, 'updatedBy' | 'updatedAt'>;

interface AppConfigControllerProps {
  onUpdated: () => Promise<void>;
  onJumpToKnowledge?: () => void;
  onOpenCallDiagnostics?: () => void;
}

const SECTIONS: {
  id: SettingsSectionId;
  label: string;
  desc: string;
  icon: typeof Building2;
  keywords: string;
}[] = [
  {
    id: 'general',
    label: 'General & Launch',
    desc: 'Company name, tagline, launch sound chime, welcome notice, and maintenance mode.',
    icon: Building2,
    keywords: 'company name tagline support email maintenance welcome launch sound chime brand',
  },
  {
    id: 'access',
    label: 'Access & Onboarding',
    desc: 'Control new registrations, guest access, group creation, email verification, and read-only mode.',
    icon: KeyRound,
    keywords: 'signup registration guest anonymous verify email announcement read-only group creation',
  },
  {
    id: 'calls',
    label: 'Calls & Real-Time',
    desc: 'Voice/video calling, screen sharing, video bitrate presets, and ring timeouts.',
    icon: PhoneCall,
    keywords: 'voice video call screen share bitrate hd ring timeout webrtc',
  },
  {
    id: 'messaging',
    label: 'Messaging & Status',
    desc: 'Editing, unsending, forwarding, emoji reactions, polls, disappearing timers, and status stories.',
    icon: MessageSquare,
    keywords: 'group members disappearing timer default status updates expiry hours poll options edit delete pin forwarding reactions',
  },
  {
    id: 'media',
    label: 'Media & Storage',
    desc: 'Toggle file uploads, voice note recording, and document attachment size caps.',
    icon: HardDrive,
    keywords: 'media uploads images voice notes recording duration document kb size storage',
  },
  {
    id: 'ai',
    label: 'FortTran AI',
    desc: 'Assistant routing, live web search, smart reply chips, response depth, quotas, and diagnostics.',
    icon: Bot,
    keywords: 'ai assistant gemini groq openrouter daily limit quota read chat web search smart replies style test',
  },
  {
    id: 'safety',
    label: 'Safety & Moderation',
    desc: 'User abuse reporting and mandatory announcement read confirmation.',
    icon: ShieldCheck,
    keywords: 'safety abuse report moderation announcements confirm',
  },
  {
    id: 'email',
    label: 'Auth Email Templates',
    desc: 'Firebase action URL, sender identity, and ready-to-copy email templates.',
    icon: Mail,
    keywords: 'email password reset verification action url templates',
  },
];

const SECTION_FIELDS_MAP: Record<SettingsSectionId, (keyof EditableConfig)[]> = {
  general: [
    'platformName',
    'companyTagline',
    'supportEmail',
    'showWelcomeAdModal',
    'playStartupSound',
    'globalBannerText',
    'globalBannerTone',
    'maintenanceMode',
    'maintenanceMessage',
  ],
  access: [
    'allowSignups',
    'allowGuestAccess',
    'requireVerifiedEmailForChat',
    'enforceAnnouncementConfirm',
    'allowUserProfileEditing',
    'readOnlyMode',
    'allowGroupCreation',
  ],
  calls: ['allowCalls', 'allowScreenShare', 'callMaxVideoKbps', 'callRingTimeoutSec'],
  messaging: [
    'allowStatusUpdates',
    'statusExpiryHours',
    'maxGroupSize',
    'allowMessageEditing',
    'allowMessageDeletion',
    'allowForwarding',
    'allowReactions',
    'allowLinkPreviews',
    'showTypingIndicators',
    'showReadReceiptsGlobal',
    'allowChatExport',
    'allowQuickReplies',
    'maxQuickReplies',
    'allowVoiceNoteAutoPlay',
    'maxMessageLength',
    'slowModeSec',
    'autoArchiveInactiveDays',
    'allowPolls',
    'maxPollOptions',
    'maxPinnedChats',
    'allowDisappearingMessages',
    'defaultDisappearingTimerSec',
  ],
  media: ['allowMediaUploads', 'allowVoiceNotes', 'maxVoiceNoteSec', 'maxDocumentKb'],
  ai: [
    'allowAiAssistant',
    'allowAiInChatRead',
    'activeAiProvider',
    'adminAiPreferredProvider',
    'allowAiWebSearch',
    'allowAiReferenceImages',
    'allowAiSmartReplies',
    'aiResponseStyle',
    'aiDailyLimit',
  ],
  safety: ['allowAbuseReporting', 'enforceAnnouncementConfirm'],
  email: [],
};

const PROVIDER_OPTIONS: { value: AiProviderMode; label: string; desc: string }[] = [
  {
    value: 'auto_failover',
    label: 'Auto Failover (Recommended)',
    desc: 'Gemini 4 Hydrogen primary with automatic Groq/OpenRouter failover.',
  },
  {
    value: 'gemini',
    label: 'Gemini Direct',
    desc: 'Google Gemini models only (multimodal, voice notes, images).',
  },
  {
    value: 'groq',
    label: 'Groq Primary (Text)',
    desc: 'Ultra-low latency text routing managed automatically on the server.',
  },
  {
    value: 'openrouter',
    label: 'OpenRouter Primary (Text)',
    desc: 'Multi-model cloud fallback managed automatically on the server.',
  },
];

function extractEditable(cfg: SystemConfig): EditableConfig {
  return {
    maintenanceMode: cfg.maintenanceMode,
    maintenanceMessage: cfg.maintenanceMessage,
    allowSignups: cfg.allowSignups,
    allowCalls: cfg.allowCalls,
    allowMediaUploads: cfg.allowMediaUploads,
    allowAiAssistant: cfg.allowAiAssistant,
    activeAiProvider: cfg.activeAiProvider,
    aiDailyLimit: cfg.aiDailyLimit,
    platformName: cfg.platformName,
    companyTagline: cfg.companyTagline,
    supportEmail: cfg.supportEmail,
    showWelcomeAdModal: cfg.showWelcomeAdModal,
    allowGuestAccess: cfg.allowGuestAccess,
    requireVerifiedEmailForChat: cfg.requireVerifiedEmailForChat,
    enforceAnnouncementConfirm: cfg.enforceAnnouncementConfirm,
    allowScreenShare: cfg.allowScreenShare,
    callMaxVideoKbps: cfg.callMaxVideoKbps,
    callRingTimeoutSec: cfg.callRingTimeoutSec,
    allowStatusUpdates: cfg.allowStatusUpdates,
    statusExpiryHours: cfg.statusExpiryHours,
    maxGroupSize: cfg.maxGroupSize,
    allowDisappearingMessages: cfg.allowDisappearingMessages,
    maxVoiceNoteSec: cfg.maxVoiceNoteSec,
    maxDocumentKb: cfg.maxDocumentKb,
    allowAiInChatRead: cfg.allowAiInChatRead,
    allowAbuseReporting: cfg.allowAbuseReporting,
    playStartupSound: cfg.playStartupSound,
    allowPolls: cfg.allowPolls,
    allowMessageEditing: cfg.allowMessageEditing,
    allowMessageDeletion: cfg.allowMessageDeletion,
    maxPinnedChats: cfg.maxPinnedChats,
    allowAiWebSearch: cfg.allowAiWebSearch,
    aiResponseStyle: cfg.aiResponseStyle,
    allowVoiceNotes: cfg.allowVoiceNotes,
    allowForwarding: cfg.allowForwarding,
    allowReactions: cfg.allowReactions,
    allowGroupCreation: cfg.allowGroupCreation,
    allowAiSmartReplies: cfg.allowAiSmartReplies,
    maxPollOptions: cfg.maxPollOptions,
    defaultDisappearingTimerSec: cfg.defaultDisappearingTimerSec,
    readOnlyMode: cfg.readOnlyMode,
    adminAiPreferredProvider: cfg.adminAiPreferredProvider,
    allowAiReferenceImages: cfg.allowAiReferenceImages,
    allowLinkPreviews: cfg.allowLinkPreviews,
    showTypingIndicators: cfg.showTypingIndicators,
    showReadReceiptsGlobal: cfg.showReadReceiptsGlobal,
    allowUserProfileEditing: cfg.allowUserProfileEditing,
    maxMessageLength: cfg.maxMessageLength,
    slowModeSec: cfg.slowModeSec,
    autoArchiveInactiveDays: cfg.autoArchiveInactiveDays,
    globalBannerText: cfg.globalBannerText,
    globalBannerTone: cfg.globalBannerTone,
    allowChatExport: cfg.allowChatExport,
    allowQuickReplies: cfg.allowQuickReplies,
    allowVoiceNoteAutoPlay: cfg.allowVoiceNoteAutoPlay,
    maxQuickReplies: cfg.maxQuickReplies,
  };
}

function SettingRow({
  title,
  description,
  control,
}: {
  title: string;
  description: string;
  control: ReactNode;
}) {
  return (
    <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0 pr-2">
        <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
        <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">{description}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function SwitchToggle({
  checked,
  label,
  onToggle,
  dangerWhenOff = false,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  dangerWhenOff?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
        checked
          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
          : dangerWhenOff
            ? 'bg-red-500/15 text-red-700 dark:text-red-300 hover:bg-red-500/25'
            : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-selected)]'
      }`}
    >
      <span
        className={`w-2 h-2 rounded-full ${checked ? 'bg-white' : 'bg-current opacity-60'}`}
      />
      <span>{checked ? 'Enabled' : 'Disabled'}</span>
    </button>
  );
}

export function AppConfigController({
  onUpdated,
  onJumpToKnowledge,
  onOpenCallDiagnostics,
}: AppConfigControllerProps) {
  const { user, profile, systemConfig } = useAuth();
  const [section, setSection] = useState<SettingsSectionId>('general');
  const [searchQuery, setSearchQuery] = useState('');
  const [showModifiedOnly, setShowModifiedOnly] = useState(false);
  const [draft, setDraft] = useState<EditableConfig>(() => extractEditable(systemConfig));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs: number;
  } | null>(null);

  useEffect(() => {
    setDraft(extractEditable(systemConfig));
  }, [systemConfig]);

  const modifiedKeys = useMemo(() => {
    const baseline = extractEditable(systemConfig);
    const set = new Set<keyof EditableConfig>();
    (Object.keys(baseline) as (keyof EditableConfig)[]).forEach((key) => {
      if (baseline[key] !== draft[key]) set.add(key);
    });
    return set;
  }, [draft, systemConfig]);

  const isDirty = modifiedKeys.size > 0;

  const sectionModifiedCount = useMemo(() => {
    const counts = {} as Record<SettingsSectionId, number>;
    (Object.keys(SECTION_FIELDS_MAP) as SettingsSectionId[]).forEach((id) => {
      counts[id] = SECTION_FIELDS_MAP[id].filter((k) => modifiedKeys.has(k)).length;
    });
    return counts;
  }, [modifiedKeys]);

  const matchingSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SECTIONS.filter((s) => {
      if (showModifiedOnly && sectionModifiedCount[s.id] === 0) return false;
      if (!q) return true;
      return (
        s.label.toLowerCase().includes(q) ||
        s.desc.toLowerCase().includes(q) ||
        s.keywords.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, showModifiedOnly, sectionModifiedCount]);

  useEffect(() => {
    if (
      matchingSections.length > 0 &&
      !matchingSections.some((s) => s.id === section)
    ) {
      setSection(matchingSections[0].id);
    }
  }, [matchingSections, section]);

  const activeMeta = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];

  const actionUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${AUTH_ACTION_PATH}`
      : AUTH_ACTION_PATH;

  const handleCopy = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    });
  };

  const handleSave = async () => {
    if (!user || !profile || saving) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      await adminUpdateSystemConfig({
        adminUid: user.uid,
        adminEmail: user.email || profile.handle,
        config: draft,
      });
      setSavedNotice(true);
      await onUpdated();
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save platform settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setDraft(extractEditable(DEFAULT_SYSTEM_CONFIG));
    setError(null);
  };

  const handleDiscard = () => {
    setDraft(extractEditable(systemConfig));
    setError(null);
  };

  const handleTestLiveAi = async (withWebSearch = false) => {
    if (aiTesting) return;
    setAiTesting(true);
    setAiTestResult(null);
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 22000);
    try {
      const resp = await fetch('/api/forttran-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: withWebSearch
            ? "What is today's current date in UTC? Answer in one short sentence."
            : 'Reply with OK only.',
          history: [],
          stream: false,
          providerPreference: draft.activeAiProvider,
          enableWebSearch: withWebSearch,
          responseStyle: draft.aiResponseStyle,
        }),
      });
      const latencyMs = Date.now() - startedAt;
      const data = (await resp.json().catch(() => ({}))) as {
        text?: string;
        provider?: string;
        error?: string;
      };
      if (!resp.ok || !data.text) {
        setAiTestResult({
          ok: false,
          latencyMs,
          message: data.error || `AI check returned status ${resp.status}`,
        });
      } else {
        setAiTestResult({
          ok: true,
          latencyMs,
          message: `${withWebSearch ? 'Web Search' : 'AI'} responded via ${data.provider || draft.activeAiProvider} (${latencyMs}ms): "${data.text.slice(0, 75)}"`,
        });
      }
    } catch (err) {
      setAiTestResult({
        ok: false,
        latencyMs: Date.now() - startedAt,
        message:
          err instanceof DOMException && err.name === 'AbortError'
            ? 'AI health check timed out after 22s.'
            : err instanceof Error
              ? err.message
              : 'Network error contacting AI backend.',
      });
    } finally {
      window.clearTimeout(timer);
      setAiTesting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Status & Publish Bar */}
      <div className="p-4 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-display font-bold text-base text-[var(--text-primary)]">
              System Configuration
            </h2>
            {isDirty && (
              <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                · Unsaved edits
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
            {systemConfig.updatedBy
              ? `Last published by ${systemConfig.updatedBy}${systemConfig.updatedAt ? ` · ${formatLastSeen(systemConfig.updatedAt)}` : ''}`
              : 'Using factory defaults · Publish to sync across all users'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isDirty && (
            <button
              type="button"
              onClick={handleDiscard}
              className="px-3.5 py-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              Discard
            </button>
          )}
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-semibold shadow-xs cursor-pointer whitespace-nowrap"
          >
            {savedNotice ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {saving ? 'Publishing...' : savedNotice ? 'Published Live' : 'Publish Settings'}
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-red-500/15 border border-red-500/25 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Organized 2-Column Settings Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-5 items-start">
        {/* Category Rail */}
        <aside className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] p-3 space-y-2.5 lg:sticky lg:top-4">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find a setting..."
              className="w-full h-9 pl-8 pr-7 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear settings search"
                className="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {isDirty && (
            <button
              type="button"
              onClick={() => setShowModifiedOnly((v) => !v)}
              className={`w-full px-3 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                showModifiedOnly
                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>Modified only</span>
              <span className="font-mono-tabular">{modifiedKeys.size}</span>
            </button>
          )}

          <nav aria-label="Admin setting categories" className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
            {matchingSections.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              const modCount = sectionModifiedCount[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-medium text-left whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {modCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-mono-tabular font-semibold shrink-0">
                      {modCount}
                    </span>
                  )}
                </button>
              );
            })}
            {matchingSections.length === 0 && (
              <p className="text-xs text-[var(--text-muted)] px-2 py-3">
                No setting category matched.
              </p>
            )}
          </nav>
        </aside>

        {/* Active Section Body */}
        <section className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] p-5 sm:p-6">
          <div className="pb-4 border-b border-[var(--border-hairline)]">
            <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
              {activeMeta.label}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">{activeMeta.desc}</p>
          </div>

          {section === 'general' && (
            <div className="divide-y divide-[var(--border-hairline)]">
              <div className="py-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1.5">
                    Platform / Company Name
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={draft.platformName}
                    onChange={(e) => setDraft((d) => ({ ...d, platformName: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                  <p className="text-[11px] text-[var(--text-muted)] mt-1">
                    Displayed on loading screen, sign-in, and portal headers.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1.5">
                    Support Contact Email
                  </label>
                  <input
                    type="email"
                    maxLength={160}
                    value={draft.supportEmail}
                    onChange={(e) => setDraft((d) => ({ ...d, supportEmail: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                  <p className="text-[11px] text-[var(--text-muted)] mt-1">
                    Shown on maintenance notices and member help screens.
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1.5">
                    Workspace Tagline
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={draft.companyTagline}
                    onChange={(e) => setDraft((d) => ({ ...d, companyTagline: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              </div>

              <SettingRow
                title="First-Visit Welcome Modal"
                description="Show the onboarding welcome spotlight when new members enter the workspace."
                control={
                  <SwitchToggle
                    checked={draft.showWelcomeAdModal}
                    label="Toggle welcome modal"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, showWelcomeAdModal: !d.showWelcomeAdModal }))
                    }
                  />
                }
              />

              <SettingRow
                title="Launch Screen Startup Chime"
                description="Play a soft chime on the initial launch screen when browser audio is permitted."
                control={
                  <SwitchToggle
                    checked={draft.playStartupSound}
                    label="Toggle startup chime"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, playStartupSound: !d.playStartupSound }))
                    }
                  />
                }
              />

              <div className="py-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Wrench className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Global Maintenance Mode
                      </p>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        Pause access for non-admin users while displaying the notice below.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.maintenanceMode}
                    onClick={() => setDraft((d) => ({ ...d, maintenanceMode: !d.maintenanceMode }))}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                      draft.maintenanceMode
                        ? 'bg-amber-600 text-white hover:bg-amber-700'
                        : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-selected)]'
                    }`}
                  >
                    {draft.maintenanceMode ? 'Maintenance ON' : 'Maintenance OFF'}
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Maintenance Screen Message
                  </label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={draft.maintenanceMessage}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, maintenanceMessage: e.target.value }))
                    }
                    className="w-full p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
                  />
                </div>
              </div>

              <div className="pt-4 space-y-3">
                <div className="rounded-2xl p-4 bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Global Workspace Banner
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        Show a subtle, dismissible notice strip at the top of the app without enabling maintenance lock.
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)]">
                      {(['info', 'success', 'warning'] as GlobalBannerTone[]).map((tone) => (
                        <button
                          key={tone}
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, globalBannerTone: tone }))}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                            draft.globalBannerTone === tone
                              ? 'bg-[var(--accent)] text-white'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {tone}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    maxLength={180}
                    value={draft.globalBannerText}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, globalBannerText: e.target.value }))
                    }
                    placeholder="Leave blank to hide banner (e.g., New updates live — refresh anytime!)"
                    className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              </div>
            </div>
          )}

          {section === 'access' && (
            <div className="divide-y divide-[var(--border-hairline)]">
              <SettingRow
                title="Allow User Profile Editing"
                description="Let members update their display name, bio, and profile photo."
                control={
                  <SwitchToggle
                    checked={draft.allowUserProfileEditing}
                    label="Toggle user profile editing"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        allowUserProfileEditing: !d.allowUserProfileEditing,
                      }))
                    }
                  />
                }
              />
              <SettingRow
                title="New User Registrations"
                description="Allow new accounts to sign up via Google or Email."
                control={
                  <SwitchToggle
                    checked={draft.allowSignups}
                    dangerWhenOff
                    label="Toggle new user registrations"
                    onToggle={() => setDraft((d) => ({ ...d, allowSignups: !d.allowSignups }))}
                  />
                }
              />

              <SettingRow
                title="Guest / Anonymous Sign-In"
                description="Show the 'Continue as Guest' option on the sign-in screen."
                control={
                  <SwitchToggle
                    checked={draft.allowGuestAccess}
                    label="Toggle guest access"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowGuestAccess: !d.allowGuestAccess }))
                    }
                  />
                }
              />

              <SettingRow
                title="Require Verified Email Before Sending"
                description="Prompt email/password accounts to verify their email before messaging in chats."
                control={
                  <SwitchToggle
                    checked={draft.requireVerifiedEmailForChat}
                    label="Toggle email verification requirement"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        requireVerifiedEmailForChat: !d.requireVerifiedEmailForChat,
                      }))
                    }
                  />
                }
              />

              <SettingRow
                title="Mandatory Announcement Acknowledgment"
                description="Require members to read and confirm active announcements upon entering the app."
                control={
                  <SwitchToggle
                    checked={draft.enforceAnnouncementConfirm}
                    label="Toggle announcement acknowledgment"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        enforceAnnouncementConfirm: !d.enforceAnnouncementConfirm,
                      }))
                    }
                  />
                }
              />

              <SettingRow
                title="Group Chat Creation"
                description="Allow workspace members to create new multi-participant group chats."
                control={
                  <SwitchToggle
                    checked={draft.allowGroupCreation}
                    label="Toggle group creation"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowGroupCreation: !d.allowGroupCreation }))
                    }
                  />
                }
              />

              <SettingRow
                title="Read-Only Workspace Mode"
                description="Temporarily pause sending new messages for non-admin members while keeping all history readable."
                control={
                  <SwitchToggle
                    checked={draft.readOnlyMode}
                    label="Toggle read-only workspace mode"
                    onToggle={() => setDraft((d) => ({ ...d, readOnlyMode: !d.readOnlyMode }))}
                  />
                }
              />
            </div>
          )}

          {section === 'calls' && (
            <div className="divide-y divide-[var(--border-hairline)]">
              <SettingRow
                title="Voice & Video Calling"
                description="Master toggle for WebRTC peer-to-peer voice and video calls across the platform."
                control={
                  <SwitchToggle
                    checked={draft.allowCalls}
                    dangerWhenOff
                    label="Toggle voice and video calls"
                    onToggle={() => setDraft((d) => ({ ...d, allowCalls: !d.allowCalls }))}
                  />
                }
              />

              <SettingRow
                title="In-Call Screen Sharing"
                description="Allow callers to share their desktop or browser tab during active video calls."
                control={
                  <SwitchToggle
                    checked={draft.allowScreenShare}
                    label="Toggle in-call screen share"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowScreenShare: !d.allowScreenShare }))
                    }
                  />
                }
              />

              <div className="py-4 space-y-2.5">
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Default Video Bitrate Profile
                  </p>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Adapts automatically on weak networks while capping peak video bandwidth per call.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { kbps: 450, label: 'Data Saver', sub: '450 kbps · Low bandwidth' },
                    { kbps: 950, label: 'Standard HD', sub: '950 kbps · Balanced' },
                    { kbps: 1500, label: 'Ultra HD', sub: '1500 kbps · High clarity' },
                  ].map((preset) => {
                    const active = draft.callMaxVideoKbps === preset.kbps;
                    return (
                      <button
                        key={preset.kbps}
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, callMaxVideoKbps: preset.kbps }))}
                        className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--text-primary)]'
                            : 'bg-[var(--surface-subtle)]/60 border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                        }`}
                      >
                        <p className="text-xs font-semibold text-[var(--text-primary)]">{preset.label}</p>
                        <p className="text-[11px] font-mono-tabular text-[var(--text-muted)] mt-0.5">
                          {preset.sub}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <SettingRow
                title="Unanswered Ring Timeout (seconds)"
                description="How long an outgoing call rings before automatically marking as missed (15–120s)."
                control={
                  <input
                    type="number"
                    min={15}
                    max={120}
                    value={draft.callRingTimeoutSec}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        callRingTimeoutSec: Math.max(
                          15,
                          Math.min(120, Number(e.target.value) || 42),
                        ),
                      }))
                    }
                    className="w-24 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />

              {onOpenCallDiagnostics && (
                <div className="pt-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Live Audio, Video &amp; TURN Relay Test
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Verify microphone, camera, speaker chime, and ICE relay servers right now.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenCallDiagnostics}
                    className="px-4 py-2 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--accent)]/20 text-xs font-semibold text-[var(--accent-text)] cursor-pointer whitespace-nowrap"
                  >
                    Run Call Diagnostics
                  </button>
                </div>
              )}
            </div>
          )}

          {section === 'messaging' && (
            <div className="divide-y divide-[var(--border-hairline)]">
              <SettingRow
                title="Shared Status Updates"
                description="Allow contacts and conversation peers to post and view status stories."
                control={
                  <SwitchToggle
                    checked={draft.allowStatusUpdates}
                    dangerWhenOff
                    label="Toggle shared status updates"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowStatusUpdates: !d.allowStatusUpdates }))
                    }
                  />
                }
              />

              <SettingRow
                title="Status Expiration Window"
                description="Automatically hide status updates after the configured lifetime."
                control={
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
                    {[12, 24, 48].map((hrs) => (
                      <button
                        key={hrs}
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, statusExpiryHours: hrs }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono-tabular font-semibold cursor-pointer transition-colors ${
                          draft.statusExpiryHours === hrs
                            ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {hrs}h
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingRow
                title="Maximum Group Participants"
                description="Cap how many members can be added when creating a group chat (5–250)."
                control={
                  <input
                    type="number"
                    min={5}
                    max={250}
                    value={draft.maxGroupSize}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        maxGroupSize: Math.max(5, Math.min(250, Number(e.target.value) || 100)),
                      }))
                    }
                    className="w-24 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />

              <SettingRow
                title="Message Editing"
                description="Allow senders to edit their own sent text messages inside conversations."
                control={
                  <SwitchToggle
                    checked={draft.allowMessageEditing}
                    label="Toggle message editing"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowMessageEditing: !d.allowMessageEditing }))
                    }
                  />
                }
              />

              <SettingRow
                title="Message Deletion (Unsend)"
                description="Allow senders to delete their own sent messages inside conversations."
                control={
                  <SwitchToggle
                    checked={draft.allowMessageDeletion}
                    label="Toggle message deletion"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowMessageDeletion: !d.allowMessageDeletion }))
                    }
                  />
                }
              />

              <SettingRow
                title="Message Forwarding"
                description="Allow members to forward messages and media into other conversations."
                control={
                  <SwitchToggle
                    checked={draft.allowForwarding}
                    label="Toggle message forwarding"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowForwarding: !d.allowForwarding }))
                    }
                  />
                }
              />

              <SettingRow
                title="Emoji Message Reactions"
                description="Allow members to attach quick emoji reactions on chat bubbles."
                control={
                  <SwitchToggle
                    checked={draft.allowReactions}
                    label="Toggle emoji reactions"
                    onToggle={() => setDraft((d) => ({ ...d, allowReactions: !d.allowReactions }))}
                  />
                }
              />

              <SettingRow
                title="Interactive Chat Polls"
                description="Allow members to create and vote on polls inside direct and group chats."
                control={
                  <SwitchToggle
                    checked={draft.allowPolls}
                    label="Toggle interactive polls"
                    onToggle={() => setDraft((d) => ({ ...d, allowPolls: !d.allowPolls }))}
                  />
                }
              />

              <SettingRow
                title="Maximum Poll Options"
                description="Limit how many voting choices a member can include in a single poll (2–10)."
                control={
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={draft.maxPollOptions}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        maxPollOptions: Math.max(2, Math.min(10, Number(e.target.value) || 6)),
                      }))
                    }
                    className="w-24 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />

              <SettingRow
                title="Rich Link Highlights & Previews"
                description="Highlight clickable URLs and structured source cards inside conversations."
                control={
                  <SwitchToggle
                    checked={draft.allowLinkPreviews}
                    label="Toggle link highlights"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowLinkPreviews: !d.allowLinkPreviews }))
                    }
                  />
                }
              />

              <SettingRow
                title="Live Typing Indicators"
                description="Show typing status while someone is composing a reply."
                control={
                  <SwitchToggle
                    checked={draft.showTypingIndicators}
                    label="Toggle typing indicators"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        showTypingIndicators: !d.showTypingIndicators,
                      }))
                    }
                  />
                }
              />

              <SettingRow
                title="Global Read Receipts"
                description="Allow blue double-check read receipts across chats."
                control={
                  <SwitchToggle
                    checked={draft.showReadReceiptsGlobal}
                    label="Toggle global read receipts"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        showReadReceiptsGlobal: !d.showReadReceiptsGlobal,
                      }))
                    }
                  />
                }
              />

              <SettingRow
                title="Chat Transcript Export"
                description="Allow members to download chat conversations as .txt transcripts."
                control={
                  <SwitchToggle
                    checked={draft.allowChatExport}
                    label="Toggle chat transcript export"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        allowChatExport: !d.allowChatExport,
                      }))
                    }
                  />
                }
              />

              <SettingRow
                title="Voice Note Auto-Play"
                description="Allow consecutive voice notes to automatically play one after another."
                control={
                  <SwitchToggle
                    checked={draft.allowVoiceNoteAutoPlay}
                    label="Toggle voice note auto-play"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        allowVoiceNoteAutoPlay: !d.allowVoiceNoteAutoPlay,
                      }))
                    }
                  />
                }
              />

              <SettingRow
                title="Quick Replies (/shortcuts)"
                description="Allow members to save and expand personal /shortcut reply templates."
                control={
                  <SwitchToggle
                    checked={draft.allowQuickReplies}
                    label="Toggle quick replies"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        allowQuickReplies: !d.allowQuickReplies,
                      }))
                    }
                  />
                }
              />

              <SettingRow
                title="Maximum Quick Replies per User"
                description="Limit how many /shortcut snippets each member can save (5–50)."
                control={
                  <input
                    type="number"
                    min={5}
                    max={50}
                    value={draft.maxQuickReplies}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        maxQuickReplies: Math.max(5, Math.min(50, Number(e.target.value) || 15)),
                      }))
                    }
                    className="w-24 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />

              <SettingRow
                title="Maximum Message Length"
                description="Set the max characters allowed per chat message (500–4000)."
                control={
                  <input
                    type="number"
                    min={500}
                    max={4000}
                    step={100}
                    value={draft.maxMessageLength}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        maxMessageLength: Math.max(
                          500,
                          Math.min(4000, Number(e.target.value) || 4000),
                        ),
                      }))
                    }
                    className="w-24 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />

              <SettingRow
                title="Anti-Spam Slow Mode (seconds)"
                description="Require a cooldown pause between messages per user (0 = disabled, max 60s)."
                control={
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={draft.slowModeSec}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        slowModeSec: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-24 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />

              <SettingRow
                title="Auto-Archive Inactive Chats (days)"
                description="Default inactivity window before stale chats are suggested for archive (0 = off)."
                control={
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={draft.autoArchiveInactiveDays}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        autoArchiveInactiveDays: Math.max(
                          0,
                          Math.min(365, Number(e.target.value) || 0),
                        ),
                      }))
                    }
                    className="w-24 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />

              <SettingRow
                title="Maximum Pinned Chats per User"
                description="Limit how many conversations a member can pin at the top of their sidebar (1–15)."
                control={
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={draft.maxPinnedChats}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        maxPinnedChats: Math.max(1, Math.min(15, Number(e.target.value) || 5)),
                      }))
                    }
                    className="w-24 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />

              <SettingRow
                title="Disappearing Messages Policy"
                description="Allow users to configure timed disappearing messages in direct conversations."
                control={
                  <SwitchToggle
                    checked={draft.allowDisappearingMessages}
                    label="Toggle disappearing messages"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        allowDisappearingMessages: !d.allowDisappearingMessages,
                      }))
                    }
                  />
                }
              />

              <SettingRow
                title="Default Disappearing Timer"
                description="Initial expiration timer applied automatically when users open a new conversation."
                control={
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
                    {(
                      [
                        { sec: 0, label: 'Off' },
                        { sec: 86400, label: '24h' },
                        { sec: 604800, label: '7d' },
                        { sec: 7776000, label: '90d' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.sec}
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({ ...d, defaultDisappearingTimerSec: opt.sec }))
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono-tabular font-semibold cursor-pointer transition-colors ${
                          draft.defaultDisappearingTimerSec === opt.sec
                            ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                }
              />
            </div>
          )}

          {section === 'media' && (
            <div className="divide-y divide-[var(--border-hairline)]">
              <SettingRow
                title="Photos, Documents & Voice Notes"
                description="Allow members to attach images, documents, and audio notes in chats."
                control={
                  <SwitchToggle
                    checked={draft.allowMediaUploads}
                    dangerWhenOff
                    label="Toggle media uploads"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowMediaUploads: !d.allowMediaUploads }))
                    }
                  />
                }
              />

              <SettingRow
                title="Voice Note Recording"
                description="Allow members to record and send inline microphone audio notes inside chats."
                control={
                  <SwitchToggle
                    checked={draft.allowVoiceNotes}
                    dangerWhenOff
                    label="Toggle voice note recording"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowVoiceNotes: !d.allowVoiceNotes }))
                    }
                  />
                }
              />

              <SettingRow
                title="Max Voice Note Duration (seconds)"
                description="Maximum recording length per voice note message (15–180s)."
                control={
                  <input
                    type="number"
                    min={15}
                    max={180}
                    value={draft.maxVoiceNoteSec}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        maxVoiceNoteSec: Math.max(15, Math.min(180, Number(e.target.value) || 48)),
                      }))
                    }
                    className="w-24 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />

              <SettingRow
                title="Max Inline Document Size (KB)"
                description="Maximum attachment size for direct chat document transfers (50–250 KB)."
                control={
                  <input
                    type="number"
                    min={50}
                    max={250}
                    value={draft.maxDocumentKb}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        maxDocumentKb: Math.max(50, Math.min(250, Number(e.target.value) || 175)),
                      }))
                    }
                    className="w-24 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />
            </div>
          )}

          {section === 'ai' && (
            <div className="divide-y divide-[var(--border-hairline)]">
              <SettingRow
                title="FortTran AI Assistant"
                description="Enable the AI workspace, @Forttran/@ai triggers, translations, and smart replies."
                control={
                  <SwitchToggle
                    checked={draft.allowAiAssistant}
                    dangerWhenOff
                    label="Toggle FortTran AI"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowAiAssistant: !d.allowAiAssistant }))
                    }
                  />
                }
              />

              <SettingRow
                title="In-Chat @Forttran Reading & Summaries"
                description="Allow FortTran AI to ask permission and summarize a single chat when invoked."
                control={
                  <SwitchToggle
                    checked={draft.allowAiInChatRead}
                    label="Toggle AI in-chat summarization"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowAiInChatRead: !d.allowAiInChatRead }))
                    }
                  />
                }
              />

              <SettingRow
                title="AI Smart Reply Suggestions"
                description="Show contextual one-tap reply chips inside active chats when unread messages arrive."
                control={
                  <SwitchToggle
                    checked={draft.allowAiSmartReplies}
                    label="Toggle AI smart reply suggestions"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        allowAiSmartReplies: !d.allowAiSmartReplies,
                      }))
                    }
                  />
                }
              />

              <div className="py-4 space-y-3">
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Model Routing Strategy
                  </p>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Choose primary model pipeline and fallback order for AI replies.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {PROVIDER_OPTIONS.map((opt) => {
                    const active = draft.activeAiProvider === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, activeAiProvider: opt.value }))}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40'
                            : 'bg-[var(--surface-subtle)]/50 border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]'
                        }`}
                      >
                        <p className="text-xs font-semibold text-[var(--text-primary)]">{opt.label}</p>
                        <p className="text-[11px] text-[var(--text-muted)] mt-1">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <SettingRow
                title="Live Web Search Grounding"
                description="Allow FortTran AI to verify current facts and recent topics with Google Search."
                control={
                  <SwitchToggle
                    checked={draft.allowAiWebSearch}
                    label="Toggle live AI web search"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowAiWebSearch: !d.allowAiWebSearch }))
                    }
                  />
                }
              />

              <SettingRow
                title="AI Reference Images"
                description="Display verified visual reference photos inside relevant FortTran AI answers."
                control={
                  <SwitchToggle
                    checked={draft.allowAiReferenceImages}
                    label="Toggle AI reference images"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        allowAiReferenceImages: !d.allowAiReferenceImages,
                      }))
                    }
                  />
                }
              />

              <SettingRow
                title="Admin AI Operator Model"
                description="Default provider for your Admin AI Assistant (Groq and OpenRouter fall back to Gemini automatically if keys are not configured)."
                control={
                  <select
                    value={draft.adminAiPreferredProvider}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        adminAiPreferredProvider: e.target.value as AdminAiPreferredProvider,
                      }))
                    }
                    className="h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  >
                    <option value="auto">Auto (Best Available)</option>
                    <option value="gemini">Gemini (Helium / 4 Hydrogen)</option>
                    <option value="groq">Groq (Fast 120B)</option>
                    <option value="openrouter">OpenRouter (Top Free Models)</option>
                  </select>
                }
              />

              <SettingRow
                title="Default AI Response Depth"
                description="Set how brief or thorough FortTran AI answers should be across general chats."
                control={
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
                    {(
                      [
                        { id: 'concise', label: 'Concise' },
                        { id: 'balanced', label: 'Balanced' },
                        { id: 'detailed', label: 'Detailed' },
                      ] as { id: AiResponseStyle; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, aiResponseStyle: opt.id }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          draft.aiResponseStyle === opt.id
                            ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingRow
                title="Daily AI Request Limit per User"
                description="Applies to assistant chats, translations, @Forttran prompts, and smart replies."
                control={
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={draft.aiDailyLimit}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        aiDailyLimit: Math.max(1, Math.min(5000, Number(e.target.value) || 60)),
                      }))
                    }
                    className="w-28 h-10 px-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                }
              />

              <div className="py-4 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Live AI &amp; Web Search Health Check
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Verify response latency and confirm built-in web search works automatically with zero extra keys.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleTestLiveAi(false)}
                      disabled={aiTesting}
                      className="px-3.5 py-2 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--accent)]/20 disabled:opacity-50 text-xs font-semibold text-[var(--accent-text)] cursor-pointer whitespace-nowrap"
                    >
                      {aiTesting ? 'Testing...' : 'Test Live AI'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTestLiveAi(true)}
                      disabled={aiTesting}
                      className="px-3.5 py-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50 text-xs font-semibold text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                    >
                      Test Web Search
                    </button>
                  </div>
                </div>
                {aiTestResult && (
                  <p
                    className={`px-3 py-2 rounded-xl text-xs font-medium border ${
                      aiTestResult.ok
                        ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {aiTestResult.message}
                  </p>
                )}
              </div>

              {onJumpToKnowledge && (
                <div className="pt-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Company AI Knowledge Base
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Customize company-specific policies and release notes for FortTran AI.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onJumpToKnowledge}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--accent)]/20 text-xs font-semibold text-[var(--accent-text)] cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Edit Knowledge
                  </button>
                </div>
              )}
            </div>
          )}

          {section === 'safety' && (
            <div className="divide-y divide-[var(--border-hairline)]">
              <SettingRow
                title="Member Abuse Reporting"
                description="Allow users to flag spam, impersonation, or unsafe messages into the Moderation queue."
                control={
                  <SwitchToggle
                    checked={draft.allowAbuseReporting}
                    label="Toggle abuse reporting"
                    onToggle={() =>
                      setDraft((d) => ({ ...d, allowAbuseReporting: !d.allowAbuseReporting }))
                    }
                  />
                }
              />

              <SettingRow
                title="Mandatory Announcement Gate"
                description="Show active unread announcements as a full-screen dialog requiring 'I have read this'."
                control={
                  <SwitchToggle
                    checked={draft.enforceAnnouncementConfirm}
                    label="Toggle announcement read gate"
                    onToggle={() =>
                      setDraft((d) => ({
                        ...d,
                        enforceAnnouncementConfirm: !d.enforceAnnouncementConfirm,
                      }))
                    }
                  />
                }
              />
            </div>
          )}

          {section === 'email' && (
            <div className="pt-4 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">Custom Action URL</p>
                    <p className="text-xs font-mono-tabular text-[var(--text-primary)] truncate mt-0.5">
                      {actionUrl}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('action_url', actionUrl)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'action_url' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">Sender Name</p>
                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate mt-0.5">
                      {AUTH_TEMPLATE_SENDER_NAME}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('sender_name', AUTH_TEMPLATE_SENDER_NAME)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'sender_name' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">Reply-To Email</p>
                    <p className="text-xs font-mono-tabular text-[var(--text-primary)] truncate mt-0.5">
                      {AUTH_TEMPLATE_REPLY_TO}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('reply_to', AUTH_TEMPLATE_REPLY_TO)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'reply_to' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {FIREBASE_EMAIL_TEMPLATES.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/50 border border-[var(--border-hairline)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">{tpl.title}</p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(`${tpl.id}_subject`, tpl.subject)}
                          className="px-2 py-1 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[10.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === `${tpl.id}_subject` ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          Subject
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(`${tpl.id}_body`, tpl.body)}
                          className="px-2 py-1 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[10.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === `${tpl.id}_body` ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          Body
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] font-medium text-[var(--accent-text)]">
                      Subject: {tpl.subject}
                    </p>
                    <pre className="text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap font-sans leading-relaxed bg-[var(--bg-primary)] p-2.5 rounded-lg border border-[var(--border-hairline)]">
                      {tpl.body}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
