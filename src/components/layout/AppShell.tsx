import { useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, CircleDot, Info, MessageSquare, Phone, Sparkles, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { InboxFilter } from '../../types/chat';
import { OfflineIndicator } from '../PWAInstallControl';
import { NavigationRail, type WorkspaceSection } from './NavigationRail';

interface AppShellProps {
  focusMode: boolean;
  mobileShowChat: boolean;
  activeSection: WorkspaceSection;
  activeFilter: InboxFilter;
  isAiActive: boolean;
  unreadTotal: number;
  onSelectChats: (filter: InboxFilter) => void;
  onSelectUpdates: () => void;
  onSelectCalls: () => void;
  onOpenAi: () => void;
  onOpenAppearance: () => void;
  onOpenProfile: () => void;
  onOpenStarred: () => void;
  onOpenAdmin?: () => void;
  onLockScreen?: () => void;
  sidebarContent: ReactNode;
  mainContent: ReactNode;
  overlays: ReactNode;
}

export function AppShell({
  focusMode,
  mobileShowChat,
  activeSection,
  activeFilter,
  isAiActive,
  unreadTotal,
  onSelectChats,
  onSelectUpdates,
  onSelectCalls,
  onOpenAi,
  onOpenAppearance,
  onOpenProfile,
  onOpenStarred,
  onOpenAdmin,
  onLockScreen,
  sidebarContent,
  mainContent,
  overlays,
}: AppShellProps) {
  const { systemConfig } = useAuth();
  const [dismissedBanner, setDismissedBanner] = useState('');
  const bannerText = (systemConfig.globalBannerText || '').trim();
  const showBanner = Boolean(bannerText) && dismissedBanner !== bannerText;
  const bannerTone = systemConfig.globalBannerTone || 'info';
  const bannerStyles =
    bannerTone === 'warning'
      ? 'bg-amber-500/15 border-amber-500/35 text-amber-900 dark:text-amber-200'
      : bannerTone === 'success'
        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-900 dark:text-emerald-200'
        : 'bg-[var(--accent-soft)] border-[var(--accent)]/30 text-[var(--text-primary)]';

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {showBanner && (
        <div
          role="status"
          className={`px-3 sm:px-5 py-1.5 border-b text-xs font-medium flex items-center justify-between gap-2 shrink-0 ${bannerStyles}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {bannerTone === 'warning' ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            ) : bannerTone === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Info className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">{bannerText}</span>
          </div>
          <button
            type="button"
            onClick={() => setDismissedBanner(bannerText)}
            aria-label="Dismiss notice"
            className="p-0.5 rounded-md hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-hidden flex flex-col md:flex-row">
      <OfflineIndicator />

      {!focusMode && (
        <NavigationRail
          activeSection={activeSection}
          activeFilter={activeFilter}
          isAiActive={isAiActive}
          onSelectChats={onSelectChats}
          onSelectUpdates={onSelectUpdates}
          onSelectCalls={onSelectCalls}
          onOpenAi={onOpenAi}
          onOpenAppearance={onOpenAppearance}
          onOpenProfile={onOpenProfile}
          onOpenStarred={onOpenStarred}
          onOpenAdmin={onOpenAdmin}
          onLockScreen={onLockScreen}
          unreadTotal={unreadTotal}
        />
      )}

      {/* Left Sidebar Panel (30% / min 320px desktop, full screen mobile when list active) */}
      <div
        className={`${
          mobileShowChat ? 'hidden' : 'flex'
        } ${
          focusMode ? 'md:hidden' : 'md:flex'
        } w-full md:w-[30%] md:min-w-[320px] md:max-w-[400px] flex-1 md:flex-none min-h-0 md:h-full shrink-0`}
      >
        {sidebarContent}
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {!mobileShowChat && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden h-[60px] px-2 bg-[var(--surface-panel)] backdrop-blur-xl border-t border-[var(--border-hairline)] grid grid-cols-4 items-center shrink-0"
        >
          <button
            type="button"
            onClick={() => onSelectChats('all')}
            className={`relative min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              !isAiActive && activeSection === 'chats'
                ? 'text-[var(--accent-text)] font-semibold'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <div className="relative">
              <MessageSquare className="w-5 h-5" />
              {unreadTotal > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent)] text-white text-[9px] font-mono-tabular font-semibold flex items-center justify-center">
                  {unreadTotal > 99 ? '99+' : unreadTotal}
                </span>
              )}
            </div>
            <span className="text-[10.5px]">Chats</span>
          </button>

          <button
            type="button"
            onClick={onSelectUpdates}
            className={`min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              !isAiActive && activeSection === 'updates'
                ? 'text-[var(--accent-text)] font-semibold'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <CircleDot className="w-5 h-5" />
            <span className="text-[10.5px]">Updates</span>
          </button>

          <button
            type="button"
            onClick={onSelectCalls}
            className={`min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              !isAiActive && activeSection === 'calls'
                ? 'text-[var(--accent-text)] font-semibold'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Phone className="w-5 h-5" />
            <span className="text-[10.5px]">Calls</span>
          </button>

          <button
            type="button"
            onClick={onOpenAi}
            className={`min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              isAiActive
                ? 'text-[var(--accent-text)] font-semibold'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Sparkles className="w-5 h-5" />
            <span className="text-[10.5px]">FortTran AI</span>
          </button>
        </nav>
      )}

      {/* Right Active Chat / AI Stage */}
      <div
        className={`${
          mobileShowChat ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 h-full`}
      >
        {mainContent}
      </div>

      {overlays}
      </div>
    </div>
  );
}
