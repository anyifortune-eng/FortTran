import {
  Archive,
  CircleDot,
  Lock,
  MessageSquare,
  Palette,
  Phone,
  Settings,
  ShieldAlert,
  Sparkles,
  Star,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { FortTranLogo } from '../common/FortTranLogo';
import type { InboxFilter } from '../../types/chat';
import { Avatar } from '../Avatar';

export type WorkspaceSection = 'chats' | 'updates' | 'calls';

interface NavigationRailProps {
  activeSection: WorkspaceSection;
  activeFilter: InboxFilter;
  isAiActive: boolean;
  onSelectChats: (filter: InboxFilter) => void;
  onSelectUpdates: () => void;
  onSelectCalls: () => void;
  onOpenAi: () => void;
  onOpenAppearance: () => void;
  onOpenProfile: () => void;
  onOpenStarred: () => void;
  onOpenAdmin?: () => void;
  onLockScreen?: () => void;
  unreadTotal: number;
}

export function NavigationRail({
  activeSection,
  activeFilter,
  isAiActive,
  onSelectChats,
  onSelectUpdates,
  onSelectCalls,
  onOpenAi,
  onOpenAppearance,
  onOpenProfile,
  onOpenStarred,
  onOpenAdmin,
  onLockScreen,
  unreadTotal,
}: NavigationRailProps) {
  const { profile, isAdmin } = useAuth();

  return (
    <aside
      aria-label="Primary workspace navigation"
      className="hidden md:flex flex-col items-center justify-between w-[62px] shrink-0 bg-[var(--surface-rail)] border-r border-[var(--border-hairline)] py-3 select-none"
    >
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => onSelectChats('all')}
          title="FortTran"
          aria-label="FortTran Home"
          className="w-10 h-10 mb-1.5 rounded-xl overflow-hidden shadow-xs hover:opacity-90 transition-opacity cursor-pointer flex items-center justify-center bg-[var(--surface-elevated)] border border-[var(--border-hairline)]"
        >
          <FortTranLogo size={28} />
        </button>

        <button
          type="button"
          onClick={() => onSelectChats('all')}
          title="Chats"
          aria-label="Chats"
          className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            !isAiActive && activeSection === 'chats' && activeFilter !== 'archived'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
          }`}
        >
          <MessageSquare className="w-5 h-5" />
          {unreadTotal > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#111827] dark:bg-white text-white dark:text-[#111827] text-[10px] font-mono-tabular font-semibold flex items-center justify-center shadow-xs">
              {unreadTotal > 99 ? '99+' : unreadTotal}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onSelectUpdates}
          title="Updates & Status"
          aria-label="Updates & Status"
          className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            !isAiActive && activeSection === 'updates'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
          }`}
        >
          <CircleDot className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onSelectCalls}
          title="Calls"
          aria-label="Calls history"
          className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            !isAiActive && activeSection === 'calls'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Phone className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onOpenAi}
          title="FortTran AI"
          aria-label="FortTran AI Assistant"
          className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            isAiActive
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--accent-text)] hover:bg-[var(--accent-soft)]'
          }`}
        >
          <Sparkles className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => onSelectChats(activeFilter === 'archived' ? 'all' : 'archived')}
          title="Archived chats"
          aria-label="Archived chats"
          className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            !isAiActive && activeSection === 'chats' && activeFilter === 'archived'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Archive className="w-5 h-5" />
        </button>
      </div>

      <div className="flex flex-col items-center gap-2">
        {isAdmin && onOpenAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            title="Admin & Safety Portal"
            aria-label="Admin and Safety Portal"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--accent-text)] bg-[var(--accent-soft)] hover:opacity-85 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <ShieldAlert className="w-5 h-5" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenStarred}
          title="Starred messages"
          aria-label="Starred messages"
          className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <Star className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onOpenAppearance}
          title="Themes & Chat Wallpapers"
          aria-label="Themes and Chat Wallpapers"
          className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <Palette className="w-5 h-5" />
        </button>

        {onLockScreen && (
          <button
            type="button"
            onClick={onLockScreen}
            title="Lock screen (Alt + L)"
            aria-label="Lock screen"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <Lock className="w-5 h-5" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenProfile}
          title="Settings"
          aria-label="Settings"
          className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <Settings className="w-5 h-5" />
        </button>

        {profile && (
          <button
            type="button"
            onClick={onOpenProfile}
            title={`${profile.displayName} (@${profile.handle})`}
            aria-label="Open profile and settings"
            className="w-11 h-11 rounded-full flex items-center justify-center hover:ring-2 hover:ring-[var(--accent)] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <Avatar name={profile.displayName} photoURL={profile.photoURL} size="sm" />
          </button>
        )}
      </div>
    </aside>
  );
}
