import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Download,
  LayoutDashboard,
  Megaphone,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { CallDiagnosticsModal } from '../calls/CallDiagnosticsModal';
import { FortTranLogo } from '../common/FortTranLogo';
import {
  fetchAdminAuditLogs,
  fetchAdminReports,
  fetchAdminUsers,
  fetchAiKnowledgeOnce,
  fetchAllAnnouncements,
  type AdminUserRecord,
} from '../../services/adminAndReportService';
import type { AdminTabId } from '../../services/adminAiService';
import type { AbuseReport, AdminAuditLog, SystemAnnouncement } from '../../types/chat';
import { AdminAiAssistant } from './AdminAiAssistant';
import { AdminOverview } from './AdminOverview';
import { AdminRouteGuard } from './AdminRouteGuard';
import { AiKnowledgeEditor } from './AiKnowledgeEditor';
import { AppConfigController } from './AppConfigController';
import { BroadcastAnnouncements } from './BroadcastAnnouncements';
import { LegalMetadataExport } from './LegalMetadataExport';
import { ModerationQueue } from './ModerationQueue';
import { UserManagementTable } from './UserManagementTable';

interface AdminDashboardProps {
  onBackToChats: () => void;
}

export function AdminDashboard({ onBackToChats }: AdminDashboardProps) {
  const { user, isAdmin, isPrimaryAdmin, systemConfig } = useAuth();
  const [tab, setTab] = useState<AdminTabId>('overview');
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [reports, setReports] = useState<AbuseReport[]>([]);
  const [announcements, setAnnouncements] = useState<SystemAnnouncement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [aiKnowledge, setAiKnowledge] = useState('');

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [u, r, a, logs, knowledge] = await Promise.all([
        fetchAdminUsers(100),
        fetchAdminReports(80),
        fetchAllAnnouncements(30),
        fetchAdminAuditLogs(80),
        fetchAiKnowledgeOnce(),
      ]);
      setUsers(u);
      setReports(r);
      setAnnouncements(a);
      setAuditLogs(logs);
      setAiKnowledge(knowledge.content || '');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const [showCallDiagnostics, setShowCallDiagnostics] = useState(false);

  const openReportCount = reports.filter((r) => r.status === 'open').length;

  const commandTabs: { id: AdminTabId; label: string; icon: typeof LayoutDashboard; highlight?: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'ai_assistant', label: 'AI Assistant', icon: Bot, highlight: true },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
  ];

  const controlTabs: { id: AdminTabId; label: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    {
      id: 'controls',
      label: systemConfig.maintenanceMode ? 'Settings (Maint.)' : 'Settings',
      icon: SlidersHorizontal,
    },
    { id: 'knowledge', label: 'AI Knowledge', icon: BookOpen },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'moderation', label: 'Moderation', icon: ShieldAlert, badge: openReportCount },
    { id: 'compliance', label: 'Compliance', icon: Download },
  ];

  const activeBanner = Boolean((systemConfig.globalBannerText || '').trim());

  return (
    <AdminRouteGuard onBackToChats={onBackToChats}>
      <div className="relative h-dvh w-screen overflow-hidden flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <header className="h-[64px] px-4 sm:px-6 bg-[var(--surface-elevated)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToChats}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] text-xs font-medium text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back to Chats</span>
          </button>
          <div className="shrink-0">
            <FortTranLogo size={28} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg truncate">
                {systemConfig.platformName || 'FortTran'} Admin Portal
              </h1>
              {systemConfig.maintenanceMode && (
                <span className="hidden md:inline-flex px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold shrink-0">
                  Maintenance
                </span>
              )}
              {systemConfig.readOnlyMode && (
                <span className="hidden md:inline-flex px-2 py-0.5 rounded-md bg-red-500/15 text-red-700 dark:text-red-300 text-[10px] font-semibold shrink-0">
                  Read-Only
                </span>
              )}
              {activeBanner && (
                <span className="hidden md:inline-flex px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-text)] text-[10px] font-semibold shrink-0">
                  Banner Live
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {user?.email || 'Verified Admin'} ({isPrimaryAdmin ? 'Primary Admin' : 'Second Admin'}) · {users.length} users · {openReportCount} open reports
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--accent)]/20 text-xs font-semibold text-[var(--accent-text)] cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </header>

      <div className="px-4 sm:px-6 py-2 bg-[var(--surface-panel)] border-b border-[var(--border-hairline)] flex items-center gap-3 overflow-x-auto shrink-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] px-1 hidden lg:inline">
            Command
          </span>
          {commandTabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : t.highlight
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] hover:bg-[var(--accent)]/20'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="h-5 w-px bg-[var(--border-hairline)] shrink-0" />

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] px-1 hidden lg:inline">
            Controls
          </span>
          {controlTabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {typeof t.badge === 'number' && t.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-tabular ${
                      active ? 'bg-white/25 text-white' : 'bg-red-500/15 text-red-600 dark:text-red-400'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <main className="flex-1 overflow-y-auto chat-scroll p-4 sm:p-6">
        <div className="max-w-6xl mx-auto">
          {loading && users.length === 0 && tab !== 'ai_assistant' ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs text-[var(--text-muted)]">
              <div className="w-7 h-7 rounded-full border-2 border-[var(--accent)]/30 border-t-[var(--accent)] animate-spin" />
              <span>Loading moderation &amp; user telemetry...</span>
            </div>
          ) : (
            <>
              {tab === 'overview' && (
                <AdminOverview
                  users={users}
                  reports={reports}
                  announcements={announcements}
                  auditLogs={auditLogs}
                  onUpdated={loadAll}
                  onJumpToSettings={() => setTab('controls')}
                />
              )}
              {tab === 'ai_assistant' && (
                <AdminAiAssistant
                  users={users}
                  reports={reports}
                  announcements={announcements}
                  auditLogs={auditLogs}
                  systemConfig={systemConfig}
                  aiKnowledge={aiKnowledge}
                  onRefresh={loadAll}
                  onNavigateTab={(nextTab) => setTab(nextTab)}
                />
              )}
              {tab === 'controls' && (
                <AppConfigController
                  onUpdated={loadAll}
                  onJumpToKnowledge={() => setTab('knowledge')}
                  onOpenCallDiagnostics={() => setShowCallDiagnostics(true)}
                />
              )}
              {tab === 'knowledge' && <AiKnowledgeEditor onUpdated={loadAll} />}
              {tab === 'users' && (
                <UserManagementTable users={users} onUpdated={loadAll} />
              )}
              {tab === 'moderation' && (
                <ModerationQueue reports={reports} onUpdated={loadAll} />
              )}
              {tab === 'announcements' && (
                <BroadcastAnnouncements
                  announcements={announcements}
                  onUpdated={loadAll}
                />
              )}
              {tab === 'compliance' && (
                <LegalMetadataExport users={users} onExported={loadAll} />
              )}
            </>
          )}
        </div>
      </main>

      {tab !== 'ai_assistant' && (
        <button
          type="button"
          onClick={() => setTab('ai_assistant')}
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs sm:text-sm font-semibold shadow-lg cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          <Bot className="w-4 h-4" />
          <span>Ask Admin AI</span>
        </button>
      )}

      {showCallDiagnostics && (
        <CallDiagnosticsModal onClose={() => setShowCallDiagnostics(false)} />
      )}
    </div>
    </AdminRouteGuard>
  );
}
