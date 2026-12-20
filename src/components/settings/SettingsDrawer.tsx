import { useState } from 'react';
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  KeyRound,
  Lock,
  LogOut,
  MessageSquare,
  Palette,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Avatar } from '../Avatar';
import { WhatsNewModal } from '../modals/WhatsNewModal';
import { AccountSettingsPanel } from './AccountSettingsPanel';
import { ChatPreferencesPanel } from './ChatPreferencesPanel';
import { NotificationSettingsPanel } from './NotificationSettingsPanel';
import { PrivacySettingsPanel } from './PrivacySettingsPanel';
import { ProfileSettingsPanel } from './ProfileSettingsPanel';

type SettingsSection = 'home' | 'profile' | 'account' | 'privacy' | 'chats' | 'notifications';

interface SettingsDrawerProps {
  onClose: () => void;
  onOpenAppearance: () => void;
  onOpenAdmin?: () => void;
  onLockScreen?: () => void;
}

const SECTION_TITLES: Record<SettingsSection, string> = {
  home: 'Settings',
  profile: 'Profile',
  account: 'Account',
  privacy: 'Privacy',
  chats: 'Chats',
  notifications: 'Notifications',
};

export function SettingsDrawer({
  onClose,
  onOpenAppearance,
  onOpenAdmin,
  onLockScreen,
}: SettingsDrawerProps) {
  const { profile, isAdmin, signOutUser } = useAuth();
  const [section, setSection] = useState<SettingsSection>('home');
  const [showWhatsNew, setShowWhatsNew] = useState(false);

  if (!profile) return null;

  const menuRows: {
    id: Exclude<SettingsSection, 'home' | 'profile'>;
    label: string;
    subtitle: string;
    icon: typeof KeyRound;
  }[] = [
    {
      id: 'account',
      label: 'Account',
      subtitle: 'Security notifications, E2EE keys, account info',
      icon: KeyRound,
    },
    {
      id: 'privacy',
      label: 'Privacy',
      subtitle: 'Last seen, read receipts, blocked contacts',
      icon: Lock,
    },
    {
      id: 'chats',
      label: 'Chats',
      subtitle: 'Theme, wallpapers, font size, Enter to send',
      icon: MessageSquare,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      subtitle: 'Message chimes, previews, desktop alerts',
      icon: Bell,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex justify-start">
      <div className="w-full max-w-sm h-full bg-[var(--surface-elevated)] border-r border-[var(--border-hairline)] shadow-2xl flex flex-col">
        <header className="h-[60px] px-3.5 bg-[var(--accent)] text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {section !== 'home' && (
              <button
                type="button"
                onClick={() => setSection('home')}
                aria-label="Back to settings"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <h2 className="font-display font-semibold text-base truncate">
              {SECTION_TITLES[section]}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto chat-scroll p-4">
          {section === 'home' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setSection('profile')}
                className="w-full p-3.5 rounded-2xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] flex items-center gap-3 text-left transition-colors cursor-pointer"
              >
                <Avatar name={profile.displayName} photoURL={profile.photoURL} size="lg" />
                <div className="flex-1 min-w-0">
                  <p className="font-display font-semibold text-base text-[var(--text-primary)] truncate">
                    {profile.displayName}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] truncate">
                    {profile.about || 'Hey there! I am using FortTran.'}
                  </p>
                  <p className="text-[11px] text-[var(--accent-text)] font-medium mt-0.5">
                    @{profile.handle} · Tap to edit profile
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              </button>

              <div className="rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] overflow-hidden">
                {menuRows.map((row) => {
                  const Icon = row.icon;
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => setSection(row.id)}
                      className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {row.label}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] truncate">{row.subtitle}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAppearance();
                }}
                className="w-full px-4 py-3 rounded-2xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] flex items-center justify-between text-sm font-medium text-[var(--text-primary)] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Palette className="w-4 h-4 text-[var(--accent-text)]" />
                  Themes &amp; Wallpapers
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </button>

              <button
                type="button"
                onClick={() => setShowWhatsNew(true)}
                className="w-full px-4 py-3 rounded-2xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] flex items-center justify-between text-sm font-medium text-[var(--text-primary)] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Sparkles className="w-4 h-4 text-[var(--accent-text)]" />
                  What&apos;s New &amp; Updates
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </button>

              {isAdmin && onOpenAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdmin();
                  }}
                  className="w-full px-4 py-3 rounded-2xl bg-[var(--accent-soft)] hover:bg-[var(--accent)]/20 border border-[var(--accent)]/25 flex items-center justify-between text-sm font-semibold text-[var(--accent-text)] cursor-pointer"
                >
                  <span className="flex items-center gap-3">
                    <ShieldAlert className="w-4 h-4" />
                    Admin &amp; Safety Portal
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => void signOutUser()}
                className="w-full px-4 py-3 rounded-2xl bg-red-500/10 hover:bg-red-500/15 text-sm font-semibold text-red-600 dark:text-red-400 flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </div>
          )}

          {section === 'profile' && <ProfileSettingsPanel />}
          {section === 'account' && <AccountSettingsPanel />}
          {section === 'privacy' && (
            <PrivacySettingsPanel
              onLockNow={
                onLockScreen
                  ? () => {
                      onClose();
                      onLockScreen();
                    }
                  : undefined
              }
            />
          )}
          {section === 'chats' && (
            <ChatPreferencesPanel
              onOpenAppearance={() => {
                onClose();
                onOpenAppearance();
              }}
            />
          )}
          {section === 'notifications' && <NotificationSettingsPanel />}
        </div>
      </div>
      <div className="flex-1" onClick={onClose} />
      {showWhatsNew && <WhatsNewModal onClose={() => setShowWhatsNew(false)} />}
    </div>
  );
}
