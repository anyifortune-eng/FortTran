import { memo } from 'react';
import {
  Archive,
  Camera,
  CheckCheck,
  Heart,
  MailCheck,
  Mic,
  MoreVertical,
  Phone,
  Pin,
  Trash2,
  VolumeX,
} from 'lucide-react';
import { formatInboxTime } from '../../lib/formatTime';
import { isLegacyEncryptedPlaceholder } from '../../lib/legacyPlaceholder';
import { safeGetStorage } from '../../lib/safeStorage';
import { markChatAsUnread, updateInboxFlags } from '../../services/chatService';
import type { InboxItem } from '../../types/chat';
import { Avatar } from '../Avatar';

interface ChatListItemProps {
  item: InboxItem;
  currentUid: string;
  isSelected: boolean;
  isFavorite: boolean;
  menuOpen: boolean;
  canPinMore?: boolean;
  onPinLimitReached?: () => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onSelect: () => void;
  onToggleFavorite: () => void;
  onRequestDelete?: () => void;
}

export const ChatListItem = memo(function ChatListItem({
  item,
  currentUid,
  isSelected,
  isFavorite,
  menuOpen,
  canPinMore = true,
  onPinLimitReached,
  onToggleMenu,
  onCloseMenu,
  onSelect,
  onToggleFavorite,
  onRequestDelete,
}: ChatListItemProps) {
  const isSentByMe = item.lastMessageSenderId === currentUid;
  const displayTitle = item.type === 'self' ? `${item.title} (You)` : item.title;
  const savedDraft = (safeGetStorage(`fortran_draft_${currentUid}_${item.chatId}`) ?? '').trim();
  const cleanLastMessageText = isLegacyEncryptedPlaceholder(item.lastMessageText)
    ? item.lastMessageType === 'image'
      ? 'Photo'
      : item.lastMessageType === 'audio'
        ? 'Voice note'
        : item.lastMessageType === 'poll'
          ? 'Poll'
          : 'Tap to open chat'
    : item.lastMessageText;

  return (
    <li className="relative group">
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          onCloseMenu();
          onSelect();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect();
          }
        }}
        className={`w-full min-h-[66px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
          isSelected ? 'bg-[var(--surface-selected)]' : 'hover:bg-[var(--surface-subtle)]'
        }`}
      >
        <Avatar name={item.title} photoURL={item.photoURL} type={item.type} size="md" />

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <span className="text-[14.5px] font-semibold text-[var(--text-primary)] truncate">
              {displayTitle}
            </span>
            <span
              className={`text-[11px] font-mono-tabular shrink-0 ${
                item.unreadCount > 0
                  ? 'text-[var(--accent-text)] font-semibold'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {formatInboxTime(item.lastMessageAt)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 min-w-0 text-[13px] text-[var(--text-secondary)]">
              {savedDraft ? (
                <span className="truncate">
                  <span className="font-semibold text-[var(--accent-text)]">Draft: </span>
                  {savedDraft}
                </span>
              ) : (
                <>
                  {isSentByMe &&
                    item.lastMessageType !== 'system' &&
                    item.lastMessageType !== 'call' && (
                      <CheckCheck className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                    )}
                  {item.lastMessageType === 'image' && (
                    <Camera className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  )}
                  {item.lastMessageType === 'audio' && (
                    <Mic className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  )}
                  {item.lastMessageType === 'call' && (
                    <Phone className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  )}
                  <span className="truncate">
                    {item.type === 'group' &&
                    item.lastMessageType !== 'system' &&
                    item.lastMessageSenderName
                      ? `${item.lastMessageSenderName}: ${cleanLastMessageText}`
                      : cleanLastMessageText}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isFavorite && (
                <Heart
                  className="w-3.5 h-3.5 text-[var(--accent-text)] fill-current"
                  aria-label="Favorite"
                />
              )}
              {item.isMuted && (
                <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-label="Muted" />
              )}
              {item.isPinned && (
                <Pin className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-label="Pinned" />
              )}
              {item.unreadCount > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--accent)] text-white text-[11px] font-mono-tabular font-semibold flex items-center justify-center">
                  {item.unreadCount > 99 ? '99+' : item.unreadCount}
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          aria-label={`Chat options for ${item.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleMenu();
          }}
          className="md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>

      {menuOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-4 top-12 z-30 w-48 py-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl text-sm"
        >
          <button
            type="button"
            onClick={() => {
              onCloseMenu();
              onToggleFavorite();
            }}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Heart className="w-4 h-4 text-[var(--text-muted)]" />
            {isFavorite ? 'Remove favorite' : 'Add to favorites'}
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseMenu();
              if (!item.isPinned && !canPinMore) {
                onPinLimitReached?.();
                return;
              }
              void updateInboxFlags(currentUid, item.chatId, { isPinned: !item.isPinned });
            }}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Pin className="w-4 h-4 text-[var(--text-muted)]" />
            {item.isPinned ? 'Unpin chat' : 'Pin chat'}
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseMenu();
              void updateInboxFlags(currentUid, item.chatId, { isMuted: !item.isMuted });
            }}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <VolumeX className="w-4 h-4 text-[var(--text-muted)]" />
            {item.isMuted ? 'Unmute' : 'Mute'}
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseMenu();
              void markChatAsUnread(currentUid, item.chatId);
            }}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <MailCheck className="w-4 h-4 text-[var(--text-muted)]" />
            Mark unread
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseMenu();
              void updateInboxFlags(currentUid, item.chatId, { isArchived: !item.isArchived });
            }}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Archive className="w-4 h-4 text-[var(--text-muted)]" />
            {item.isArchived ? 'Unarchive chat' : 'Archive chat'}
          </button>
          {onRequestDelete && (
            <>
              <div className="my-1 border-t border-[var(--border-hairline)]" />
              <button
                type="button"
                onClick={() => {
                  onCloseMenu();
                  onRequestDelete();
                }}
                className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Delete chat
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
});
