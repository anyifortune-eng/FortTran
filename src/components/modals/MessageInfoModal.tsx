import { CheckCheck, Clock, Flame, Info, Pencil, Smile, Star, X } from 'lucide-react';
import { formatLastSeen, formatMessageTime } from '../../lib/formatTime';
import { stripLegacyPlaceholder } from '../../lib/legacyPlaceholder';
import type { ChatMember, ChatMessage, ChatType } from '../../types/chat';
import { Avatar } from '../Avatar';

interface MessageInfoModalProps {
  message: ChatMessage;
  chatType: ChatType;
  members: ChatMember[];
  currentUid: string;
  onClose: () => void;
}

function formatExpiryRemaining(expiresAtMs: number): string {
  const diff = expiresAtMs - Date.now();
  if (diff <= 0) return 'Expiring soon';
  const hours = Math.floor(diff / (60 * 60 * 1000));
  if (hours >= 24) {
    const days = Math.ceil(hours / 24);
    return `Disappears in ${days}d`;
  }
  if (hours >= 1) return `Disappears in ${hours}h`;
  const mins = Math.max(1, Math.ceil(diff / 60_000));
  return `Disappears in ${mins}m`;
}

export function MessageInfoModal({
  message,
  chatType,
  members,
  currentUid,
  onClose,
}: MessageInfoModalProps) {
  const msgMs = message.createdAt?.toMillis() ?? Date.now();
  const otherMembers = members.filter((m) => m.uid !== message.senderId && m.uid !== currentUid);
  const readByMembers = otherMembers.filter((m) => (m.lastReadAt?.toMillis() ?? 0) >= msgMs);
  const pendingMembers = otherMembers.filter((m) => (m.lastReadAt?.toMillis() ?? 0) < msgMs);
  const reactionsList = Object.entries(message.reactions || {}).map(([uid, emoji]) => {
    const member = members.find((m) => m.uid === uid);
    return {
      uid,
      name: uid === currentUid ? 'You' : member?.displayName || 'Member',
      photoURL: member?.photoURL || '',
      emoji,
    };
  });

  const cleanText = stripLegacyPlaceholder(message.text);
  const previewText =
    message.isDeleted
      ? 'This message was deleted'
      : message.type === 'poll'
        ? `Poll: ${message.pollQuestion}`
        : message.type === 'image'
          ? cleanText || 'Shared photo'
          : message.type === 'audio'
            ? 'Voice note'
            : cleanText || (message.mediaUrl ? 'Attached document' : 'Message');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[var(--surface-elevated)] border border-[var(--border-hairline)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]"
      >
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[var(--accent-text)]" />
            <h3 className="font-display font-semibold text-base text-[var(--text-primary)]">
              Message info
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close message info"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto chat-scroll space-y-5">
          <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--accent-text)]">{message.senderName}</span>
              <span className="font-mono-tabular text-[var(--text-muted)]">
                {formatMessageTime(message.createdAt)}
              </span>
            </div>
            <p className="text-sm text-[var(--text-primary)] line-clamp-4 whitespace-pre-wrap break-words">
              {previewText}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-[var(--text-muted)]">
              {message.isEdited && (
                <span className="inline-flex items-center gap-1">
                  <Pencil className="w-3 h-3" />
                  Edited
                </span>
              )}
              {Boolean(message.starredBy?.[currentUid]) && (
                <span className="inline-flex items-center gap-1">
                  <Star className="w-3 h-3" />
                  Starred
                </span>
              )}
              {typeof message.expiresAtMs === 'number' && message.expiresAtMs > 0 && (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                  <Flame className="w-3 h-3" />
                  {formatExpiryRemaining(message.expiresAtMs)}
                </span>
              )}
            </div>
          </div>

          {chatType !== 'self' && (
            <div className="space-y-3">
              <div>
                <p className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5 mb-2">
                  <CheckCheck className="w-3.5 h-3.5 text-[var(--bubble-sent-tick-read)]" />
                  Read by ({readByMembers.length})
                </p>
                {readByMembers.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">Not read yet.</p>
                ) : (
                  <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40">
                    {readByMembers.map((m) => (
                      <div key={m.uid} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar name={m.displayName} photoURL={m.photoURL} size="sm" />
                          <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {m.displayName}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono-tabular text-[var(--text-muted)] shrink-0">
                          {formatLastSeen(m.lastReadAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {pendingMembers.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5 mb-2">
                    <Clock className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    Delivered ({pendingMembers.length})
                  </p>
                  <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40">
                    {pendingMembers.map((m) => (
                      <div key={m.uid} className="px-3 py-2 flex items-center gap-2.5">
                        <Avatar name={m.displayName} photoURL={m.photoURL} size="sm" />
                        <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {m.displayName}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {reactionsList.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5 mb-2">
                <Smile className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                Reactions ({reactionsList.length})
              </p>
              <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40">
                {reactionsList.map((r) => (
                  <div key={r.uid} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={r.name} photoURL={r.photoURL} size="sm" />
                      <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {r.name}
                      </span>
                    </div>
                    <span className="text-base shrink-0">{r.emoji}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
