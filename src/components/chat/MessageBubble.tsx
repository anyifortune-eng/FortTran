import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { isFreeHostUrl, optimizedMediaUrl } from '../../lib/freeMediaHost';
import {
  Ban,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  BellRing,
  Clock,
  Copy,
  Download,
  FileText,
  Film,
  Flame,
  Flag,
  Forward,
  Image as ImageIcon,
  Info,
  Languages,
  Lock,
  Mic,
  Pause,
  Pencil,
  PhoneCall,
  Pin,
  PinOff,
  Play,
  Plus,
  Reply,
  SmilePlus,
  Sparkles,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { countSoloEmojis } from '../../data/emojis';
import { QUICK_REACTIONS } from '../../data/themesAndWallpapers';
import { formatMessageTime } from '../../lib/formatTime';
import { stripLegacyPlaceholder } from '../../lib/legacyPlaceholder';
import { formatDuration } from '../../lib/media';
import { safeGetStorage, safeSetStorage } from '../../lib/safeStorage';
import { sanitizePlainText, sanitizeSafeUrl } from '../../lib/sanitize';
import { extractSourcesSection, VerifiedSourcesGrid } from '../common/AiMarkdownRenderer';
import { EmojiPickerPopover } from './EmojiPickerPopover';
import { aiRouterService } from '../../services/aiRouterService';
import {
  softDeleteMessage,
  toggleReaction,
  toggleStarMessage,
  voteOnPoll,
} from '../../services/chatService';
import { decryptDirectText } from '../../services/cryptoService';
import type { ChatMessage, ChatType } from '../../types/chat';

export interface AiSeedPayload {
  text?: string;
  mediaUrl?: string;
  mediaMime?: string;
  kind?: 'image' | 'audio';
  duration?: number;
}

interface MessageBubbleProps {
  message: ChatMessage;
  currentUid: string;
  chatType: ChatType;
  isFirstInCluster: boolean;
  isReadByPeer: boolean;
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
  shouldAutoPlayVoice?: boolean;
  onVoiceNoteEnded?: (messageId: string) => void;
  onVoiceAutoPlayHandled?: (messageId: string) => void;
  isPinned?: boolean;
  isHighlighted: boolean;
  sharedAesKey?: CryptoKey | null;
  onReply: (msg: ChatMessage) => void;
  onEdit: (msg: ChatMessage) => void;
  onForward: (msg: ChatMessage) => void;
  onPinMessage?: (msg: ChatMessage) => void;
  onRemindMe?: (msg: ChatMessage) => void;
  onMessageInfo?: (msg: ChatMessage) => void;
  onOpenLightbox: (msg: ChatMessage) => void;
  onJumpToMessage: (messageId: string) => void;
  onAskAi?: (seed: string | AiSeedPayload) => void;
  onReport?: (msg: ChatMessage) => void;
  selectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (msgId: string) => void;
  onEnterSelectMode?: (msgId: string) => void;
}

const WAVEFORM_BARS = [38, 62, 48, 84, 54, 72, 92, 45, 68, 88, 52, 74, 42, 80, 60, 48, 66, 36];

function renderInlineFormatting(
  segment: string,
  keyPrefix: string,
  isMine: boolean,
  depth = 0,
  allowLinkPreviews = true,
): ReactNode[] {
  if (depth > 3) return [segment];
  const safeSegment = depth === 0 ? sanitizePlainText(segment) : segment;
  const tokenRegex =
    /(\[[^\]\n]+\]\(https?:\/\/(?:[^\s()]+|\([^\s()]*\))+\)|https?:\/\/[^\s<>]+|`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;
  const nodes: ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  const linkClass = allowLinkPreviews
    ? isMine
      ? 'inline cursor-pointer px-1.5 py-0.5 mx-0.5 rounded-md font-semibold underline decoration-current/70 underline-offset-2 [overflow-wrap:anywhere] break-words hover:opacity-85 transition-opacity bg-white/20 border border-white/25 text-[var(--bubble-sent-link)]'
      : 'inline cursor-pointer px-1.5 py-0.5 mx-0.5 rounded-md font-semibold underline decoration-current/70 underline-offset-2 [overflow-wrap:anywhere] break-words hover:opacity-85 transition-opacity bg-[var(--accent-soft)] border border-[var(--accent)]/35 text-[var(--accent-text)]'
    : isMine
      ? 'inline cursor-pointer underline underline-offset-2 [overflow-wrap:anywhere] break-words hover:opacity-80 text-[var(--bubble-sent-link)]'
      : 'inline cursor-pointer underline underline-offset-2 [overflow-wrap:anywhere] break-words hover:opacity-80 text-[var(--accent-text)]';

  while ((match = tokenRegex.exec(safeSegment)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(safeSegment.slice(lastIdx, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}_${partIdx++}`;

    if (token.startsWith('[') && token.includes('](')) {
      const mdLink = /^\[([^\]\n]+)\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)\)$/.exec(token);
      const safeHref = mdLink ? sanitizeSafeUrl(mdLink[2]) : '';
      if (mdLink && safeHref) {
        nodes.push(
          <a
            key={key}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            {mdLink[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      const trimmedUrl = token.replace(/[.,;:!?]+$/, '');
      const trailingPunct = token.slice(trimmedUrl.length);
      const safeHref = sanitizeSafeUrl(trimmedUrl);
      if (safeHref) {
        nodes.push(
          <a
            key={key}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            {trimmedUrl}
          </a>,
        );
        if (trailingPunct) nodes.push(trailingPunct);
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className={`px-1.5 py-0.5 rounded-md font-mono text-[13px] ${
            isMine ? 'bg-[var(--bubble-sent-chip)]' : 'bg-[var(--surface-subtle)]'
          }`}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold">
          {renderInlineFormatting(token.slice(2, -2), `${key}_b`, isMine, depth + 1, allowLinkPreviews)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <strong key={key} className="font-semibold">
          {renderInlineFormatting(token.slice(1, -1), `${key}_s`, isMine, depth + 1, allowLinkPreviews)}
        </strong>,
      );
    } else if (token.startsWith('_') && token.endsWith('_')) {
      nodes.push(
        <em key={key} className="italic">
          {renderInlineFormatting(token.slice(1, -1), `${key}_i`, isMine, depth + 1, allowLinkPreviews)}
        </em>,
      );
    } else if (token.startsWith('~') && token.endsWith('~')) {
      nodes.push(
        <del key={key} className="line-through opacity-75">
          {renderInlineFormatting(token.slice(1, -1), `${key}_d`, isMine, depth + 1, allowLinkPreviews)}
        </del>,
      );
    } else {
      nodes.push(token);
    }

    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < safeSegment.length) {
    nodes.push(safeSegment.slice(lastIdx));
  }
  return nodes;
}

function renderFormattedText(
  text: string,
  isMine: boolean,
  allowLinkPreviews = true,
): ReactNode {
  const safeText = sanitizePlainText(text);
  const { bodyText, sources } = extractSourcesSection(safeText);
  const codeBlockParts = bodyText.split(/(```[\s\S]*?```)/g);
  return (
    <>
      {codeBlockParts.map((part, idx) => {
        if (part.startsWith('```') && part.endsWith('```') && part.length >= 6) {
          const inner = part.slice(3, -3).replace(/^[a-zA-Z0-9]+\n/, '');
          return (
            <pre
              key={`cb_${idx}`}
              className="my-1.5 p-2.5 rounded-xl bg-[#191817] text-[#ECEAE4] font-mono text-xs overflow-x-auto max-w-full leading-relaxed border border-white/10"
            >
              <code>{inner}</code>
            </pre>
          );
        }
        return (
          <span key={`tx_${idx}`}>
            {renderInlineFormatting(part, `p_${idx}`, isMine, 0, allowLinkPreviews)}
          </span>
        );
      })}
      {sources.length > 0 && (
        <VerifiedSourcesGrid sources={sources} compact={!allowLinkPreviews} />
      )}
    </>
  );
}

const VOICE_RATE_STORAGE_KEY = 'fortran_voice_rate';

function readStoredVoiceRate(): 1 | 1.5 | 2 {
  const raw = safeGetStorage(VOICE_RATE_STORAGE_KEY);
  if (raw === '1.5') return 1.5;
  if (raw === '2') return 2;
  return 1;
}

function VoiceNotePlayer({
  src,
  durationSeconds,
  isMine,
  shouldAutoPlay = false,
  onAutoPlayHandled,
  onEnded,
  onAskAi,
}: {
  src: string;
  durationSeconds: number;
  isMine: boolean;
  shouldAutoPlay?: boolean;
  onAutoPlayHandled?: () => void;
  onEnded?: () => void;
  onAskAi?: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(durationSeconds || 0);
  const [rate, setRate] = useState<1 | 1.5 | 2>(() => readStoredVoiceRate());

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = rate;
  }, [rate]);

  useEffect(() => {
    if (!shouldAutoPlay) return;
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = rate;
    void audio.play().catch(() => {});
    onAutoPlayHandled?.();
  }, [shouldAutoPlay, rate, onAutoPlayHandled]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) audio.pause();
    else void audio.play().catch(() => {});
  };

  const progress = totalSec > 0 ? Math.min(1, currentSec / totalSec) : 0;

  return (
    <div className="min-w-[232px] sm:min-w-[265px] py-1">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentSec(0);
          onEnded?.();
        }}
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration;
          if (Number.isFinite(dur) && dur > 0) setTotalSec(dur);
        }}
        onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
      />

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause voice note' : 'Play voice note'}
          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
            isMine
              ? 'bg-[var(--bubble-sent-chip)] text-[var(--bubble-sent-text)] hover:opacity-85'
              : 'bg-[var(--accent-soft)] text-[var(--accent-text)] hover:opacity-85'
          }`}
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <div className="flex-1 min-w-0">
          <div
            className="flex items-center gap-[3px] h-7 cursor-pointer"
            onClick={(e) => {
              const audio = audioRef.current;
              if (!audio || !totalSec) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              audio.currentTime = ratio * totalSec;
              setCurrentSec(audio.currentTime);
            }}
            role="slider"
            aria-label="Voice note playback position"
            aria-valuemin={0}
            aria-valuemax={Math.round(totalSec)}
            aria-valuenow={Math.round(currentSec)}
            tabIndex={0}
          >
            {WAVEFORM_BARS.map((heightPct, idx) => {
              const barPct = (idx + 1) / WAVEFORM_BARS.length;
              const filled = progress >= barPct;
              return (
                <span
                  key={idx}
                  className={`flex-1 rounded-full transition-colors ${
                    filled
                      ? isMine
                        ? 'bg-[var(--accent)]'
                        : 'bg-[var(--accent)]'
                      : isMine
                        ? 'bg-[var(--bubble-sent-chip)]'
                        : 'bg-black/15 dark:bg-white/20'
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2 mt-0.5">
            <span className="text-[11px] font-mono-tabular opacity-80">
              {formatDuration(playing ? currentSec : totalSec || durationSeconds)}
            </span>
            <div className="flex items-center gap-1.5">
              {onAskAi && (
                <button
                  type="button"
                  onClick={onAskAi}
                  title="Transcribe with FortTran AI"
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                    isMine
                      ? 'bg-[var(--bubble-sent-chip)] text-[var(--bubble-sent-link)] hover:opacity-85'
                      : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  }`}
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  Transcribe
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setRate((prev) => {
                    const next: 1 | 1.5 | 2 = prev === 1 ? 1.5 : prev === 1.5 ? 2 : 1;
                    safeSetStorage(VOICE_RATE_STORAGE_KEY, String(next));
                    return next;
                  })
                }
                aria-label="Change playback speed"
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-tabular font-semibold cursor-pointer ${
                  isMine ? 'bg-[var(--bubble-sent-chip)]' : 'bg-[var(--surface-subtle)]'
                }`}
              >
                {rate}x
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const MessageBubble = memo(function MessageBubble({
  message,
  currentUid,
  chatType,
  isFirstInCluster,
  isReadByPeer,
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
  shouldAutoPlayVoice = false,
  onVoiceNoteEnded,
  onVoiceAutoPlayHandled,
  isPinned = false,
  isHighlighted,
  sharedAesKey,
  onReply,
  onEdit,
  onForward,
  onPinMessage,
  onRemindMe,
  onMessageInfo,
  onOpenLightbox,
  onJumpToMessage,
  onAskAi,
  onReport,
  selectionMode = false,
  isSelected = false,
  onToggleSelect,
  onEnterSelectMode,
}: MessageBubbleProps) {
  const [showActions, setShowActions] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [showFullReactionPicker, setShowFullReactionPicker] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mediaLoadedManually, setMediaLoadedManually] = useState(false);
  const [decryptedText, setDecryptedText] = useState<string | null>(null);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const cleanStoredText = stripLegacyPlaceholder(message.text);
    if (!message.isEncrypted || !message.ciphertext || !message.iv) {
      setDecryptedText(null);
      return;
    }
    if (!sharedAesKey) {
      setDecryptedText(cleanStoredText);
      return;
    }
    void decryptDirectText(message.ciphertext, message.iv, sharedAesKey)
      .then((plain) => {
        if (!active) return;
        const cleanPlain = stripLegacyPlaceholder(plain);
        setDecryptedText(cleanPlain || cleanStoredText);
      })
      .catch(() => {
        if (!active) return;
        setDecryptedText(cleanStoredText);
      });
    return () => {
      active = false;
    };
  }, [message.isEncrypted, message.ciphertext, message.iv, message.text, sharedAesKey]);

  if (message.type === 'system') {
    return (
      <div className="flex justify-center my-2.5 px-4">
        <span className="px-3.5 py-1 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] shadow-xs text-center max-w-md">
          {message.text}
        </span>
      </div>
    );
  }

  if (message.type === 'call') {
    const isVideoCall = message.text.toLowerCase().includes('video');
    return (
      <div className="flex justify-center my-2 px-4">
        <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[12px] font-medium text-[var(--text-primary)] shadow-xs">
          {isVideoCall ? (
            <Video className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          ) : (
            <PhoneCall className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          )}
          <span>{message.text}</span>
          <span className="text-[10.5px] font-mono-tabular opacity-65">
            {formatMessageTime(message.createdAt)}
          </span>
        </span>
      </div>
    );
  }

  const cleanMessageText = stripLegacyPlaceholder(message.text);
  const resolvedText =
    message.isEncrypted && decryptedText !== null ? decryptedText : cleanMessageText;
  const resolvedMessage: ChatMessage =
    resolvedText !== message.text ? { ...message, text: resolvedText } : message;

  const isMine = message.senderId === currentUid;
  const isStarred = Boolean(message.starredBy?.[currentUid]);
  const myReaction = message.reactions?.[currentUid];
  const reactionEntries = Object.entries(message.reactions || {});

  const groupedReactions = reactionEntries.reduce<Record<string, number>>((acc, [, emoji]) => {
    acc[emoji] = (acc[emoji] || 0) + 1;
    return acc;
  }, {});

  const pollVotesEntries = Object.entries(message.pollVotes || {});
  const totalVotes = pollVotesEntries.length;
  const myPollVote = message.pollVotes?.[currentUid];

  const handleCopyText = async () => {
    const content = message.type === 'poll' ? message.pollQuestion : resolvedText;
    if (!content) {
      setShowActions(false);
      return;
    }
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore
    }
    setShowActions(false);
  };

  const handleTranslateMessage = async () => {
    if (!resolvedText.trim() || translating) return;
    setTranslating(true);
    try {
      const targetLang =
        typeof navigator !== 'undefined' && navigator.language
          ? new Intl.DisplayNames(['en'], { type: 'language' }).of(
              navigator.language.split('-')[0],
            ) || 'English'
          : 'English';
      const out = await aiRouterService.translate({
        uid: currentUid,
        enabled: aiEnabled,
        dailyLimit: aiDailyLimit,
        text: resolvedText,
        targetLanguage: targetLang,
      });
      setTranslatedText(out);
    } catch (err) {
      setTranslatedText(err instanceof Error ? err.message : 'Translation unavailable.');
    } finally {
      setTranslating(false);
    }
  };

  const triggerAskAi = () => {
    if (!onAskAi) return;
    if (message.type === 'image' && message.mediaUrl) {
      onAskAi({
        text: resolvedText || 'Describe this image and help me reply to it.',
        mediaUrl: message.mediaUrl,
        mediaMime: message.mediaMime || 'image/webp',
        kind: 'image',
      });
    } else if (message.type === 'audio' && message.mediaUrl) {
      onAskAi({
        text: 'Transcribe this voice note and summarize key points.',
        mediaUrl: message.mediaUrl,
        mediaMime: message.mediaMime || 'audio/webm',
        kind: 'audio',
        duration: message.mediaDuration,
      });
    } else if (resolvedText.trim()) {
      onAskAi(resolvedText);
    }
  };

  const canAskAi =
    aiEnabled &&
    Boolean(onAskAi) &&
    !message.isDeleted &&
    ((message.type === 'text' && !message.mediaUrl && Boolean(resolvedText.trim())) ||
      (message.type === 'image' && Boolean(message.mediaUrl)) ||
      (message.type === 'audio' && Boolean(message.mediaUrl)));

  const isDocumentMessage = message.type === 'text' && Boolean(message.mediaUrl);
  const soloEmojiCount =
    !message.isDeleted && message.type === 'text' && !isDocumentMessage
      ? countSoloEmojis(resolvedText)
      : 0;

  const renderStatusTicks = () => {
    if (!isMine) return null;
    if (message.optimisticStatus === 'sending') {
      return <Clock className="w-3 h-3 opacity-60" aria-label="Sending" />;
    }
    if (message.pending) {
      return <Check className="w-3.5 h-3.5 opacity-65" aria-label="Sent" />;
    }
    if (showReadTicks && isReadByPeer) {
      return (
        <CheckCheck
          className="w-3.5 h-3.5 text-[var(--bubble-sent-tick-read)]"
          aria-label="Read"
        />
      );
    }
    return <CheckCheck className="w-3.5 h-3.5 opacity-70" aria-label="Delivered" />;
  };

  const canSelect = selectionMode && !message.isDeleted && message.optimisticStatus !== 'sending';

  return (
    <div
      id={`msg-${message.id}`}
      onClick={() => {
        if (canSelect && onToggleSelect) {
          onToggleSelect(message.id);
        }
      }}
      className={`group flex flex-col w-full min-w-0 px-3 sm:px-7 lg:px-10 ${
        compactDensity
          ? isFirstInCluster
            ? 'mt-1.5'
            : 'mt-px'
          : isFirstInCluster
            ? 'mt-3'
            : 'mt-0.5'
      } ${isMine ? 'items-end' : 'items-start'} ${
        isHighlighted
          ? 'bg-[var(--accent-soft)] transition-colors duration-500 rounded-xl py-1'
          : isSelected
            ? 'bg-[var(--accent-soft)]/60 rounded-xl py-0.5'
            : ''
      } ${canSelect ? 'cursor-pointer' : ''}`}
    >
      <div className={`flex items-center gap-2.5 w-full min-w-0 max-w-full ${isMine ? 'justify-end' : 'justify-start'}`}>
        {canSelect && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect?.(message.id);
            }}
            aria-label={isSelected ? 'Deselect message' : 'Select message'}
            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isSelected
                ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                : 'border-[var(--text-muted)] bg-[var(--surface-elevated)]'
            }`}
          >
            {isSelected && <Check className="w-3 h-3" />}
          </button>
        )}
      <div
        onDoubleClick={() => {
          if (!selectionMode && !message.isDeleted && !message.optimisticStatus) onReply(resolvedMessage);
        }}
        onTouchStart={() => {
          if (selectionMode || message.isDeleted || message.optimisticStatus) return;
          longPressTimerRef.current = window.setTimeout(() => {
            setShowReactions(true);
          }, 480);
        }}
        onTouchEnd={() => {
          if (longPressTimerRef.current) {
            window.clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
          }
        }}
        className={`relative min-w-0 max-w-[88%] sm:max-w-[74%] lg:max-w-[62%] ${
          reactionEntries.length > 0 ? 'mb-3.5' : ''
        }`}
      >
        {/* Hover action toolbar */}
        {!selectionMode && !message.isDeleted && message.optimisticStatus !== 'sending' && (
          <div
            className={`absolute top-1 z-20 flex items-center gap-1 transition-opacity ${
              showActions || showReactions
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
            } ${isMine ? '-left-16' : '-right-16'}`}
          >
            {allowReactions && (
              <button
                type="button"
                onClick={() => {
                  setShowActions(false);
                  setShowReactions((v) => !v);
                }}
                aria-label="React to message"
                className="w-7 h-7 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-sm flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <SmilePlus className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowReactions(false);
                setShowActions((v) => !v);
              }}
              aria-label="Message actions"
              className="w-7 h-7 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-sm flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick Reaction Picker + Full Emoji Button */}
        {showReactions && (
          <>
            <div
              className="fixed inset-0 z-20"
              onClick={() => {
                setShowReactions(false);
                setShowFullReactionPicker(false);
              }}
            />
            <div
              className={`absolute -top-11 z-30 flex items-center gap-1 px-2 py-1.5 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl ${
                isMine ? 'right-0' : 'left-0'
              }`}
            >
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setShowReactions(false);
                    setShowFullReactionPicker(false);
                    void toggleReaction(message.chatId, message.id, currentUid, emoji, myReaction);
                  }}
                  className={`w-8 h-8 rounded-full text-base flex items-center justify-center hover:scale-110 transition-transform cursor-pointer ${
                    myReaction === emoji ? 'bg-[var(--accent-soft)]' : ''
                  }`}
                >
                  {emoji}
                </button>
              ))}
              <button
                type="button"
                aria-label="More reaction emojis"
                onClick={() => setShowFullReactionPicker((v) => !v)}
                className="w-7 h-7 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {showFullReactionPicker && (
              <div className={`absolute top-1 z-40 ${isMine ? 'right-0' : 'left-0'}`}>
                <EmojiPickerPopover
                  compact
                  onSelect={(emoji) => {
                    setShowReactions(false);
                    setShowFullReactionPicker(false);
                    void toggleReaction(message.chatId, message.id, currentUid, emoji, myReaction);
                  }}
                  onClose={() => setShowFullReactionPicker(false)}
                />
              </div>
            )}
          </>
        )}

        {/* Message Context Dropdown */}
        {showActions && (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setShowActions(false)} />
            <div
              className={`absolute top-8 z-30 w-48 py-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl text-sm ${
                isMine ? 'right-0' : 'left-0'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setShowActions(false);
                  onReply(resolvedMessage);
                }}
                className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <Reply className="w-4 h-4 text-[var(--text-muted)]" />
                Reply
              </button>

              {allowForwarding && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    onForward(resolvedMessage);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Forward className="w-4 h-4 text-[var(--text-muted)]" />
                  Forward
                </button>
              )}

              {(message.type === 'text' || message.type === 'poll' || resolvedText.trim()) && (
                <button
                  type="button"
                  onClick={() => void handleCopyText()}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Copy className="w-4 h-4 text-[var(--text-muted)]" />
                  {copied ? 'Copied!' : 'Copy'}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowActions(false);
                  void toggleStarMessage(message.chatId, message.id, currentUid, isStarred);
                }}
                className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <Star className="w-4 h-4 text-[var(--text-muted)]" />
                {isStarred ? 'Unstar' : 'Star'}
              </button>

              {onPinMessage && !message.isDeleted && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    onPinMessage(resolvedMessage);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  {isPinned ? (
                    <PinOff className="w-4 h-4 text-[var(--text-muted)]" />
                  ) : (
                    <Pin className="w-4 h-4 text-[var(--text-muted)]" />
                  )}
                  {isPinned ? 'Unpin' : 'Pin message'}
                </button>
              )}

              {onRemindMe && !message.isDeleted && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    onRemindMe(resolvedMessage);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <BellRing className="w-4 h-4 text-[var(--text-muted)]" />
                  Remind me
                </button>
              )}

              {onMessageInfo && !message.isDeleted && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    onMessageInfo(resolvedMessage);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Info className="w-4 h-4 text-[var(--text-muted)]" />
                  Message info
                </button>
              )}

              {!selectionMode && !message.isDeleted && onEnterSelectMode && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    onEnterSelectMode(message.id);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <CheckSquare className="w-4 h-4 text-[var(--text-muted)]" />
                  Select
                </button>
              )}

              {aiEnabled && message.type === 'text' && !isDocumentMessage && resolvedText.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    void handleTranslateMessage();
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Languages className="w-4 h-4 text-[var(--text-muted)]" />
                  {translating ? 'Translating...' : 'Translate'}
                </button>
              )}

              {canAskAi && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    triggerAskAi();
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--accent-text)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  {message.type === 'audio' ? 'Transcribe' : 'Ask FortTran AI'}
                </button>
              )}

              {!isMine && !message.isDeleted && onReport && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    onReport(resolvedMessage);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-red-600 dark:text-red-400 hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Flag className="w-4 h-4" />
                  Report
                </button>
              )}

              {allowEditing &&
                isMine &&
                message.type === 'text' &&
                !isDocumentMessage &&
                !message.isDeleted && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    onEdit(resolvedMessage);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Pencil className="w-4 h-4 text-[var(--text-muted)]" />
                  Edit
                </button>
              )}

              {allowDeletion && isMine && !message.isDeleted && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    void softDeleteMessage(message.chatId, message.id);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-red-600 dark:text-red-400 hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
              )}
            </div>
          </>
        )}

        {/* Message Bubble */}
        <div
          className={`w-full min-w-0 overflow-hidden rounded-2xl shadow-[0_1px_2px_rgba(31,30,29,0.06)] ${
            compactDensity ? 'px-2.5 pt-1 pb-1' : 'px-3.5 pt-2 pb-1.5'
          } ${
            isMine
              ? `bg-[var(--bubble-sent)] text-[var(--bubble-sent-text)] border border-[var(--border-hairline)] ${
                  isFirstInCluster ? 'rounded-tr-xs' : ''
                }`
              : `bg-[var(--bubble-received)] border border-[var(--border-hairline)] text-[var(--text-primary)] ${
                  isFirstInCluster ? 'rounded-tl-xs' : ''
                }`
          }`}
        >
          {!isMine && chatType === 'group' && isFirstInCluster && (
            <p className="text-[12px] font-semibold text-[var(--accent-text)] mb-0.5 truncate">
              {message.senderName}
            </p>
          )}

          {message.isForwarded && !message.isDeleted && (
            <p className="inline-flex items-center gap-1 text-[11px] italic opacity-70 mb-0.5">
              <Forward className="w-3 h-3" />
              <span>Forwarded</span>
            </p>
          )}

          {message.replyToId && !message.isDeleted && (
            <button
              type="button"
              onClick={() => onJumpToMessage(message.replyToId)}
              className={`w-full text-left mb-1.5 px-2.5 py-1.5 rounded-xl border-l-2 transition-colors cursor-pointer ${
                isMine
                  ? 'bg-[var(--bubble-sent-chip)] hover:opacity-90 border-[var(--accent)]'
                  : 'bg-[var(--surface-subtle)] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] border-[var(--accent)]'
              }`}
            >
              <p
                className={`text-[11px] font-semibold truncate ${
                  isMine ? 'text-[var(--bubble-sent-link)]' : 'text-[var(--accent-text)]'
                }`}
              >
                {message.replyToSenderName}
              </p>
              <p
                className={`text-[12px] line-clamp-2 ${
                  isMine ? 'text-[var(--bubble-sent-muted)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                {stripLegacyPlaceholder(message.replyToText) || 'Previous message'}
              </p>
            </button>
          )}

          {message.isDeleted ? (
            <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-0.5 py-0.5">
              <p className="flex items-center gap-1.5 text-[14px] italic opacity-75">
                <Ban className="w-3.5 h-3.5 shrink-0" />
                <span>This message was deleted</span>
              </p>
              <span className="text-[10.5px] font-mono-tabular opacity-75 ml-auto select-none">
                {formatMessageTime(message.createdAt)}
              </span>
            </div>
          ) : message.type === 'image' && message.mediaUrl ? (
            <div className="space-y-1.5">
              {autoDownloadMedia || isMine || mediaLoadedManually ? (
                <button
                  type="button"
                  onClick={() => onOpenLightbox(message)}
                  aria-label="View full image"
                  className="block rounded-xl overflow-hidden bg-black/5 dark:bg-black/20 cursor-pointer"
                >
                  <img
                    src={optimizedMediaUrl(message.mediaUrl, {
                      width: dataSaverActive ? 480 : 1080,
                      quality: dataSaverActive ? 'eco' : 'good',
                    })}
                    alt={message.text || 'Shared photo'}
                    loading="lazy"
                    decoding="async"
                    className="max-h-[300px] w-full object-cover rounded-xl"
                  />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setMediaLoadedManually(true)}
                  className="w-full min-w-[200px] px-4 py-6 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex flex-col items-center justify-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--accent-text)] cursor-pointer transition-colors"
                >
                  <ImageIcon className="w-6 h-6" />
                  <span className="text-xs font-semibold">Tap to load photo</span>
                  <span className="text-[10.5px] text-[var(--text-muted)]">Data saver is on</span>
                </button>
              )}
              <div className="text-[var(--chat-font-size,14.5px)] leading-[1.45] whitespace-pre-wrap break-words after:content-[''] after:block after:clear-both">
                {resolvedText ? renderFormattedText(resolvedText, isMine, allowLinkPreviews) : null}
                <span className="float-right inline-flex items-center gap-1 ml-2.5 mt-1 select-none">
                  {isStarred && (
                    <Star className="w-3 h-3 fill-current opacity-70" aria-label="Starred" />
                  )}
                  <span className="text-[10.5px] font-mono-tabular opacity-75">
                    {formatMessageTime(message.createdAt)}
                  </span>
                  {renderStatusTicks()}
                </span>
              </div>
            </div>
          ) : message.type === 'audio' && message.mediaUrl ? (
            <div>
              {autoDownloadMedia || isMine || mediaLoadedManually || shouldAutoPlayVoice ? (
                <VoiceNotePlayer
                  src={message.mediaUrl}
                  durationSeconds={message.mediaDuration || 0}
                  isMine={isMine}
                  shouldAutoPlay={shouldAutoPlayVoice}
                  onAutoPlayHandled={() => onVoiceAutoPlayHandled?.(message.id)}
                  onEnded={() => onVoiceNoteEnded?.(message.id)}
                  onAskAi={canAskAi ? triggerAskAi : undefined}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setMediaLoadedManually(true)}
                  className="min-w-[215px] px-3 py-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center gap-2.5 text-left text-[var(--text-secondary)] hover:text-[var(--accent-text)] cursor-pointer transition-colors"
                >
                  <div className="w-8 h-8 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                    <Mic className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">Tap to load voice note</p>
                    <p className="text-[10.5px] font-mono-tabular text-[var(--text-muted)]">
                      {formatDuration(message.mediaDuration || 0)} · Data saver
                    </p>
                  </div>
                </button>
              )}
              <div className="flex items-center justify-end gap-1 mt-0.5 select-none">
                {isStarred && (
                  <Star className="w-3 h-3 fill-current opacity-70" aria-label="Starred" />
                )}
                <span className="text-[10.5px] font-mono-tabular opacity-75">
                  {formatMessageTime(message.createdAt)}
                </span>
                {renderStatusTicks()}
              </div>
            </div>
          ) : isDocumentMessage && message.mediaMime?.startsWith('video/') && message.mediaUrl ? (
            <div className="min-w-[220px] max-w-[320px] space-y-1.5">
              {autoDownloadMedia || isMine || mediaLoadedManually ? (
                <video
                  src={message.mediaUrl}
                  controls
                  playsInline
                  preload={dataSaverActive ? 'none' : 'metadata'}
                  poster={
                    isFreeHostUrl(message.mediaUrl)
                      ? optimizedMediaUrl(message.mediaUrl, { width: 480, quality: 'eco', poster: true })
                      : undefined
                  }
                  className="w-full max-h-[320px] rounded-xl bg-black"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setMediaLoadedManually(true)}
                  className="w-full px-4 py-6 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex flex-col items-center justify-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--accent-text)] cursor-pointer transition-colors"
                >
                  <Film className="w-6 h-6" />
                  <span className="text-xs font-semibold">Tap to load video</span>
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {dataSaverActive ? 'Data saver is on' : 'Auto-download is off'}
                  </span>
                </button>
              )}
              {resolvedText ? (
                <p className="text-[12.5px] opacity-85 whitespace-pre-wrap break-words">
                  {resolvedText.replace(/^🎬 /, '')}
                </p>
              ) : null}
              <div className="flex items-center justify-end gap-1 select-none">
                {isStarred && <Star className="w-3 h-3 fill-current opacity-70" aria-label="Starred" />}
                <span className="text-[10.5px] font-mono-tabular opacity-75">
                  {formatMessageTime(message.createdAt)}
                </span>
                {renderStatusTicks()}
              </div>
            </div>
          ) : isDocumentMessage && message.mediaMime?.startsWith('audio/') && message.mediaUrl ? (
            <div className="min-w-[220px] space-y-1.5">
              {autoDownloadMedia || isMine || mediaLoadedManually ? (
                <audio src={message.mediaUrl} controls preload="none" className="w-full" />
              ) : (
                <button
                  type="button"
                  onClick={() => setMediaLoadedManually(true)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
                >
                  <Mic className="w-4 h-4" /> Tap to load audio
                </button>
              )}
              {resolvedText ? (
                <p className="text-[12.5px] opacity-85 whitespace-pre-wrap break-words">{resolvedText}</p>
              ) : null}
              <div className="flex items-center justify-end gap-1 select-none">
                <span className="text-[10.5px] font-mono-tabular opacity-75">
                  {formatMessageTime(message.createdAt)}
                </span>
                {renderStatusTicks()}
              </div>
            </div>
          ) : isDocumentMessage ? (
            <div className="min-w-[210px] space-y-1.5">
              <a
                href={message.mediaUrl}
                download={message.mediaUrl?.startsWith('data:') ? `document_${message.id}` : undefined}
                target={message.mediaUrl?.startsWith('data:') ? undefined : '_blank'}
                rel="noopener noreferrer"
                className={`flex items-center justify-between gap-3 p-2.5 rounded-xl transition-colors ${
                  isMine
                    ? 'bg-[var(--bubble-sent-chip)] hover:opacity-85 text-[var(--bubble-sent-text)]'
                    : 'bg-[var(--surface-subtle)] hover:bg-black/[0.08] text-[var(--text-primary)]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-5 h-5 shrink-0" />
                  <span className="text-xs font-medium truncate">
                    {message.text || 'Attached document'}
                  </span>
                </div>
                <Download className="w-4 h-4 shrink-0 opacity-85" />
              </a>
              <div className="flex items-center justify-end gap-1 select-none">
                {isStarred && (
                  <Star className="w-3 h-3 fill-current opacity-70" aria-label="Starred" />
                )}
                <span className="text-[10.5px] font-mono-tabular opacity-75">
                  {formatMessageTime(message.createdAt)}
                </span>
                {renderStatusTicks()}
              </div>
            </div>
          ) : message.type === 'poll' ? (
            <div className="min-w-[230px] sm:min-w-[270px] py-0.5">
              <p className="text-[15px] font-semibold mb-2.5 leading-snug">
                {message.pollQuestion}
              </p>
              <div className="space-y-2">
                {message.pollOptions.map((option, idx) => {
                  const optionVotes = pollVotesEntries.filter(([, v]) => v === idx).length;
                  const pct = totalVotes > 0 ? Math.round((optionVotes / totalVotes) * 100) : 0;
                  const isChosen = myPollVote === idx;

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        void voteOnPoll(message.chatId, message.id, currentUid, idx, myPollVote)
                      }
                      className={`w-full text-left rounded-xl p-2 transition-colors cursor-pointer ${
                        isMine
                          ? 'bg-[var(--bubble-sent-chip)] hover:opacity-90'
                          : 'bg-[var(--surface-subtle)] hover:bg-black/[0.08] dark:hover:bg-white/[0.11]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[13px] mb-1">
                        <span className="flex items-center gap-2 font-medium min-w-0">
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                              isChosen
                                ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                : isMine
                                  ? 'border-[var(--bubble-sent-muted)]'
                                  : 'border-[var(--text-muted)]'
                            }`}
                          >
                            {isChosen && <Check className="w-3 h-3" />}
                          </span>
                          <span className="truncate">{option}</span>
                        </span>
                        <span className="text-xs font-mono-tabular opacity-80 shrink-0">
                          {optionVotes}
                        </span>
                      </div>
                      <div
                        className={`h-1.5 w-full rounded-full overflow-hidden ${
                          isMine ? 'bg-[var(--bubble-sent-chip)]' : 'bg-black/10 dark:bg-white/10'
                        }`}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300 bg-[var(--accent)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between gap-3 mt-2 select-none">
                <p className="text-[11px] font-mono-tabular opacity-80">
                  {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
                </p>
                <div className="flex items-center gap-1">
                  {isStarred && (
                    <Star className="w-3 h-3 fill-current opacity-70" aria-label="Starred" />
                  )}
                  <span className="text-[10.5px] font-mono-tabular opacity-75">
                    {formatMessageTime(message.createdAt)}
                  </span>
                  {renderStatusTicks()}
                </div>
              </div>
            </div>
          ) : soloEmojiCount > 0 ? (
            <div className="py-0.5 flex flex-col">
              <span className="text-[36px] leading-[1.2] tracking-wide select-text">
                {resolvedText.trim()}
              </span>
              <span className="inline-flex items-center justify-end gap-1 mt-1 select-none">
                {message.isEncrypted && (
                  <Lock className="w-2.5 h-2.5 opacity-60" aria-label="End-to-end encrypted" />
                )}
                {isStarred && (
                  <Star className="w-3 h-3 fill-current opacity-70" aria-label="Starred" />
                )}
                <span className="text-[10.5px] font-mono-tabular opacity-75">
                  {formatMessageTime(message.createdAt)}
                </span>
                {renderStatusTicks()}
              </span>
            </div>
          ) : (
            <div className="min-w-0 text-[var(--chat-font-size,14.5px)] leading-[1.45] whitespace-pre-wrap [overflow-wrap:anywhere] break-words after:content-[''] after:block after:clear-both">
              {renderFormattedText(resolvedText, isMine, allowLinkPreviews)}
              <span className="float-right inline-flex items-center gap-1 ml-2.5 mt-1.5 translate-y-0.5 select-none">
                {message.isEncrypted && (
                  <Lock className="w-2.5 h-2.5 opacity-60" aria-label="End-to-end encrypted" />
                )}
                {typeof message.expiresAtMs === 'number' && message.expiresAtMs > 0 && (
                  <Flame className="w-2.5 h-2.5 opacity-65" aria-label="Disappearing message" />
                )}
                {isPinned && (
                  <Pin className="w-2.5 h-2.5 opacity-70" aria-label="Pinned message" />
                )}
                {isStarred && (
                  <Star className="w-3 h-3 fill-current opacity-70" aria-label="Starred" />
                )}
                {message.isEdited && <span className="text-[10.5px] opacity-75">Edited</span>}
                <span className="text-[10.5px] font-mono-tabular opacity-75">
                  {formatMessageTime(message.createdAt)}
                </span>
                {renderStatusTicks()}
              </span>
            </div>
          )}

          {(translating || translatedText) && !message.isDeleted && (
            <div
              className={`mt-1.5 pt-1.5 border-t border-[var(--border-hairline)] text-xs flex items-start justify-between gap-2 ${
                isMine ? 'text-[var(--bubble-sent-muted)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-text)] flex items-center gap-1 mb-0.5">
                  <Languages className="w-3 h-3" />
                  Translated
                </p>
                <p className="leading-snug whitespace-pre-wrap break-words">
                  {translating ? 'Translating message...' : translatedText}
                </p>
              </div>
              {translatedText && (
                <button
                  type="button"
                  onClick={() => setTranslatedText(null)}
                  aria-label="Hide translation"
                  className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-black/10 shrink-0 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Reaction Chips */}
        {Object.keys(groupedReactions).length > 0 && !message.isDeleted && (
          <div
            className={`absolute -bottom-3.5 flex items-center gap-1 ${
              isMine ? 'right-2' : 'left-2'
            }`}
          >
            {Object.entries(groupedReactions).map(([emoji, count]) => (
              <button
                key={emoji}
                type="button"
                onClick={() =>
                  void toggleReaction(message.chatId, message.id, currentUid, emoji, myReaction)
                }
                className={`px-1.5 py-0.5 rounded-full text-xs shadow-sm border flex items-center gap-1 cursor-pointer ${
                  myReaction === emoji
                    ? 'bg-[var(--surface-selected)] border-[var(--accent)]/40 text-[var(--accent-text)]'
                    : 'bg-[var(--surface-elevated)] border-[var(--border-hairline)] text-[var(--text-primary)]'
                }`}
              >
                <span>{emoji}</span>
                {count > 1 && <span className="text-[10px] font-mono-tabular">{count}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      </div>
    </div>
  );
});
