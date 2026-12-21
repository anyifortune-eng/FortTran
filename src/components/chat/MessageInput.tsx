import { useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from 'react';
import {
  BarChart3,
  CalendarClock,
  Camera,
  FileText,
  Image as ImageIcon,
  Mic,
  Plus,
  SendHorizontal,
  Smile,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { searchEmojis } from '../../data/emojis';
import { formatDuration } from '../../lib/media';
import { filterQuickReplies, type QuickReplyItem } from '../../lib/quickReplies';
import { BLUEPRINT_LIMITS } from '../../lib/validation';
import { EmojiPickerPopover } from './EmojiPickerPopover';

const REWRITE_OPTIONS = [
  { label: 'Make clearer', tone: 'concise, clear, and polite' },
  { label: 'Professional tone', tone: 'polite and professional' },
  { label: 'Warm & friendly', tone: 'warm and friendly' },
  { label: 'Translate to Spanish', tone: 'translated naturally into Spanish' },
  { label: 'Translate to French', tone: 'translated naturally into French' },
];

interface MessageInputProps {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  isEditing: boolean;
  hasPendingAttachment: boolean;
  isRecording: boolean;
  recordingSec: number;
  maxVoiceSeconds: number;
  sendingMedia: boolean;
  rewriting: boolean;
  loadingReplies: boolean;
  showEmojiPicker: boolean;
  showAttachMenu: boolean;
  aiEnabled?: boolean;
  smartRepliesEnabled?: boolean;
  mediaEnabled?: boolean;
  voiceNotesEnabled?: boolean;
  allowPolls?: boolean;
  allowQuickReplies?: boolean;
  quickReplies?: QuickReplyItem[];
  spellingAutoCheck?: boolean;
  slowModeRemainingSec?: number;
  readOnlyReason?: string | null;
  onToggleEmojiPicker: () => void;
  onToggleAttachMenu: () => void;
  onDraftChange: (val: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onPickImage: (e: ChangeEvent<HTMLInputElement>) => void;
  onPickDocument: (e: ChangeEvent<HTMLInputElement>) => void;
  onOpenSchedule?: () => void;
  onOpenPollModal: () => void;
  onSmartReplies: () => void;
  onRewrite: (tone: string) => void;
  onSend: () => void;
  onStartRecording: () => void;
  onStopAndSendRecording: () => void;
  onCancelRecording: () => void;
}

export function MessageInput({
  textareaRef,
  draft,
  isEditing,
  hasPendingAttachment,
  isRecording,
  recordingSec,
  maxVoiceSeconds,
  sendingMedia,
  rewriting,
  loadingReplies,
  showEmojiPicker,
  showAttachMenu,
  aiEnabled = true,
  smartRepliesEnabled = true,
  mediaEnabled = true,
  voiceNotesEnabled = true,
  allowPolls = true,
  allowQuickReplies = true,
  quickReplies = [],
  spellingAutoCheck = true,
  slowModeRemainingSec = 0,
  readOnlyReason = null,
  onToggleEmojiPicker,
  onToggleAttachMenu,
  onDraftChange,
  onKeyDown,
  onPickImage,
  onPickDocument,
  onOpenSchedule,
  onOpenPollModal,
  onSmartReplies,
  onRewrite,
  onSend,
  onStartRecording,
  onStopAndSendRecording,
  onCancelRecording,
}: MessageInputProps) {
  const { systemConfig } = useAuth();
  const effectiveMaxLen = Math.max(
    500,
    Math.min(
      BLUEPRINT_LIMITS.MESSAGE_TEXT_MAX,
      systemConfig.maxMessageLength || BLUEPRINT_LIMITS.MESSAGE_TEXT_MAX,
    ),
  );
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const [shortcodeActiveIdx, setShortcodeActiveIdx] = useState(0);

  const shortcodeMatch = useMemo(() => {
    if (isRecording) return null;
    const match = draft.match(/(?:^|\s):([a-z0-9_]{2,})$/i);
    if (!match) return null;
    const token = match[1];
    const results = searchEmojis(token).slice(0, 6);
    if (results.length === 0) return null;
    return { token, results };
  }, [draft, isRecording]);

  const quickReplyMatch = useMemo(() => {
    if (isRecording || !allowQuickReplies || quickReplies.length === 0) return null;
    const match = draft.match(/(?:^|\s)\/([a-z0-9_-]{0,20})$/i);
    if (!match) return null;
    const results = filterQuickReplies(quickReplies, match[1] || '');
    if (results.length === 0) return null;
    return { token: match[1] || '', results };
  }, [draft, isRecording, allowQuickReplies, quickReplies]);

  const applyQuickReply = (item: QuickReplyItem) => {
    const next = draft.replace(/(^|\s)\/[a-z0-9_-]{0,20}$/i, `$1${item.text}`);
    onDraftChange(next);
    setShortcodeActiveIdx(0);
    textareaRef.current?.focus();
  };

  const applyShortcode = (emojiChar: string) => {
    const next = draft.replace(/:([a-z0-9_]{2,})$/i, `${emojiChar} `);
    onDraftChange(next);
    setShortcodeActiveIdx(0);
    textareaRef.current?.focus();
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (quickReplyMatch && quickReplyMatch.results.length > 0) {
      const len = quickReplyMatch.results.length;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setShortcodeActiveIdx((i) => (i + 1) % len);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setShortcodeActiveIdx((i) => (i - 1 + len) % len);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        const picked = quickReplyMatch.results[Math.min(shortcodeActiveIdx, len - 1)];
        if (picked) applyQuickReply(picked);
        return;
      }
    }
    if (shortcodeMatch && shortcodeMatch.results.length > 0) {
      const len = shortcodeMatch.results.length;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setShortcodeActiveIdx((i) => (i + 1) % len);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setShortcodeActiveIdx((i) => (i - 1 + len) % len);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        const picked = shortcodeMatch.results[Math.min(shortcodeActiveIdx, len - 1)];
        if (picked) applyShortcode(picked.rendered);
        return;
      }
    }
    onKeyDown(e);
  };

  const showSendButton = Boolean(draft.trim() || hasPendingAttachment || isEditing);

  return (
    <footer className="relative px-3 pb-3 pt-1.5 shrink-0 z-10">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={onPickImage}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={onPickImage}
        className="hidden"
      />
      <input
        ref={docInputRef}
        type="file"
        accept=".pdf,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.json,.md,.zip,.rtf,.odt,video/*,audio/*"
        onChange={onPickDocument}
        className="hidden"
      />

      {quickReplyMatch && (
        <div className="absolute left-3 right-3 sm:right-auto sm:w-80 bottom-16 z-30 p-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl">
          <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Quick replies (Tab or Enter)
          </p>
          <div className="space-y-0.5 max-h-52 overflow-y-auto chat-scroll">
            {quickReplyMatch.results.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => applyQuickReply(item)}
                className={`w-full px-2.5 py-2 rounded-xl flex flex-col items-start text-left gap-0.5 text-xs cursor-pointer transition-colors ${
                  idx === shortcodeActiveIdx
                    ? 'bg-[var(--surface-selected)] text-[var(--accent-text)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                <span className="font-mono-tabular font-semibold text-[11px]">
                  /{item.shortcut}
                </span>
                <span className="text-[11px] text-[var(--text-secondary)] line-clamp-1">
                  {item.text}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {shortcodeMatch && !quickReplyMatch && (
        <div className="absolute left-3 right-3 sm:right-auto sm:w-72 bottom-16 z-30 p-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl">
          <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Emoji shortcuts
          </p>
          <div className="space-y-0.5">
            {shortcodeMatch.results.map((item, idx) => (
              <button
                key={item.shortcode}
                type="button"
                onClick={() => applyShortcode(item.rendered)}
                className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                  idx === shortcodeActiveIdx
                    ? 'bg-[var(--surface-selected)] text-[var(--accent-text)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="text-base">{item.rendered}</span>
                  <span className="font-mono-tabular truncate">:{item.shortcode}:</span>
                </span>
                <span className="text-[10.5px] text-[var(--text-muted)] truncate">
                  {item.name.split(' ')[0]}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {showEmojiPicker && (
        <div className="absolute left-3 bottom-16 z-30">
          <EmojiPickerPopover
            onSelect={(emoji) => {
              onDraftChange(draft + emoji);
              textareaRef.current?.focus();
            }}
            onClose={onToggleEmojiPicker}
          />
        </div>
      )}

      {showAttachMenu && (
        <div className="absolute left-12 bottom-16 z-30 w-60 py-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl">
          <button
            type="button"
            onClick={() => {
              onToggleAttachMenu();
              imageInputRef.current?.click();
            }}
            className="w-full px-3.5 py-2.5 text-left flex items-center gap-3 text-sm text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <ImageIcon className="w-4 h-4 text-[var(--accent-text)]" />
            Photos &amp; gallery
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleAttachMenu();
              cameraInputRef.current?.click();
            }}
            className="w-full px-3.5 py-2.5 text-left flex items-center gap-3 text-sm text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Camera className="w-4 h-4 text-[var(--accent-text)]" />
            Camera
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleAttachMenu();
              docInputRef.current?.click();
            }}
            className="w-full px-3.5 py-2.5 text-left flex items-center gap-3 text-sm text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[var(--accent-text)]" />
            Document, video or audio
          </button>

          {allowPolls && (
            <button
              type="button"
              onClick={() => {
                onToggleAttachMenu();
                onOpenPollModal();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-3 text-sm text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <BarChart3 className="w-4 h-4 text-[var(--accent-text)]" />
              Poll
            </button>
          )}

          {onOpenSchedule && (
            <button
              type="button"
              onClick={() => {
                onToggleAttachMenu();
                onOpenSchedule();
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-3 text-sm text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <CalendarClock className="w-4 h-4 text-[var(--accent-text)]" />
              Schedule message
            </button>
          )}

          {aiEnabled && (
            <>
              <div className="my-1 border-t border-[var(--border-hairline)]" />

              {smartRepliesEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleAttachMenu();
                    onSmartReplies();
                  }}
                  className="w-full px-3.5 py-2.5 text-left flex items-center gap-3 text-sm text-[var(--accent-text)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  {loadingReplies ? 'Suggesting...' : 'Suggest quick replies'}
                </button>
              )}

              {draft.trim() && (
                <>
                  <p className="px-3.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Polish your message
                  </p>
                  {REWRITE_OPTIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onRewrite(opt.tone)}
                      className="w-full px-3.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      )}

      {readOnlyReason ? (
        <div className="px-4 py-3 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-center text-xs font-medium text-[var(--text-secondary)]">
          {readOnlyReason}
        </div>
      ) : isRecording ? (
        <div className="px-2.5 py-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--accent)]/40 shadow-sm flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onCancelRecording}
            aria-label="Discard voice note"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer shrink-0"
          >
            <Trash2 className="w-5 h-5" />
          </button>

          <div className="flex-1 flex items-center gap-3 min-w-0">
            <span className="text-xs font-semibold text-red-600 dark:text-red-400">
              Recording
            </span>
            <span className="text-sm font-mono-tabular font-semibold text-[var(--text-primary)]">
              {formatDuration(recordingSec)}
            </span>
            <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-200"
                style={{ width: `${Math.min(100, (recordingSec / maxVoiceSeconds) * 100)}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onStopAndSendRecording}
            aria-label="Send voice note"
            className="w-10 h-10 rounded-xl flex items-center justify-center bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-sm cursor-pointer shrink-0"
          >
            <SendHorizontal className="w-5 h-5" />
          </button>
        </div>
      ) : (
        <div className="px-2 py-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] focus-within:border-[var(--accent)]/45 transition-colors shadow-sm flex items-end gap-1">
          <button
            type="button"
            onClick={onToggleAttachMenu}
            aria-label="Attach photo, document, or poll"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onToggleEmojiPicker}
            aria-label="Insert emoji"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
          >
            <Smile className="w-5 h-5" />
          </button>

          <div className="flex-1 min-w-0 px-1.5 py-2 flex items-center gap-1.5">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              spellCheck={spellingAutoCheck}
              maxLength={effectiveMaxLen}
              onChange={(e) => {
                setShortcodeActiveIdx(0);
                onDraftChange(e.target.value);
              }}
              onKeyDown={handleTextareaKeyDown}
              placeholder={
                isEditing
                  ? 'Edit your message...'
                  : hasPendingAttachment
                    ? 'Add a caption...'
                    : rewriting
                      ? 'Refining your message...'
                      : allowQuickReplies && quickReplies.length > 0
                        ? 'Message, /shortcut, or @Forttran ...'
                        : aiEnabled
                          ? 'Message or @Forttran ...'
                          : 'Type a message'
              }
              aria-label="Type a message"
              className="w-full max-h-32 resize-none bg-transparent text-[var(--chat-font-size,15px)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none leading-snug"
            />
          </div>

          {!showSendButton && mediaEnabled && (
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              title="Take a photo"
              aria-label="Take a photo"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
            >
              <Camera className="w-5 h-5" />
            </button>
          )}

          {showSendButton || !voiceNotesEnabled ? (
            <button
              type="button"
              onClick={onSend}
              disabled={!showSendButton || rewriting || sendingMedia || slowModeRemainingSec > 0}
              title={
                slowModeRemainingSec > 0
                  ? `Slow mode active (${slowModeRemainingSec}s)`
                  : 'Send message'
              }
              aria-label={
                slowModeRemainingSec > 0
                  ? `Wait ${slowModeRemainingSec} seconds to send`
                  : 'Send message'
              }
              className="w-10 h-10 rounded-xl flex items-center justify-center bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white shadow-xs transition-colors shrink-0 cursor-pointer"
            >
              {slowModeRemainingSec > 0 ? (
                <span className="text-[11px] font-mono-tabular font-semibold">
                  {slowModeRemainingSec}s
                </span>
              ) : (
                <SendHorizontal className="w-5 h-5" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartRecording}
              disabled={sendingMedia || slowModeRemainingSec > 0}
              title={
                slowModeRemainingSec > 0
                  ? `Slow mode active (${slowModeRemainingSec}s)`
                  : 'Record voice note'
              }
              aria-label="Record voice note"
              className="w-10 h-10 rounded-xl flex items-center justify-center bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white shadow-xs transition-colors shrink-0 cursor-pointer"
            >
              {slowModeRemainingSec > 0 ? (
                <span className="text-[11px] font-mono-tabular font-semibold">
                  {slowModeRemainingSec}s
                </span>
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>
          )}
        </div>
      )}
    </footer>
  );
}
