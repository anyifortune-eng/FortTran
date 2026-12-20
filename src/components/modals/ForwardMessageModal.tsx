import { useMemo, useState } from 'react';
import { Check, Search, SendHorizontal, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { sendMediaMessage, sendTextMessage } from '../../services/chatService';
import type { ChatMessage, InboxItem } from '../../types/chat';
import { Avatar } from '../Avatar';

interface ForwardMessageModalProps {
  message: ChatMessage;
  inboxItems: InboxItem[];
  onClose: () => void;
  onForwarded: (targetChatId: string) => void;
}

export function ForwardMessageModal({
  message,
  inboxItems,
  onClose,
  onForwarded,
}: ForwardMessageModalProps) {
  const { profile, settings, systemConfig } = useAuth();
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const filteredChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inboxItems.filter((item) => !q || item.title.toLowerCase().includes(q));
  }, [inboxItems, search]);

  if (!profile) return null;

  const toggleChat = (chatId: string) => {
    setSelectedIds((prev) =>
      prev.includes(chatId) ? prev.filter((id) => id !== chatId) : [...prev, chatId],
    );
  };

  const handleConfirmForward = async () => {
    if (selectedIds.length === 0 || sending) return;
    setSending(true);
    try {
      const timerSec = systemConfig.allowDisappearingMessages
        ? settings.disappearingTimerSec || systemConfig.defaultDisappearingTimerSec || 0
        : 0;
      const expiresAtMs = timerSec > 0 ? Date.now() + timerSec * 1000 : undefined;

      await Promise.all(
        selectedIds.map(async (targetId) => {
          const item = inboxItems.find((i) => i.chatId === targetId);
          const peerUid = item?.peerUid || undefined;

          if ((message.type === 'image' || message.type === 'audio') && message.mediaUrl) {
            await sendMediaMessage({
              chatId: targetId,
              sender: profile,
              type: message.type,
              mediaUrl: message.mediaUrl,
              mediaMime: message.mediaMime || (message.type === 'image' ? 'image/webp' : 'audio/webm'),
              mediaDuration: message.mediaDuration,
              caption: message.text,
              members: [],
              peerUid,
              isForwarded: true,
              expiresAtMs,
            });
          } else {
            const forwardText =
              message.type === 'poll' ? `Poll: ${message.pollQuestion}` : message.text;
            await sendTextMessage({
              chatId: targetId,
              sender: profile,
              text: forwardText,
              mediaUrl: message.mediaUrl,
              mediaMime: message.mediaMime,
              members: [],
              peerUid,
              isForwarded: true,
              expiresAtMs,
            });
          }
        }),
      );
      onForwarded(selectedIds[0]);
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[var(--surface-elevated)] border border-[var(--border-hairline)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82dvh]">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <h3 className="font-display font-semibold text-base text-[var(--text-primary)]">
            Forward message to...
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close forward modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-[var(--border-hairline)]">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats..."
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-[var(--surface-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto chat-scroll p-2 space-y-1">
          {filteredChats.map((item) => {
            const selected = selectedIds.includes(item.chatId);
            return (
              <button
                key={item.chatId}
                type="button"
                onClick={() => toggleChat(item.chatId)}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  selected ? 'bg-[var(--surface-selected)]' : 'hover:bg-[var(--surface-subtle)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={item.title} photoURL={item.photoURL} type={item.type} size="sm" />
                  <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                    {item.type === 'self' ? `${item.title} (You)` : item.title}
                  </p>
                </div>
                <span
                  className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                    selected
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                      : 'border-[var(--border-hairline)] text-transparent'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                </span>
              </button>
            );
          })}
        </div>

        <div className="px-4 py-3 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--text-muted)] truncate">
            {selectedIds.length === 0
              ? 'Select one or more chats'
              : `${selectedIds.length} chat${selectedIds.length > 1 ? 's' : ''} selected`}
          </p>
          <button
            type="button"
            disabled={selectedIds.length === 0 || sending}
            onClick={() => void handleConfirmForward()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
          >
            <SendHorizontal className="w-3.5 h-3.5" />
            {sending ? 'Sending...' : 'Forward'}
          </button>
        </div>
      </div>
    </div>
  );
}
