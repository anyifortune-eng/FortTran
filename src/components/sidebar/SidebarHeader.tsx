import { useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Check,
  CheckCheck,
  Command,
  Download,
  Link2,
  Lock,
  MessageSquarePlus,
  Moon,
  MoreVertical,
  Palette,
  Settings,
  ShieldAlert,
  Star,
  Sun,
  UsersRound,
} from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext';
import { useAuth } from '../../context/AuthContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { buildInviteUrl } from '../../lib/inviteUrl';
import type { InboxFilter } from '../../types/chat';

interface SidebarHeaderProps {
  filter: InboxFilter;
  archivedCount: number;
  unreadCount?: number;
  onChangeFilter: (filter: InboxFilter) => void;
  onMarkAllRead?: () => void;
  onOpenNewChat: () => void;
  onOpenNewGroup: () => void;
  onOpenStarred: () => void;
  onOpenAppearance: () => void;
  onOpenProfile: () => void;
  onOpenCommandPalette: () => void;
  onOpenAdmin?: () => void;
  onLockScreen?: () => void;
}

export function SidebarHeader({
  filter,
  archivedCount,
  unreadCount = 0,
  onChangeFilter,
  onMarkAllRead,
  onOpenNewChat,
  onOpenNewGroup,
  onOpenStarred,
  onOpenAppearance,
  onOpenProfile,
  onOpenCommandPalette,
  onOpenAdmin,
  onLockScreen,
}: SidebarHeaderProps) {
  const { profile, isAdmin, systemConfig } = useAuth();
  const { isDarkTheme, toggleLightDark } = useAppearance();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const handleCopyInvite = async () => {
    if (!profile) return;
    const url = buildInviteUrl(profile.handle);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => {
        setCopiedInvite(false);
        setMenuOpen(false);
      }, 1400);
    } catch {
      setMenuOpen(false);
      if (typeof navigator.share === 'function') {
        await navigator
          .share({
            title: `Chat with ${profile.displayName} on FortTran`,
            text: `Message me on FortTran (@${profile.handle})`,
            url,
          })
          .catch(() => {});
      }
    }
  };

  return (
    <header className="relative h-[60px] px-4 flex items-center justify-between gap-3 shrink-0 bg-[var(--bg-sidebar)]">
      <div className="flex items-center gap-2 min-w-0">
        {filter === 'archived' && (
          <button
            type="button"
            onClick={() => onChangeFilter('all')}
            aria-label="Back to all chats"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)] truncate">
          {filter === 'archived' ? 'Archived' : 'FortTran'}
        </h1>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onOpenNewChat}
          title="New chat"
          aria-label="Start new chat"
          className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <MessageSquarePlus className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          title="Menu"
          aria-label="Workspace menu"
          className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <MoreVertical className="w-5 h-5" />
        </button>
      </div>

      {menuOpen && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} />
          <div className="absolute right-3 top-14 z-30 w-60 py-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl text-sm">
            {systemConfig.allowGroupCreation && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenNewGroup();
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <UsersRound className="w-4 h-4 text-[var(--text-muted)]" />
                New group
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenStarred();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Star className="w-4 h-4 text-[var(--text-muted)]" />
              Starred messages
            </button>
            {unreadCount > 0 && onMarkAllRead && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onMarkAllRead();
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <CheckCheck className="w-4 h-4 text-[var(--accent-text)]" />
                  Mark all as read
                </span>
                <span className="text-xs font-mono-tabular text-[var(--accent-text)] font-medium">
                  {unreadCount}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onChangeFilter(filter === 'archived' ? 'all' : 'archived');
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Archive className="w-4 h-4 text-[var(--text-muted)]" />
                {filter === 'archived' ? 'All chats' : 'Archived'}
              </span>
              {archivedCount > 0 && filter !== 'archived' && (
                <span className="text-xs font-mono-tabular text-[var(--accent-text)] font-medium">
                  {archivedCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenAppearance();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Palette className="w-4 h-4 text-[var(--text-muted)]" />
              Themes &amp; wallpapers
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenProfile();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[var(--text-muted)]" />
              Settings
            </button>
            {isAdmin && onOpenAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAdmin();
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--accent-text)] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4" />
                Admin portal
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenCommandPalette();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Command className="w-4 h-4 text-[var(--text-muted)]" />
                Quick switcher
              </span>
              <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">⌘K</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--accent-text)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              {copiedInvite ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
              {copiedInvite ? 'Invite link copied!' : 'Invite friends'}
            </button>

            {onLockScreen && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onLockScreen();
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Lock className="w-4 h-4 text-[var(--text-muted)]" />
                  Lock screen
                </span>
                <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">Alt+L</span>
              </button>
            )}

            <div className="my-1 border-t border-[var(--border-hairline)]" />

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                toggleLightDark();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              {isDarkTheme ? (
                <Sun className="w-4 h-4 text-[var(--text-muted)]" />
              ) : (
                <Moon className="w-4 h-4 text-[var(--text-muted)]" />
              )}
              {isDarkTheme ? 'Switch to light theme' : 'Switch to dark theme'}
            </button>

            {isInstallable && !isInstalled && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void install();
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--accent-text)] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Install FortTran app
              </button>
            )}
          </div>
        </>
      )}
    </header>
  );
}
