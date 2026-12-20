import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  Bot,
  History,
  Lock,
  Megaphone,
  Search,
  ShieldBan,
  SlidersHorizontal,
  UserPlus,
  Users,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatLastSeen, isUserTrulyOnline } from '../../lib/formatTime';
import {
  adminUpdateSystemConfig,
  type AdminUserRecord,
} from '../../services/adminAndReportService';
import type {
  AbuseReport,
  AdminAuditLog,
  SystemAnnouncement,
  SystemConfig,
} from '../../types/chat';

interface AdminOverviewProps {
  users: AdminUserRecord[];
  reports: AbuseReport[];
  announcements: SystemAnnouncement[];
  auditLogs: AdminAuditLog[];
  onUpdated?: () => Promise<void>;
  onJumpToSettings?: () => void;
}

type QuickBooleanKey =
  | 'maintenanceMode'
  | 'readOnlyMode'
  | 'allowSignups'
  | 'allowAiAssistant';

export function AdminOverview({
  users,
  reports,
  announcements,
  auditLogs,
  onUpdated,
  onJumpToSettings,
}: AdminOverviewProps) {
  const { user, profile, systemConfig } = useAuth();
  const [logSearch, setLogSearch] = useState('');
  const [busyKey, setBusyKey] = useState<QuickBooleanKey | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);

  const handleQuickToggle = async (key: QuickBooleanKey) => {
    if (!user || !profile || busyKey) return;
    setBusyKey(key);
    setQuickError(null);
    try {
      const editable: Omit<SystemConfig, 'updatedBy' | 'updatedAt'> = {
        maintenanceMode: systemConfig.maintenanceMode,
        maintenanceMessage: systemConfig.maintenanceMessage,
        allowSignups: systemConfig.allowSignups,
        allowCalls: systemConfig.allowCalls,
        allowMediaUploads: systemConfig.allowMediaUploads,
        allowAiAssistant: systemConfig.allowAiAssistant,
        activeAiProvider: systemConfig.activeAiProvider,
        aiDailyLimit: systemConfig.aiDailyLimit,
        platformName: systemConfig.platformName,
        companyTagline: systemConfig.companyTagline,
        supportEmail: systemConfig.supportEmail,
        showWelcomeAdModal: systemConfig.showWelcomeAdModal,
        allowGuestAccess: systemConfig.allowGuestAccess,
        requireVerifiedEmailForChat: systemConfig.requireVerifiedEmailForChat,
        enforceAnnouncementConfirm: systemConfig.enforceAnnouncementConfirm,
        allowScreenShare: systemConfig.allowScreenShare,
        callMaxVideoKbps: systemConfig.callMaxVideoKbps,
        callRingTimeoutSec: systemConfig.callRingTimeoutSec,
        allowStatusUpdates: systemConfig.allowStatusUpdates,
        statusExpiryHours: systemConfig.statusExpiryHours,
        maxGroupSize: systemConfig.maxGroupSize,
        allowDisappearingMessages: systemConfig.allowDisappearingMessages,
        maxVoiceNoteSec: systemConfig.maxVoiceNoteSec,
        maxDocumentKb: systemConfig.maxDocumentKb,
        allowAiInChatRead: systemConfig.allowAiInChatRead,
        allowAbuseReporting: systemConfig.allowAbuseReporting,
        playStartupSound: systemConfig.playStartupSound,
        allowPolls: systemConfig.allowPolls,
        allowMessageEditing: systemConfig.allowMessageEditing,
        allowMessageDeletion: systemConfig.allowMessageDeletion,
        maxPinnedChats: systemConfig.maxPinnedChats,
        allowAiWebSearch: systemConfig.allowAiWebSearch,
        aiResponseStyle: systemConfig.aiResponseStyle,
        allowVoiceNotes: systemConfig.allowVoiceNotes,
        allowForwarding: systemConfig.allowForwarding,
        allowReactions: systemConfig.allowReactions,
        allowGroupCreation: systemConfig.allowGroupCreation,
        allowAiSmartReplies: systemConfig.allowAiSmartReplies,
        maxPollOptions: systemConfig.maxPollOptions,
        defaultDisappearingTimerSec: systemConfig.defaultDisappearingTimerSec,
        readOnlyMode: systemConfig.readOnlyMode,
        adminAiPreferredProvider: systemConfig.adminAiPreferredProvider,
        allowAiReferenceImages: systemConfig.allowAiReferenceImages,
        allowLinkPreviews: systemConfig.allowLinkPreviews,
        showTypingIndicators: systemConfig.showTypingIndicators,
        showReadReceiptsGlobal: systemConfig.showReadReceiptsGlobal,
        allowUserProfileEditing: systemConfig.allowUserProfileEditing,
        maxMessageLength: systemConfig.maxMessageLength,
        slowModeSec: systemConfig.slowModeSec,
        autoArchiveInactiveDays: systemConfig.autoArchiveInactiveDays,
        globalBannerText: systemConfig.globalBannerText,
        globalBannerTone: systemConfig.globalBannerTone,
        allowChatExport: systemConfig.allowChatExport,
        allowQuickReplies: systemConfig.allowQuickReplies,
        allowVoiceNoteAutoPlay: systemConfig.allowVoiceNoteAutoPlay,
        maxQuickReplies: systemConfig.maxQuickReplies,
        [key]: !systemConfig[key],
      };
      await adminUpdateSystemConfig({
        adminUid: user.uid,
        adminEmail: user.email || profile.handle,
        config: editable,
      });
      if (onUpdated) await onUpdated();
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Unable to update control toggle.');
    } finally {
      setBusyKey(null);
    }
  };

  const suspendedCount = users.filter(
    (u) =>
      u.publicProfile.accountStatus === 'suspended' || u.privateUser?.accountStatus === 'suspended',
  ).length;
  const onlineNowCount = users.filter((u) => isUserTrulyOnline(u.publicProfile)).length;
  const verifiedCount = users.filter((u) => u.publicProfile.isVerified).length;
  const openReportsCount = reports.filter((r) => r.status === 'open').length;
  const activeAnnouncementsCount = announcements.filter((a) => a.active).length;

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.adminEmail.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.targetUid.toLowerCase().includes(q),
    );
  }, [auditLogs, logSearch]);

  const cards = [
    {
      label: 'Total Registered Users',
      value: users.length,
      icon: Users,
      tone: 'text-[var(--accent-text)] bg-[var(--accent-soft)]',
    },
    {
      label: 'Online Right Now',
      value: onlineNowCount,
      icon: Activity,
      tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15',
    },
    {
      label: 'Verified Accounts',
      value: verifiedCount,
      icon: BadgeCheck,
      tone: 'text-[var(--accent-text)] bg-[var(--accent-soft)]',
    },
    {
      label: 'Open Abuse Reports',
      value: openReportsCount,
      icon: AlertTriangle,
      tone: 'text-amber-600 dark:text-amber-400 bg-amber-500/15',
    },
    {
      label: 'Suspended Accounts',
      value: suspendedCount,
      icon: ShieldBan,
      tone: 'text-red-600 dark:text-red-400 bg-red-500/15',
    },
    {
      label: 'Active Announcements',
      value: activeAnnouncementsCount,
      icon: Megaphone,
      tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15',
    },
    {
      label: 'Audit Actions Logged',
      value: auditLogs.length,
      icon: History,
      tone: 'text-[var(--text-secondary)] bg-[var(--surface-subtle)]',
    },
  ];

  const quickSwitches: {
    key: QuickBooleanKey;
    label: string;
    subtitle: string;
    icon: typeof Wrench;
    active: boolean;
    invertAlert?: boolean;
  }[] = [
    {
      key: 'maintenanceMode',
      label: 'Maintenance Mode',
      subtitle: systemConfig.maintenanceMode ? 'Paused for non-admins' : 'Normal live access',
      icon: Wrench,
      active: systemConfig.maintenanceMode,
      invertAlert: true,
    },
    {
      key: 'readOnlyMode',
      label: 'Read-Only Workspace',
      subtitle: systemConfig.readOnlyMode ? 'Member sending locked' : 'Members can send freely',
      icon: Lock,
      active: systemConfig.readOnlyMode,
      invertAlert: true,
    },
    {
      key: 'allowSignups',
      label: 'New Registrations',
      subtitle: systemConfig.allowSignups ? 'Signups open' : 'Signups closed',
      icon: UserPlus,
      active: systemConfig.allowSignups,
    },
    {
      key: 'allowAiAssistant',
      label: 'FortTran AI',
      subtitle: systemConfig.allowAiAssistant ? 'Assistant active' : 'Assistant disabled',
      icon: Bot,
      active: systemConfig.allowAiAssistant,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-sm text-[var(--text-primary)]">
              Quick Executive Controls
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Instant platform-wide switches published directly to live configuration.
            </p>
          </div>
          {onJumpToSettings && (
            <button
              type="button"
              onClick={onJumpToSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              All 40+ Settings
            </button>
          )}
        </div>

        {quickError && (
          <p className="text-xs text-red-600 dark:text-red-400">{quickError}</p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {quickSwitches.map((item) => {
            const Icon = item.icon;
            const isBusy = busyKey === item.key;
            const pillTone = item.invertAlert
              ? item.active
                ? 'bg-amber-600 text-white'
                : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
              : item.active
                ? 'bg-emerald-600 text-white'
                : 'bg-red-500/15 text-red-700 dark:text-red-300';
            return (
              <button
                key={item.key}
                type="button"
                role="switch"
                aria-checked={item.active}
                disabled={isBusy}
                onClick={() => void handleQuickToggle(item.key)}
                className="p-3.5 rounded-xl bg-[var(--bg-primary)]/70 hover:bg-[var(--surface-subtle)]/80 border border-[var(--border-hairline)] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors disabled:opacity-60"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[var(--surface-subtle)] flex items-center justify-center shrink-0 text-[var(--text-primary)]">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {item.label}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {isBusy ? 'Updating...' : item.subtitle}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold shrink-0 whitespace-nowrap ${pillTone}`}
                >
                  {item.active ? 'ON' : 'OFF'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="p-4 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xs flex items-center gap-3.5"
            >
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.tone}`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <p className="text-2xl font-display font-bold text-[var(--text-primary)] font-mono-tabular">
                  {card.value}
                </p>
                <p className="text-xs text-[var(--text-muted)]">{card.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
              Immutable Admin Audit Trail
            </h3>
            <span className="text-xs font-mono-tabular text-[var(--text-muted)]">
              ({filteredLogs.length})
            </span>
          </div>

          <div className="relative flex items-center w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter audit logs..."
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <p className="p-6 text-xs text-[var(--text-muted)] text-center">
            {logSearch ? 'No audit entries match that filter.' : 'No administrative actions recorded yet.'}
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] max-h-[400px] overflow-y-auto chat-scroll">
            {filteredLogs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-text)] font-mono-tabular font-semibold">
                      {log.action}
                    </span>
                    <span className="text-[var(--text-primary)] font-medium">{log.adminEmail}</span>
                    {log.targetUid && (
                      <span className="font-mono-tabular text-[var(--text-muted)]">
                        → {log.targetUid.slice(0, 12)}...
                      </span>
                    )}
                  </div>
                  <p className="text-[var(--text-secondary)] mt-1">{log.details}</p>
                </div>
                <span className="text-[11px] font-mono-tabular text-[var(--text-muted)] shrink-0">
                  {log.createdAt ? formatLastSeen(log.createdAt) : 'just now'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

