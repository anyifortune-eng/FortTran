import { useEffect, useState } from 'react';
import { MessageSquare, Star, X } from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../firebase';
import { handleFirestoreError, OperationType } from '../../lib/firestoreError';
import { formatMessageTime } from '../../lib/formatTime';
import type { ChatMessage, InboxItem } from '../../types/chat';

interface StarredOverviewModalProps {
  activeChat: InboxItem | null;
  onClose: () => void;
  onOpenNewChat: () => void;
}

export function StarredOverviewModal({
  activeChat,
  onClose,
  onOpenNewChat,
}: StarredOverviewModalProps) {
  const { authReady, profile } = useAuth();
  const [starred, setStarred] = useState<ChatMessage[]>([]);

  useEffect(() => {
    if (!authReady || !profile || !activeChat) {
      setStarred([]);
      return;
    }
    const q = query(
      collection(db, 'chats', activeChat.chatId, 'messages'),
      where(`starredBy.${profile.uid}`, '==', true),
      limit(40),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setStarred(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) })),
        );
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `chats/${activeChat.chatId}/messages`),
    );
    return unsub;
  }, [authReady, profile, activeChat]);

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[var(--surface-elevated)] border border-[var(--border-hairline)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80dvh]">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star className="w-4 h-4 text-[var(--accent-text)]" />
            <h3 className="font-display font-semibold text-base text-[var(--text-primary)]">
              {activeChat ? `Starred in ${activeChat.title}` : 'Starred Messages'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close starred messages"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto chat-scroll flex-1 space-y-2.5">
          {!activeChat ? (
            <div className="text-center py-6 space-y-3">
              <MessageSquare className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
              <p className="text-sm text-[var(--text-secondary)]">
                Select a conversation first to view its starred messages.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNewChat();
                }}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-medium cursor-pointer"
              >
                Open a Chat
              </button>
            </div>
          ) : starred.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)] text-center py-6">
              No starred messages in this conversation yet. Hover or long-press any message and choose Star.
            </p>
          ) : (
            starred.map((m) => (
              <div key={m.id} className="p-3 rounded-xl bg-[var(--surface-subtle)] text-sm">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1">
                  <span className="font-semibold text-[var(--accent-text)]">{m.senderName}</span>
                  <span className="font-mono-tabular">{formatMessageTime(m.createdAt)}</span>
                </div>
                <p className="text-[var(--text-primary)]">
                  {m.type === 'poll' ? `Poll: ${m.pollQuestion}` : m.text}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
