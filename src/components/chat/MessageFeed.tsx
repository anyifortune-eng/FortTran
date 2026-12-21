import type { RefObject } from 'react';
import { ArrowDown, KeyRound, Loader2, Lock, X } from 'lucide-react';
import { formatDayDivider } from '../../lib/formatTime';
import type { ChatMessage, ChatType } from '../../types/chat';
import { DateSeparator } from './DateSeparator';
import { MessageBubble, type AiSeedPayload } from './MessageBubble';

interface MessageFeedProps {
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  messages: ChatMessage[];
  loadingMessages: boolean;
  hasOlderMessages?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
  chatSearchQuery: string;
  currentUid: string;
  chatType: ChatType;
  maxPeerReadMs: number;
  pinnedMessageId?: string;
  unreadAnchorId?: string | null;
  showReadTicks?: boolean;
  aiEnabled?: boolean;
  aiDailyLimit?: number;
  allowEditing?: boolean;
  allowDeletion?: boolean;
  allowForwarding?: boolean;
  allowReactions?: boolean;
  allowLinkPreviews?: boolean;
  compactDensity?: boolean;
  autoDownloadMedia?: boolean;
  dataSaverActive?: boolean;
  autoPlayVoiceNoteId?: string | null;
  onVoiceNoteEnded?: (messageId: string) => void;
  onVoiceAutoPlayHandled?: (messageId: string) => void;
  sharedAesKey?: CryptoKey | null;
  unreadableLegacyCount?: number;
  highlightedMsgId: string | null;
  showScrollBottom: boolean;
  onScroll: () => void;
  onScrollToBottom: () => void;
  onReply: (msg: ChatMessage) => void;
  onEdit: (msg: ChatMessage) => void;
  onForward: (msg: ChatMessage) => void;
  onPinMessage?: (msg: ChatMessage) => void;
  onRemindMe?: (msg: ChatMessage) => void;
  onMessageInfo?: (msg: ChatMessage) => void;
  onOpenLightbox: (msg: ChatMessage) => void;
  onJumpToMessage: (messageId: string) => void;
  onAskAi: (seed: string | AiSeedPayload) => void;
  onOpenSafetyModal?: () => void;
  onManageLegacyKeys?: () => void;
  onDismissLegacyNotice?: () => void;
  onReportMessage?: (msg: ChatMessage) => void;
  selectionMode?: boolean;
  selectedMsgIds?: Set<string>;
  onToggleSelect?: (msgId: string) => void;
  onEnterSelectMode?: (msgId: string) => void;
}

export function MessageFeed({
  scrollContainerRef,
  messages,
  loadingMessages,
  hasOlderMessages = false,
  loadingOlder = false,
  onLoadOlder,
  chatSearchQuery,
  currentUid,
  chatType,
  maxPeerReadMs,
  pinnedMessageId = '',
  unreadAnchorId = null,
  showReadTicks = true,
  aiEnabled = true,
  aiDailyLimit = 60,
  allowEditing = true,
  allowDeletion = true,
  allowForwarding = true,
  allowReactions = true,
  allowLinkPreviews = true,
  compactDensity = false,
  autoDownloadMedia = true,
  dataSaverActive = false,
  autoPlayVoiceNoteId = null,
  onVoiceNoteEnded,
  onVoiceAutoPlayHandled,
  sharedAesKey,
  unreadableLegacyCount = 0,
  highlightedMsgId,
  showScrollBottom,
  onScroll,
  onScrollToBottom,
  onReply,
  onEdit,
  onForward,
  onPinMessage,
  onRemindMe,
  onMessageInfo,
  onOpenLightbox,
  onJumpToMessage,
  onAskAi,
  onOpenSafetyModal,
  onManageLegacyKeys,
  onDismissLegacyNotice,
  onReportMessage,
  selectionMode = false,
  selectedMsgIds,
  onToggleSelect,
  onEnterSelectMode,
}: MessageFeedProps) {
  return (
    <div className="relative flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
      <div
        ref={scrollContainerRef}
        onScroll={onScroll}
        className="flex-1 overflow-y-auto overflow-x-hidden chat-scroll py-4 relative z-10 min-w-0"
      >
        {hasOlderMessages && !chatSearchQuery && onLoadOlder && (
          <div className="flex justify-center px-4 mb-3">
            <button
              type="button"
              onClick={onLoadOlder}
              disabled={loadingOlder}
              className="px-3.5 py-1.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              {loadingOlder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {loadingOlder ? 'Loading older messages...' : 'Load older messages'}
            </button>
          </div>
        )}

        {chatType === 'direct' && !chatSearchQuery && (
          <div className="flex justify-center px-4 mb-3">
            <button
              type="button"
              onClick={onOpenSafetyModal}
              className="max-w-md px-3.5 py-2 rounded-xl bg-[var(--surface-elevated)]/95 border border-[var(--border-hairline)] shadow-xs flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer text-center"
            >
              <Lock className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
              <span>
                Messages are private to chat members.{' '}
                <span className="font-semibold text-[var(--accent-text)]">Tap to verify safety code</span>
              </span>
            </button>
          </div>
        )}

        {unreadableLegacyCount > 0 && !chatSearchQuery && (
          <div className="flex justify-center px-4 mb-3">
            <div className="w-full max-w-md px-3.5 py-2.5 rounded-2xl bg-[var(--surface-elevated)]/95 border border-[var(--border-hairline)] shadow-xs flex items-start gap-2.5">
              <div className="w-7 h-7 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0 mt-0.5">
                <KeyRound className="w-3.5 h-3.5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-semibold text-[var(--text-primary)] leading-snug">
                  {unreadableLegacyCount} earlier{' '}
                  {unreadableLegacyCount === 1 ? 'message' : 'messages'} from another device session
                </p>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                  New messages sent now sync across all your devices.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {onManageLegacyKeys && (
                    <button
                      type="button"
                      onClick={onManageLegacyKeys}
                      className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                    >
                      Restore or clean up
                    </button>
                  )}
                  {onDismissLegacyNotice && (
                    <button
                      type="button"
                      onClick={onDismissLegacyNotice}
                      className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Hide from view
                    </button>
                  )}
                </div>
              </div>
              {onDismissLegacyNotice && (
                <button
                  type="button"
                  onClick={onDismissLegacyNotice}
                  aria-label="Hide notice"
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {loadingMessages && messages.length === 0 ? (
          <div className="px-6 py-10 flex flex-col gap-3">
            <div className="self-start h-11 w-52 rounded-2xl bg-[var(--surface-elevated)] animate-pulse" />
            <div className="self-end h-12 w-64 rounded-2xl bg-[var(--accent-soft)] animate-pulse" />
            <div className="self-start h-11 w-44 rounded-2xl bg-[var(--surface-elevated)] animate-pulse" />
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex items-center justify-center px-6">
            <div className="px-5 py-3.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] shadow-xs text-center max-w-sm">
              {chatSearchQuery
                ? 'No messages match your search.'
                : unreadableLegacyCount > 0
                  ? 'Send a new message below to continue this conversation.'
                  : chatType === 'self'
                    ? 'Your private space for personal notes, reminders, photos, and links.'
                    : 'No messages yet. Say hello or share a photo, document, or voice note.'}
            </div>
          </div>
        ) : (
          <div className="flex flex-col pb-3 w-full min-w-0">
            {messages.map((msg, idx) => {
              const prev = idx > 0 ? messages[idx - 1] : null;
              const currentDay = formatDayDivider(msg.createdAt);
              const prevDay = prev ? formatDayDivider(prev.createdAt) : null;
              const showDayDivider = idx === 0 || currentDay !== prevDay;
              const isFirstInCluster =
                showDayDivider ||
                !prev ||
                prev.senderId !== msg.senderId ||
                prev.type === 'system' ||
                prev.type === 'call';

              const msgMs = msg.createdAt?.toMillis() ?? Date.now();
              const isReadByPeer = maxPeerReadMs >= msgMs;
              const showUnreadDivider = Boolean(unreadAnchorId && msg.id === unreadAnchorId);

              return (
                <div key={msg.id}>
                  {showDayDivider && <DateSeparator label={currentDay} />}
                  {showUnreadDivider && (
                    <div className="flex items-center gap-3 px-6 my-3">
                      <div className="h-px flex-1 bg-[var(--accent)]/30" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                        Unread messages
                      </span>
                      <div className="h-px flex-1 bg-[var(--accent)]/30" />
                    </div>
                  )}
                  <MessageBubble
                    message={msg}
                    currentUid={currentUid}
                    chatType={chatType}
                    isFirstInCluster={isFirstInCluster}
                    isReadByPeer={isReadByPeer}
                    showReadTicks={showReadTicks}
                    aiEnabled={aiEnabled}
                    aiDailyLimit={aiDailyLimit}
                    allowEditing={allowEditing}
                    allowDeletion={allowDeletion}
                    allowForwarding={allowForwarding}
                    allowReactions={allowReactions}
                    allowLinkPreviews={allowLinkPreviews}
                    compactDensity={compactDensity}
                    autoDownloadMedia={autoDownloadMedia}
                    dataSaverActive={dataSaverActive}
                    onRemindMe={onRemindMe}
                    shouldAutoPlayVoice={Boolean(autoPlayVoiceNoteId && autoPlayVoiceNoteId === msg.id)}
                    onVoiceNoteEnded={onVoiceNoteEnded}
                    onVoiceAutoPlayHandled={onVoiceAutoPlayHandled}
                    isPinned={Boolean(pinnedMessageId && pinnedMessageId === msg.id)}
                    isHighlighted={highlightedMsgId === msg.id}
                    sharedAesKey={sharedAesKey}
                    onReply={onReply}
                    onEdit={onEdit}
                    onForward={onForward}
                    onPinMessage={onPinMessage}
                    onMessageInfo={onMessageInfo}
                    onOpenLightbox={onOpenLightbox}
                    onJumpToMessage={onJumpToMessage}
                    onAskAi={onAskAi}
                    onReport={onReportMessage}
                    selectionMode={selectionMode}
                    isSelected={Boolean(selectedMsgIds?.has(msg.id))}
                    onToggleSelect={onToggleSelect}
                    onEnterSelectMode={onEnterSelectMode}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showScrollBottom && (
        <button
          type="button"
          onClick={onScrollToBottom}
          aria-label="Scroll to latest messages"
          className="absolute right-5 bottom-4 z-20 w-10 h-10 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <ArrowDown className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}
