import { useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  CheckSquare,
  Download,
  Flame,
  Heart,
  Info,
  MoreVertical,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Search,
  Sparkles,
  Trash2,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ChatType } from '../../types/chat';
import { Avatar } from '../Avatar';

interface ChatHeaderProps {
  title: string;
  photoURL: string;
  chatType: ChatType;
  statusText: string;
  statusHighlighted: boolean;
  isPeerOnline: boolean;
  isVerified?: boolean;
  canCall: boolean;
  callActive: boolean;
  isMuted: boolean;
  isFavorite: boolean;
  showChatSearch: boolean;
  focusMode: boolean;
  summarizing: boolean;
  hasMessages: boolean;
  disappearingLabel?: string | null;
  adminOnlyBadge?: boolean;
  onBackMobile: () => void;
  onOpenInfo: () => void;
  onStartVoiceCall: () => void;
  onStartVideoCall: () => void;
  onToggleSearch: () => void;
  onToggleMute: () => void;
  onToggleFavorite: () => void;
  onOpenWallpaper: () => void;
  onSummarize: () => void;
  onExportTranscript: () => void;
  allowChatExport?: boolean;
  onSelectMessages?: () => void;
  onClearChat: () => void;
  onDeleteChat?: () => void;
  onToggleFocusMode: () => void;
}

export function ChatHeader({
  title,
  photoURL,
  chatType,
  statusText,
  statusHighlighted,
  isPeerOnline,
  isVerified = false,
  canCall,
  callActive,
  isMuted,
  isFavorite,
  showChatSearch,
  focusMode,
  summarizing,
  hasMessages,
  disappearingLabel = null,
  adminOnlyBadge = false,
  onBackMobile,
  onOpenInfo,
  onStartVoiceCall,
  onStartVideoCall,
  onToggleSearch,
  onToggleMute,
  onToggleFavorite,
  onOpenWallpaper,
  onSummarize,
  onExportTranscript,
  allowChatExport = true,
  onSelectMessages,
  onClearChat,
  onDeleteChat,
  onToggleFocusMode,
}: ChatHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="relative h-[60px] px-3 sm:px-5 bg-[var(--surface-panel)] backdrop-blur-xl border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0 z-20">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onBackMobile}
          aria-label="Back to chats"
          className="md:hidden w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onOpenInfo}
          className="flex items-center gap-3 min-w-0 text-left hover:opacity-90 transition-opacity cursor-pointer rounded-xl pr-2 py-1"
        >
          <Avatar
            name={title}
            photoURL={photoURL}
            type={chatType}
            size="sm"
            online={isPeerOnline}
          />
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)] truncate leading-tight flex items-center gap-1.5">
              <span className="truncate">{title}</span>
              {isVerified && (
                <BadgeCheck
                  className="w-4 h-4 text-[var(--accent-text)] shrink-0"
                  aria-label="Verified account"
                />
              )}
            </h2>
            <p
              className={`text-[12px] truncate leading-tight mt-0.5 flex items-center gap-1.5 ${
                statusHighlighted
                  ? 'text-[var(--accent-text)] font-medium'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <span className="truncate">{statusText}</span>
              {disappearingLabel && (
                <span className="inline-flex items-center gap-0.5 text-[11px] font-mono-tabular text-[var(--accent-text)] shrink-0">
                  · <Flame className="w-3 h-3" /> {disappearingLabel}
                </span>
              )}
              {adminOnlyBadge && (
                <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                  · Admins only
                </span>
              )}
            </p>
          </div>
        </button>
      </div>

      <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
        {canCall && (
          <>
            <button
              type="button"
              onClick={onStartVideoCall}
              disabled={callActive}
              title="Video call"
              aria-label="Start video call"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--accent-text)] hover:bg-[var(--accent-soft)] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Video className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={onStartVoiceCall}
              disabled={callActive}
              title="Voice call"
              aria-label="Start voice call"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--accent-text)] hover:bg-[var(--accent-soft)] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Phone className="w-[18px] h-[18px]" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onToggleSearch}
          title="Search in chat"
          aria-label="Search in chat"
          className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
            showChatSearch
              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
          }`}
        >
          <Search className="w-[18px] h-[18px]" />
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          title="Chat options"
          aria-label="Chat options"
          className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
        >
          <MoreVertical className="w-[18px] h-[18px]" />
        </button>
      </div>

      {menuOpen && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} />
          <div className="absolute right-3 top-14 z-30 w-56 py-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl text-sm">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenInfo();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Info className="w-4 h-4 text-[var(--text-muted)]" />
              {chatType === 'group' ? 'Group info' : 'Contact info'}
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenWallpaper();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Palette className="w-4 h-4 text-[var(--text-muted)]" />
              Wallpaper &amp; theme
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onToggleFavorite();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Heart className="w-4 h-4 text-[var(--text-muted)]" />
              {isFavorite ? 'Remove favorite' : 'Add to favorites'}
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onToggleMute();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              {isMuted ? (
                <Volume2 className="w-4 h-4 text-[var(--text-muted)]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[var(--text-muted)]" />
              )}
              {isMuted ? 'Unmute notifications' : 'Mute notifications'}
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onSummarize();
              }}
              disabled={summarizing || !hasMessages}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--accent-text)] hover:bg-[var(--surface-subtle)] cursor-pointer disabled:opacity-40"
            >
              <Sparkles className="w-4 h-4" />
              {summarizing ? 'Summarizing...' : 'Summarize conversation'}
            </button>

            {allowChatExport && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onExportTranscript();
                }}
                disabled={!hasMessages}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer disabled:opacity-40"
              >
                <Download className="w-4 h-4 text-[var(--text-muted)]" />
                Export chat (.txt)
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onToggleFocusMode();
              }}
              className="hidden md:flex w-full px-3.5 py-2.5 text-left items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              {focusMode ? (
                <PanelLeftOpen className="w-4 h-4 text-[var(--text-muted)]" />
              ) : (
                <PanelLeftClose className="w-4 h-4 text-[var(--text-muted)]" />
              )}
              {focusMode ? 'Show chat list' : 'Expand view'}
            </button>

            {onSelectMessages && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSelectMessages();
                }}
                disabled={!hasMessages}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer disabled:opacity-40"
              >
                <CheckSquare className="w-4 h-4 text-[var(--text-muted)]" />
                Select messages
              </button>
            )}

            <div className="my-1 border-t border-[var(--border-hairline)]" />

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onClearChat();
              }}
              disabled={!hasMessages}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-red-600 dark:text-red-400 hover:bg-[var(--surface-subtle)] cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-4 h-4" />
              Clear chat
            </button>

            {onDeleteChat && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDeleteChat();
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Delete chat
              </button>
            )}
          </div>
        </>
      )}
    </header>
  );
}
