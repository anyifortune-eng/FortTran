import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Check,
  CheckCheck,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  Forward,
  Globe,
  History,
  Image as ImageIcon,
  Languages,
  MessageSquareText,
  Mic,
  Paperclip,
  Pause,
  Play,
  Plus,
  Reply,
  RotateCw,
  Search,
  SendHorizontal,
  ShieldCheck,
  Square,
  Star,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatFileSize, prepareAiAttachmentFromFile } from '../lib/aiAttachments';
import { getProxiedImageUrl } from '../lib/imageProxy';
import { formatDuration, blobToDataUrl, pickAudioMimeType } from '../lib/media';
import {
  detectBlockedSecurityAction,
  detectForttranMode,
  type ForttranCapabilityMode,
} from '../lib/forttranAiSpec';
import { safeGetStorage, safeSetStorage } from '../lib/safeStorage';
import { sanitizeSafeUrl } from '../lib/sanitize';
import {
  createSmoothTypewriter,
  type SmoothTypewriterController,
} from '../lib/smoothTypewriter';
import {
  createAiPermissionRecord,
  fetchSingleChatMessagesForAi,
  findActiveHourlyReadPermission,
  logAiAuditEvent,
} from '../services/aiPermissionService';
import { aiRouterService } from '../services/aiRouterService';
import { sendTextMessage } from '../services/chatService';
import type {
  AiAttachment,
  AiChatMessage,
  AiHistoryTurn,
  AiReferenceImage,
  AiSession,
} from '../services/aiService';
import type { InboxItem } from '../types/chat';
import { Avatar } from './Avatar';
import { AiMarkdownRenderer } from './common/AiMarkdownRenderer';
import { FortTranLogo } from './common/FortTranLogo';
import { AiPermissionModal, type AiPermissionRequest } from './modals/AiPermissionModal';
import type { AiSeedPayload } from './chat/MessageBubble';

interface ForTranAiPaneProps {
  onBackMobile: () => void;
  seedInput?: string | AiSeedPayload | null;
  onClearSeed?: () => void;
  inboxItems?: InboxItem[];
  onSentImageToChat?: (chatId: string) => void;
}

const CAPABILITY_BADGES: Record<ForttranCapabilityMode, string> = {
  chat: 'Answer',
  translator: 'Translate',
  coding: 'Code',
  image: 'Image Prompt',
  in_app_read: 'Chat Read',
  in_app_send: 'Chat Send',
};

const STARTER_PROMPTS = [
  "Check today's latest Nigerian news headlines",
  'What is the current USD to Naira exchange rate?',
  'Write a React debounce hook in TypeScript with full working code',
  'Translate to Yoruba: Good morning, how is work going today?',
];

const CAPABILITY_HIGHLIGHTS = [
  {
    icon: Globe,
    title: 'Answers & Live Web',
    desc: 'Accurate explanations and current facts directly in English.',
  },
  {
    icon: Code2,
    title: 'Code & Debugging',
    desc: 'Working snippets, bug fixes, and clear setup steps.',
  },
  {
    icon: Languages,
    title: 'Translate & Draft',
    desc: 'Fast language translation, tone polish, and writing help.',
  },
  {
    icon: MessageSquareText,
    title: 'Permissioned Actions',
    desc: 'Reads or drafts for a specific chat only when you approve.',
  },
];

function createEmptySession(): AiSession {
  const now = Date.now();
  return {
    id: `ais_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'New AI Chat',
    mode: 'assistant',
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

function loadSessions(uid: string): AiSession[] {
  const rawSessions = safeGetStorage(`fortran_ai_sessions_${uid}`);
  if (rawSessions) {
    try {
      const parsed = JSON.parse(rawSessions) as AiSession[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.slice(0, 25);
      }
    } catch {
      // ignore
    }
  }
  return [createEmptySession()];
}

function saveSessionsSafely(uid: string, sessions: AiSession[]): void {
  const leanSessions = sessions.slice(0, 20).map((s, sIdx) => ({
    ...s,
    messages: s.messages.slice(-30).map((m) => {
      let safeAttachment = m.attachment;
      if (safeAttachment) {
        const hugeBlob = safeAttachment.dataUrl.length > 160_000 || (safeAttachment.extractedText?.length ?? 0) > 12_000;
        if (sIdx > 0 || hugeBlob) {
          safeAttachment = {
            kind: safeAttachment.kind,
            mimeType: safeAttachment.mimeType,
            fileName: safeAttachment.fileName,
            fileSizeBytes: safeAttachment.fileSizeBytes,
            duration: safeAttachment.duration,
            dataUrl: '',
          };
        }
      }
      return {
        ...m,
        generatedImageUrl: undefined,
        attachment: safeAttachment,
      };
    }),
  }));
  try {
    safeSetStorage(`fortran_ai_sessions_${uid}`, JSON.stringify(leanSessions));
  } catch {
    const minimal = leanSessions.map((s) => ({
      ...s,
      messages: s.messages.slice(-12).map((m) => ({
        ...m,
        attachment: m.attachment
          ? {
              kind: m.attachment.kind,
              mimeType: m.attachment.mimeType,
              fileName: m.attachment.fileName,
              fileSizeBytes: m.attachment.fileSizeBytes,
              dataUrl: '',
            }
          : undefined,
      })),
    }));
    safeSetStorage(`fortran_ai_sessions_${uid}`, JSON.stringify(minimal));
  }
}

function isStaleSearchRefusal(text: string): boolean {
  return /do not have live browsing in this chat|cannot confirm the current value|google_search tool is not available|live web browsing is not available/i.test(
    text,
  );
}

/**
 * Builds strictly alternating user -> model pairs from completed messages.
 * Drops empty bubbles, stale search-refusal turns, and trailing unanswered user prompts.
 */
function buildCompletedAlternatingHistory(messages: AiChatMessage[]): AiHistoryTurn[] {
  const normalized: AiHistoryTurn[] = [];
  for (const msg of messages) {
    const text = (msg.text || '').trim();
    if (!text) continue;
    const role: 'user' | 'model' = msg.role === 'model' ? 'model' : 'user';
    if (role === 'model' && isStaleSearchRefusal(text)) {
      if (normalized[normalized.length - 1]?.role === 'user') {
        normalized.pop();
      }
      continue;
    }
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === role) {
      normalized[normalized.length - 1] = { role, text };
    } else {
      normalized.push({ role, text });
    }
  }
  while (normalized.length > 0 && normalized[0].role === 'model') {
    normalized.shift();
  }
  while (normalized.length > 0 && normalized[normalized.length - 1].role === 'user') {
    normalized.pop();
  }
  return normalized.slice(-10);
}

function InlineAiAudioPreview({ attachment }: { attachment: AiAttachment }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);

  return (
    <div className="mb-2 px-2.5 py-2 rounded-xl bg-[var(--bubble-sent-chip)] flex items-center gap-2.5">
      <audio
        ref={audioRef}
        src={attachment.dataUrl}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <button
        type="button"
        onClick={() => {
          const el = audioRef.current;
          if (!el) return;
          if (playing) el.pause();
          else void el.play().catch(() => {});
        }}
        aria-label={playing ? 'Pause voice attachment' : 'Play voice attachment'}
        className="w-8 h-8 rounded-full bg-[var(--accent)] text-white flex items-center justify-center shrink-0 cursor-pointer"
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>
      <div className="min-w-0">
        <p className="text-xs font-medium">Voice note attached</p>
        <p className="text-[11px] font-mono-tabular opacity-80">
          {formatDuration(attachment.duration || 0)}
        </p>
      </div>
    </div>
  );
}

function matchInboxChat(prompt: string, inboxItems: InboxItem[]): InboxItem | null {
  const lower = prompt.toLowerCase();
  const sorted = [...inboxItems].sort((a, b) => b.title.length - a.title.length);
  for (const item of sorted) {
    const cleanTitle = item.title.trim().toLowerCase();
    if (cleanTitle.length >= 2 && lower.includes(cleanTitle)) {
      return item;
    }
  }
  return null;
}

function extractExactSendText(prompt: string, targetTitle: string): string {
  const quoted = /["“]([^"”]+)["”]/.exec(prompt);
  if (quoted?.[1]) return quoted[1].trim();

  const colonIdx = prompt.indexOf(':');
  if (colonIdx !== -1 && colonIdx < prompt.length - 1) {
    return prompt.slice(colonIdx + 1).trim();
  }

  const sayingMatch = /\b(?:saying|that)\s+([\s\S]+)$/i.exec(prompt);
  if (sayingMatch?.[1]) return sayingMatch[1].trim();

  const escapedTitle = targetTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const afterTarget = new RegExp(`\\b${escapedTitle}\\b\\s+([\\s\\S]+)$`, 'i').exec(prompt);
  if (afterTarget?.[1]) return afterTarget[1].trim();

  return prompt
    .replace(/^(?:send message to|send to group|send this message|send it to)\s*/i, '')
    .trim();
}

function formatAiDateDivider(timestampMs: number): string {
  const target = new Date(timestampMs);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfTarget) / 86_400_000);
  if (dayDiff === 0) return 'Today';
  if (dayDiff === 1) return 'Yesterday';
  return target.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatAiBubbleTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ForTranAiPane({
  onBackMobile,
  seedInput,
  onClearSeed,
  inboxItems = [],
  onSentImageToChat,
}: ForTranAiPaneProps) {
  const { profile, settings, systemConfig } = useAuth();
  const uid = profile?.uid ?? 'guest';

  const [sessions, setSessions] = useState<AiSession[]>(() => loadSessions(uid));
  const [activeSessionId, setActiveSessionId] = useState<string>(() => loadSessions(uid)[0].id);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  const [draft, setDraft] = useState('');
  const [pendingAttachment, setPendingAttachment] = useState<AiAttachment | null>(null);
  const [replyingTo, setReplyingTo] = useState<AiChatMessage['replyTo'] | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<AiChatMessage | null>(null);
  const [forwardSearch, setForwardSearch] = useState('');
  const [forwardingBusy, setForwardingBusy] = useState(false);
  const [forwardNotice, setForwardNotice] = useState<string | null>(null);
  const [inspectedRefImage, setInspectedRefImage] = useState<AiReferenceImage | null>(null);
  const [lightboxUseDirectUrl, setLightboxUseDirectUrl] = useState(false);
  const [copiedLightboxUrl, setCopiedLightboxUrl] = useState(false);
  const [showChatSearch, setShowChatSearch] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [showStarredOnly, setShowStarredOnly] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [thinking, setThinking] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [attachAccept, setAttachAccept] = useState(
    'image/*,.pdf,.txt,.md,.markdown,.csv,.tsv,.json,.js,.jsx,.ts,.tsx,.py,.html,.htm,.css,.scss,.sql,.xml,.yaml,.yml,.log,audio/*',
  );
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [pendingPermission, setPendingPermission] = useState<{
    request: AiPermissionRequest;
    resolve: (decision: 'once' | 'hour' | 'deny' | 'expired') => void;
  } | null>(null);
  const [chatPickerPrompt, setChatPickerPrompt] = useState<{
    mode: 'in_app_read' | 'in_app_send';
    prompt: string;
    sessionId: string;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const attachPopoverRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);
  const typewriterRef = useRef<SmoothTypewriterController | null>(null);
  const requestSeqRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId],
  );
  const messages = activeSession?.messages ?? [];
  const effectiveWebSearch = systemConfig.allowAiWebSearch && webSearchEnabled;

  useEffect(() => {
    const loaded = loadSessions(uid);
    setSessions(loaded);
    setActiveSessionId(loaded[0].id);
  }, [uid]);

  useEffect(() => {
    if (streamingMsgId) return;
    saveSessionsSafely(uid, sessions);
  }, [sessions, uid, streamingMsgId]);

  useEffect(() => {
    if (!seedInput) return;
    if (typeof seedInput === 'string') {
      setDraft(`Explain or help me reply to this message:\n"${seedInput}"`);
    } else {
      if (seedInput.text) setDraft(seedInput.text);
      if (seedInput.mediaUrl && seedInput.kind) {
        setPendingAttachment({
          kind: seedInput.kind,
          dataUrl: seedInput.mediaUrl,
          mimeType:
            seedInput.mediaMime || (seedInput.kind === 'image' ? 'image/webp' : 'audio/webm'),
          duration: seedInput.duration,
        });
      }
    }
    onClearSeed?.();
  }, [seedInput, onClearSeed]);

  const streamingTextLen = useMemo(() => {
    if (!streamingMsgId) return 0;
    return messages.find((m) => m.id === streamingMsgId)?.text.length ?? 0;
  }, [messages, streamingMsgId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || showChatSearch || showStarredOnly) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distFromBottom < 220 || messages.length <= 2) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, thinking, continuing, streamingMsgId, streamingTextLen, error, showChatSearch, showStarredOnly]);

  const handleFeedScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distFromBottom > 180);
  };

  const scrollFeedToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  const visibleMessages = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    return messages.filter((msg) => {
      if (showStarredOnly && !msg.isStarred) return false;
      if (q && !msg.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [messages, chatSearchQuery, showStarredOnly]);

  const starredCount = useMemo(
    () => messages.filter((m) => m.isStarred).length,
    [messages],
  );

  const handleToggleStar = (msgId: string) => {
    if (!activeSession) return;
    updateSession(activeSession.id, (s) => ({
      ...s,
      messages: s.messages.map((m) =>
        m.id === msgId ? { ...m, isStarred: !m.isStarred } : m,
      ),
    }));
  };

  const handleToggleReaction = (msgId: string, emoji: string) => {
    if (!activeSession) return;
    updateSession(activeSession.id, (s) => ({
      ...s,
      messages: s.messages.map((m) =>
        m.id === msgId
          ? { ...m, reaction: m.reaction === emoji ? undefined : emoji }
          : m,
      ),
    }));
  };

  const stopRecordingCleanup = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordingSec(0);
  };

  useEffect(() => {
    if (!showAttachMenu) return;
    const onOutsideClick = (ev: MouseEvent) => {
      if (attachPopoverRef.current && !attachPopoverRef.current.contains(ev.target as Node)) {
        setShowAttachMenu(false);
      }
    };
    window.addEventListener('mousedown', onOutsideClick);
    return () => window.removeEventListener('mousedown', onOutsideClick);
  }, [showAttachMenu]);

  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      activeAbortRef.current?.abort();
      typewriterRef.current?.cancel();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopRecordingCleanup();
    };
  }, []);

  const updateSession = (
    sessionId: string,
    updater: (session: AiSession) => AiSession,
  ) => {
    setSessions((prev) => {
      const next = prev.map((s) => (s.id === sessionId ? updater(s) : s));
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
  };

  const appendModelMessage = (
    sessionId: string,
    text: string,
    detectedMode: ForttranCapabilityMode = 'chat',
  ) => {
    updateSession(sessionId, (s) => ({
      ...s,
      updatedAt: Date.now(),
      messages: [
        ...s.messages,
        {
          id: `ai_m_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          role: 'model',
          text,
          detectedMode,
          createdAt: Date.now(),
        },
      ],
    }));
  };

  const typeOutModelMessage = async (
    sessionId: string,
    fullText: string,
    detectedMode: ForttranCapabilityMode,
  ) => {
    typewriterRef.current?.cancel();
    const msgId = `ai_m_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setStreamingMsgId(msgId);
    updateSession(sessionId, (s) => ({
      ...s,
      updatedAt: Date.now(),
      messages: [
        ...s.messages,
        {
          id: msgId,
          role: 'model',
          text: '',
          detectedMode,
          createdAt: Date.now(),
        },
      ],
    }));

    const typewriter = createSmoothTypewriter((visibleText) => {
      updateSession(sessionId, (s) => ({
        ...s,
        updatedAt: Date.now(),
        messages: s.messages.map((m) => (m.id === msgId ? { ...m, text: visibleText } : m)),
      }));
    });
    typewriterRef.current = typewriter;
    typewriter.pushTarget(fullText);
    await typewriter.finish(fullText);
    if (typewriterRef.current === typewriter) {
      typewriterRef.current = null;
    }
    setStreamingMsgId((curr) => (curr === msgId ? null : curr));
  };

  const askPermission = (request: AiPermissionRequest) =>
    new Promise<'once' | 'hour' | 'deny' | 'expired'>((resolve) => {
      setPendingPermission({ request, resolve });
    });

  const handleStopGeneration = () => {
    requestSeqRef.current += 1;
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
    typewriterRef.current?.cancel();
    typewriterRef.current = null;
    setThinking(false);
    setContinuing(false);
    setStreamingMsgId(null);
  };

  const handleNewChat = () => {
    handleStopGeneration();
    const emptyExisting = sessions.find((s) => s.messages.length === 0);
    if (emptyExisting) {
      setActiveSessionId(emptyExisting.id);
      setError(null);
      setLastFailedPrompt(null);
      setShowHistoryDrawer(false);
      return;
    }
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setError(null);
    setLastFailedPrompt(null);
    setPendingAttachment(null);
    setShowHistoryDrawer(false);
  };

  const handleDeleteSession = (sessionId: string) => {
    if (activeSessionId === sessionId) {
      handleStopGeneration();
    }
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== sessionId);
      if (remaining.length === 0) {
        const fresh = createEmptySession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (activeSessionId === sessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const processSelectedFile = async (file: File) => {
    setError(null);
    setShowAttachMenu(false);
    try {
      const prepared = await prepareAiAttachmentFromFile(file);
      setPendingAttachment(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach that file.');
    }
  };

  const handleAttachFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processSelectedFile(file);
  };

  const triggerFilePicker = (acceptFilter: string) => {
    setAttachAccept(acceptFilter);
    setShowAttachMenu(false);
    window.setTimeout(() => {
      if (fileInputRef.current) {
        fileInputRef.current.accept = acceptFilter;
        fileInputRef.current.click();
      }
    }, 0);
  };

  const handleComposerDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    if (!isBusy && !isRecording) {
      setIsDraggingFile(true);
    }
  };

  const handleComposerDragLeave = () => {
    setIsDraggingFile(false);
  };

  const handleComposerDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (isBusy || isRecording) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processSelectedFile(file);
    }
  };

  const handleToggleAudioRecording = async () => {
    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Audio recording is not supported in this browser.');
      return;
    }

    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const mimeType = pickAudioMimeType();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 24000,
      });

      recordChunksRef.current = [];
      recordStartRef.current = Date.now();
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const duration = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const chunks = [...recordChunksRef.current];
        const recordedMime = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
        stopRecordingCleanup();
        if (chunks.length === 0) return;

        try {
          const blob = new Blob(chunks, { type: recordedMime });
          const dataUrl = await blobToDataUrl(blob);
          setPendingAttachment({
            kind: 'audio',
            dataUrl,
            mimeType: recordedMime,
            duration,
          });
        } catch {
          setError('Unable to encode recorded voice note.');
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSec(0);
      recordTimerRef.current = window.setInterval(() => {
        const sec = Math.floor((Date.now() - recordStartRef.current) / 1000);
        setRecordingSec(sec);
        if (sec >= 45 && mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, 250);
    } catch {
      stopRecordingCleanup();
      setError('Microphone access is needed to record voice notes for AI.');
    }
  };

  const executeChatReadWithPermission = async (
    targetChat: InboxItem,
    question: string,
    sessionId: string,
  ) => {
    setThinking(true);
    try {
      let permId = (await findActiveHourlyReadPermission(uid, targetChat.chatId))?.id;
      if (!permId) {
        setThinking(false);
        const decision = await askPermission({
          permissionType: 'read',
          chatId: targetChat.chatId,
          chatTitle: targetChat.title,
          isGroup: targetChat.type === 'group',
          targetSummary: `Allow Forttran AI to read "${targetChat.title}" to answer: "${question}"`,
        });

        if (decision === 'deny' || decision === 'expired') {
          if (profile) {
            await createAiPermissionRecord({
              userId: uid,
              chatId: targetChat.chatId,
              permissionType: 'read',
              status: 'denied',
              durationMs: 0,
            });
          }
          appendModelMessage(
            sessionId,
            decision === 'expired'
              ? 'Permission expired. Request again if needed.'
              : 'Permission denied. I did not read that chat.',
            'in_app_read',
          );
          return;
        }

        const durationMs = decision === 'hour' ? 60 * 60 * 1000 : 5 * 60 * 1000;
        permId = await createAiPermissionRecord({
          userId: uid,
          chatId: targetChat.chatId,
          permissionType: 'read',
          status: 'allowed',
          durationMs,
        });
        setThinking(true);
      }

      const singleChatMsgs = await fetchSingleChatMessagesForAi(targetChat.chatId, 40);
      const res = await aiRouterService.runPermittedAction<{
        ok: boolean;
        answer: string;
      }>({
        uid,
        enabled: systemConfig.allowAiAssistant,
        dailyLimit: systemConfig.aiDailyLimit,
        payload: {
          action: 'read',
          permissionId: permId,
          chatId: targetChat.chatId,
          chatTitle: targetChat.title,
          question,
          messages: singleChatMsgs,
        },
      });
      setThinking(false);
      await typeOutModelMessage(sessionId, res.answer, 'in_app_read');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that chat.');
    } finally {
      setThinking(false);
    }
  };

  const executeChatSendWithPermission = async (
    targetChat: InboxItem,
    rawPrompt: string,
    sessionId: string,
  ) => {
    const exactMessage = extractExactSendText(rawPrompt, targetChat.title);
    if (!exactMessage) {
      appendModelMessage(
        sessionId,
        `Tell me the exact message you want to send to ${targetChat.title}.`,
        'in_app_send',
      );
      return;
    }

    const decision = await askPermission({
      permissionType: 'send',
      chatId: targetChat.chatId,
      chatTitle: targetChat.title,
      isGroup: targetChat.type === 'group',
      targetSummary: `Confirm sending this message inside FortTran App ONLY:`,
      exactMessageText: exactMessage,
    });

    if (decision === 'deny' || decision === 'expired') {
      if (profile) {
        await createAiPermissionRecord({
          userId: uid,
          chatId: targetChat.chatId,
          permissionType: 'send',
          status: 'denied',
          durationMs: 0,
        });
      }
      appendModelMessage(
        sessionId,
        decision === 'expired'
          ? 'Permission expired. Request again if needed.'
          : 'Permission denied. Nothing sent.',
        'in_app_send',
      );
      return;
    }

    setThinking(true);
    try {
      const permId = await createAiPermissionRecord({
        userId: uid,
        chatId: targetChat.chatId,
        permissionType: 'send',
        status: 'allowed',
        durationMs: 5 * 60 * 1000,
      });

      const sendRes = await aiRouterService.runPermittedAction<{
        ok: boolean;
        messageId: string;
        sentAt: string;
      }>({
        uid,
        enabled: systemConfig.allowAiAssistant,
        dailyLimit: systemConfig.aiDailyLimit,
        payload: {
          action: 'send',
          permissionId: permId,
          chatId: targetChat.chatId,
          chatTitle: targetChat.title,
          messageText: exactMessage,
          senderName: profile?.displayName || 'FortTran User',
          senderPhotoURL: profile?.photoURL || '',
        },
      });

      appendModelMessage(
        sessionId,
        `Message sent to ${targetChat.title} inside FortTran App.\nMessage ID: ${sendRes.messageId}`,
        'in_app_send',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setThinking(false);
    }
  };

  const sendPrompt = async (
    textOverride?: string,
    options?: { baseMessages?: AiChatMessage[] },
  ) => {
    if (!activeSession) return;
    const rawPrompt = (textOverride ?? draft).trim();
    const attachment = textOverride ? undefined : pendingAttachment ?? undefined;
    if (!rawPrompt && !attachment) return;

    // Cancel any in-flight turn so stale callbacks cannot leak into this new turn
    activeAbortRef.current?.abort();
    typewriterRef.current?.cancel();
    const reqId = ++requestSeqRef.current;
    const abortController = new AbortController();
    activeAbortRef.current = abortController;

    setError(null);
    setLastFailedPrompt(null);
    const activeReplyQuote = textOverride ? null : replyingTo;
    if (!textOverride) {
      setDraft('');
      setPendingAttachment(null);
      setReplyingTo(null);
    }

    const fileTitle = attachment?.fileName ? `"${attachment.fileName}"` : 'this file';
    const displayPrompt =
      rawPrompt ||
      (attachment?.kind === 'audio'
        ? 'Transcribe this single voice note'
        : attachment?.kind === 'document' || attachment?.kind === 'text'
          ? `Read and analyze ${fileTitle}`
          : 'Read and describe this image');

    const promptSentToModel = activeReplyQuote
      ? `Regarding this earlier message ("${activeReplyQuote.snippet}"):\n\n${displayPrompt}`
      : displayPrompt;

    const priorMessages = options?.baseMessages ?? activeSession.messages;
    const completedHistoryTurns = buildCompletedAlternatingHistory(priorMessages);

    const userMsg: AiChatMessage = {
      id: `ai_u_${Date.now()}`,
      role: 'user',
      text: displayPrompt,
      ...(attachment ? { attachment } : {}),
      ...(activeReplyQuote ? { replyTo: activeReplyQuote } : {}),
      createdAt: Date.now(),
    };

    const sessionId = activeSession.id;
    const autoTitle =
      priorMessages.length === 0
        ? displayPrompt.slice(0, 42) || 'New AI Chat'
        : activeSession.title;

    updateSession(sessionId, (s) => ({
      ...s,
      title: autoTitle,
      updatedAt: Date.now(),
      messages: [...priorMessages, userMsg],
    }));

    // Level 4 NEVER ALLOW hard guard
    const blockCheck = detectBlockedSecurityAction(displayPrompt);
    if (blockCheck.blocked) {
      await logAiAuditEvent({
        userId: uid,
        chatId: 'forttran_ai',
        action: 'blocked_security_request',
        permissionType: 'blocked',
        status: 'blocked',
        details: displayPrompt.slice(0, 200),
      });
      appendModelMessage(sessionId, blockCheck.message, 'chat');
      return;
    }

    const autoMode = detectForttranMode(displayPrompt);

    // Single voice note transcription via server speech pipeline
    if (attachment?.kind === 'audio' && !rawPrompt) {
      setThinking(true);
      try {
        const res = await aiRouterService.runPermittedAction<{
          ok: boolean;
          transcript: string;
        }>({
          uid,
          enabled: systemConfig.allowAiAssistant,
          dailyLimit: systemConfig.aiDailyLimit,
          payload: {
            action: 'transcribe',
            mediaUrl: attachment.dataUrl,
            mediaMime: attachment.mimeType,
          },
        });
        if (requestSeqRef.current !== reqId) return;
        setThinking(false);
        await typeOutModelMessage(
          sessionId,
          `Read 1 attached voice note:\n\n"${res.transcript}"`,
          'in_app_read',
        );
      } catch (err) {
        if (requestSeqRef.current === reqId) {
          setError(err instanceof Error ? err.message : 'Unable to transcribe voice note.');
        }
      } finally {
        if (requestSeqRef.current === reqId) {
          setThinking(false);
        }
      }
      return;
    }

    // Handle In-App Send via Level 3 strict permission
    if (autoMode === 'in_app_send') {
      const target = matchInboxChat(displayPrompt, inboxItems);
      if (!target) {
        if (inboxItems.length === 0) {
          appendModelMessage(sessionId, 'You do not have any chats open yet to send a message to.', 'in_app_send');
          return;
        }
        setChatPickerPrompt({ mode: 'in_app_send', prompt: displayPrompt, sessionId });
        return;
      }
      await executeChatSendWithPermission(target, displayPrompt, sessionId);
      return;
    }

    // Handle In-App Read via Level 1 permission
    if (autoMode === 'in_app_read' && !attachment) {
      const target = matchInboxChat(displayPrompt, inboxItems);
      if (!target) {
        if (inboxItems.length === 0) {
          appendModelMessage(sessionId, 'You do not have any chats yet to read.', 'in_app_read');
          return;
        }
        setChatPickerPrompt({ mode: 'in_app_read', prompt: displayPrompt, sessionId });
        return;
      }
      await executeChatReadWithPermission(target, displayPrompt, sessionId);
      return;
    }

    // Streaming AI turn with isolated request ID & smooth typewriter pacing
    setThinking(true);
    setContinuing(false);

    const streamId = `ai_m_${Date.now()}_${reqId}`;
    const modelMsg: AiChatMessage = {
      id: streamId,
      role: 'model',
      text: '',
      detectedMode: autoMode,
      createdAt: Date.now(),
    };

    setStreamingMsgId(streamId);
    updateSession(sessionId, (s) => ({
      ...s,
      updatedAt: Date.now(),
      messages: [...s.messages, modelMsg],
    }));

    const typewriter = createSmoothTypewriter((visibleText) => {
      if (requestSeqRef.current !== reqId) return;
      updateSession(sessionId, (s) => ({
        ...s,
        messages: s.messages.map((m) => (m.id === streamId ? { ...m, text: visibleText } : m)),
      }));
    });
    typewriterRef.current = typewriter;

    try {
      const finalResult = await aiRouterService.streamChat({
        uid,
        enabled: systemConfig.allowAiAssistant,
        dailyLimit: systemConfig.aiDailyLimit,
        prompt: promptSentToModel,
        history: completedHistoryTurns,
        attachment,
        enableWebSearch: effectiveWebSearch,
        signal: abortController.signal,
        onMeta: (meta) => {
          if (requestSeqRef.current !== reqId) return;
          updateSession(sessionId, (s) => ({
            ...s,
            messages: s.messages.map((m) =>
              m.id === streamId ? { ...m, detectedMode: meta.mode } : m,
            ),
          }));
        },
        onStatus: (status) => {
          if (requestSeqRef.current !== reqId) return;
          setContinuing(status === 'continuing');
        },
        onReferences: (refs) => {
          if (requestSeqRef.current !== reqId) return;
          updateSession(sessionId, (s) => ({
            ...s,
            messages: s.messages.map((m) =>
              m.id === streamId ? { ...m, references: refs } : m,
            ),
          }));
        },
        onChunk: (partial) => {
          if (requestSeqRef.current !== reqId) return;
          typewriter.pushTarget(partial);
        },
      });

      if (requestSeqRef.current !== reqId) return;

      await typewriter.finish(finalResult.text);
      if (requestSeqRef.current !== reqId) return;

      setContinuing(false);
      updateSession(sessionId, (s) => ({
        ...s,
        updatedAt: Date.now(),
        messages: s.messages.map((m) =>
          m.id === streamId
            ? {
                ...m,
                text: finalResult.text,
                detectedMode: finalResult.mode || m.detectedMode,
                references: finalResult.references || m.references,
              }
            : m,
        ),
      }));
    } catch (err) {
      typewriter.cancel();
      if (requestSeqRef.current !== reqId) return;

      const isUserAbort = err instanceof DOMException && err.name === 'AbortError';
      updateSession(sessionId, (s) => ({
        ...s,
        messages: s.messages.filter((m) => !(m.id === streamId && !m.text.trim())),
      }));

      if (!isUserAbort) {
        setLastFailedPrompt(displayPrompt);
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reach FortTran AI right now. Please try again.',
        );
      }
    } finally {
      if (requestSeqRef.current === reqId) {
        if (activeAbortRef.current === abortController) {
          activeAbortRef.current = null;
        }
        if (typewriterRef.current === typewriter) {
          typewriterRef.current = null;
        }
        setThinking(false);
        setContinuing(false);
        setStreamingMsgId((curr) => (curr === streamId ? null : curr));
      }
    }
  };

  const handleRegenerate = (modelMsgId: string) => {
    if (!activeSession || thinking || streamingMsgId) return;
    const idx = activeSession.messages.findIndex((m) => m.id === modelMsgId);
    if (idx <= 0) return;
    let userIdx = idx - 1;
    while (userIdx >= 0 && activeSession.messages[userIdx].role !== 'user') {
      userIdx -= 1;
    }
    if (userIdx < 0) return;
    const promptToRetry = activeSession.messages[userIdx].text;
    const trimmedBase = activeSession.messages.slice(0, userIdx);
    void sendPrompt(promptToRetry, { baseMessages: trimmedBase });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!thinking && !streamingMsgId) {
        void sendPrompt();
      }
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const filteredSessions = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.text.toLowerCase().includes(q)),
    );
  }, [sessions, historySearch]);

  const filteredForwardChats = useMemo(() => {
    const q = forwardSearch.trim().toLowerCase();
    return inboxItems.filter((item) => !q || item.title.toLowerCase().includes(q));
  }, [inboxItems, forwardSearch]);

  const handleQuoteReply = (msg: AiChatMessage) => {
    const snippet = msg.text.replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!snippet) return;
    setReplyingTo({
      id: msg.id,
      senderLabel: msg.role === 'model' ? 'FortTran AI' : 'You',
      snippet: snippet.length >= 140 ? `${snippet}...` : snippet,
    });
    window.setTimeout(() => composerInputRef.current?.focus(), 0);
  };

  const handleForwardToChat = async (target: InboxItem) => {
    if (!forwardingMsg || !profile || forwardingBusy) return;
    setForwardingBusy(true);
    try {
      const timerSec = systemConfig.allowDisappearingMessages
        ? settings.disappearingTimerSec || systemConfig.defaultDisappearingTimerSec || 0
        : 0;
      const expiresAtMs = timerSec > 0 ? Date.now() + timerSec * 1000 : undefined;

      await sendTextMessage({
        chatId: target.chatId,
        sender: profile,
        text: forwardingMsg.text,
        members: [],
        peerUid: target.peerUid || undefined,
        isForwarded: true,
        expiresAtMs,
      });
      setForwardingMsg(null);
      setForwardSearch('');
      setForwardNotice(`Forwarded to ${target.title}`);
      window.setTimeout(() => setForwardNotice(null), 2600);
      onSentImageToChat?.(target.chatId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not forward message to chat.');
    } finally {
      setForwardingBusy(false);
    }
  };

  const isBusy = thinking || Boolean(streamingMsgId);

  return (
    <section
      aria-label="FortTran AI Assistant"
      className="flex-1 h-full flex min-w-0 relative chat-canvas-grid overflow-hidden"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={attachAccept}
        onChange={(e) => void handleAttachFile(e)}
        className="hidden"
      />

      {showHistoryDrawer && (
        <aside
          aria-label="AI conversation history"
          className="w-72 shrink-0 h-full flex flex-col bg-[var(--surface-panel)] border-r border-[var(--border-hairline)] z-20"
        >
          <div className="h-[60px] px-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
            <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
              AI Conversations
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
              <button
                type="button"
                onClick={() => setShowHistoryDrawer(false)}
                aria-label="Close AI history"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-2.5 border-b border-[var(--border-hairline)]">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search conversations..."
                className="w-full h-8 pl-8 pr-3 rounded-xl bg-[var(--surface-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto chat-scroll p-2 space-y-1">
            {filteredSessions.map((session) => {
              const selected = session.id === activeSession?.id;
              return (
                <div
                  key={session.id}
                  className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-xl transition-colors ${
                    selected
                      ? 'bg-[var(--surface-selected)] text-[var(--accent-text)]'
                      : 'hover:bg-[var(--surface-subtle)] text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (session.id !== activeSessionId) {
                        handleStopGeneration();
                        setActiveSessionId(session.id);
                        setError(null);
                      }
                      if (window.innerWidth < 1024) setShowHistoryDrawer(false);
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="text-xs font-semibold truncate">{session.title}</p>
                    <p className="text-[11px] opacity-70 truncate mt-0.5">
                      {session.messages.length} msgs ·{' '}
                      {new Date(session.updatedAt).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSession(session.id)}
                    aria-label={`Delete AI thread ${session.title}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </aside>
      )}

      <div className="flex-1 h-full flex flex-col min-w-0">
        <header className="h-[60px] px-3 sm:px-5 bg-[var(--surface-panel)] backdrop-blur-xl border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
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
              onClick={() => setShowHistoryDrawer((v) => !v)}
              title="Conversation history"
              aria-label="Toggle AI conversation history"
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                showHistoryDrawer
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <History className="w-4 h-4" />
            </button>

            <FortTranLogo size={36} variant="ai" />

            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)] truncate leading-tight">
                FortTran AI
              </h2>
              <p className="text-[12px] text-[var(--text-muted)] truncate leading-tight mt-0.5">
                {effectiveWebSearch
                  ? 'Web Search · Files up to 10 MB · Code'
                  : 'Answers, Files up to 10 MB & Translate'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setShowStarredOnly((v) => !v)}
                  title={showStarredOnly ? 'Show all messages' : 'Show starred answers'}
                  aria-label="Toggle starred AI messages"
                  className={`h-9 px-2.5 rounded-xl inline-flex items-center gap-1 text-xs font-medium cursor-pointer transition-colors ${
                    showStarredOnly
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--accent)]/30'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${showStarredOnly ? 'fill-current' : ''}`} />
                  {starredCount > 0 && (
                    <span className="font-mono-tabular text-[11px]">{starredCount}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowChatSearch((v) => !v);
                    setChatSearchQuery('');
                  }}
                  title="Search this AI conversation"
                  aria-label="Search AI conversation"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                    showChatSearch
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <Search className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleNewChat}
              title="New AI conversation"
              aria-label="Start new AI chat"
              className="h-9 px-3.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium bg-[var(--surface-subtle)] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Chat</span>
            </button>
          </div>
        </header>

        {showChatSearch && (
          <div className="px-4 py-2 bg-[var(--surface-panel)] border-b border-[var(--border-hairline)] flex items-center gap-2 shrink-0 z-10">
            <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={chatSearchQuery}
              onChange={(e) => setChatSearchQuery(e.target.value)}
              placeholder="Search answers and links in this chat..."
              autoFocus
              className="flex-1 min-w-0 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            {chatSearchQuery && (
              <span className="text-xs font-mono-tabular text-[var(--text-muted)] shrink-0">
                {visibleMessages.length} found
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setShowChatSearch(false);
                setChatSearchQuery('');
              }}
              aria-label="Close AI search"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="relative flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
        <div
          ref={scrollRef}
          onScroll={handleFeedScroll}
          className="flex-1 overflow-y-auto overflow-x-hidden chat-scroll py-5 px-3 sm:px-8 md:px-10 min-w-0"
        >
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto my-4 space-y-5">
              <div className="p-6 rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-sm">
                <div className="flex items-center gap-3.5 mb-3">
                  <FortTranLogo size={42} variant="ai" />
                  <div>
                    <h3 className="font-display text-lg font-bold text-[var(--text-primary)] leading-tight">
                      FortTran AI Workspace
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Ask anything, attach photos (≤ 8 MB), PDFs (≤ 10 MB), docs/code (≤ 3 MB), or voice notes.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 my-4">
                  {CAPABILITY_HIGHLIGHTS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="p-3 rounded-2xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)] flex items-start gap-2.5"
                      >
                        <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--text-primary)]">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="p-3 rounded-2xl bg-[var(--accent-soft)]/50 border border-[var(--accent)]/20 flex items-start gap-2.5 text-xs text-[var(--text-primary)] mb-4">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                  <span>
                    <strong>Privacy First:</strong> FortTran AI never scans background chats or device photos without your explicit approval.
                  </span>
                </div>

                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                  Try asking
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {STARTER_PROMPTS.map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => void sendPrompt(label)}
                      className="p-3 rounded-xl text-left text-xs font-medium text-[var(--text-primary)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] transition-colors cursor-pointer leading-snug"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="h-full flex items-center justify-center px-4">
              <div className="px-5 py-3.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] text-center max-w-sm shadow-xs">
                {showStarredOnly
                  ? 'No starred answers yet. Tap the star icon on any AI reply to save it here.'
                  : 'No messages matched your search.'}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 max-w-3xl mx-auto w-full min-w-0">
              {visibleMessages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isCurrentlyStreaming = msg.id === streamingMsgId;
                const prevMsg = idx > 0 ? visibleMessages[idx - 1] : null;
                const prevDay = prevMsg ? new Date(prevMsg.createdAt).toDateString() : '';
                const curDay = new Date(msg.createdAt).toDateString();
                const showDateDivider = idx === 0 || curDay !== prevDay;
                const timeLabel = formatAiBubbleTime(msg.createdAt);

                return (
                  <div key={msg.id} className="flex flex-col w-full min-w-0 gap-2.5">
                    {showDateDivider && (
                      <div className="flex justify-center my-0.5">
                        <span className="px-3 py-1 rounded-lg bg-[var(--surface-panel)]/95 border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-secondary)] shadow-2xs">
                          {formatAiDateDivider(msg.createdAt)}
                        </span>
                      </div>
                    )}

                    <div className={`group flex flex-col w-full min-w-0 ${isUser ? 'items-end' : 'items-start'}`}>
                      <div
                        onDoubleClick={() => {
                          if (!isCurrentlyStreaming && msg.text) handleQuoteReply(msg);
                        }}
                        className={`relative max-w-[94%] sm:max-w-[82%] min-w-0 overflow-hidden px-3.5 py-2.5 rounded-2xl shadow-[0_1px_4px_rgba(15,23,42,0.06)] ${
                          isUser
                            ? 'bg-[var(--bubble-sent)] text-[var(--bubble-sent-text)] rounded-tr-xs'
                            : 'bg-[var(--bubble-recv)] border border-[var(--border-hairline)] text-[var(--text-primary)] rounded-tl-xs'
                        }`}
                      >
                        {!isUser && (
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 mb-2 pb-1.5 border-b border-[var(--border-hairline)]/60 min-w-0">
                            <span className="text-[11.5px] font-semibold text-[var(--accent-text)] flex items-center gap-1.5 min-w-0 truncate">
                              <FortTranLogo size={16} variant="ai" />
                              <span>FortTran AI</span>
                              {msg.detectedMode && (
                                <span className="text-[11px] font-normal text-[var(--text-muted)] truncate">
                                  · {CAPABILITY_BADGES[msg.detectedMode]}
                                </span>
                              )}
                            </span>

                            {msg.text && !isCurrentlyStreaming && (
                              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => handleToggleStar(msg.id)}
                                  title={msg.isStarred ? 'Unstar answer' : 'Star answer'}
                                  aria-label={msg.isStarred ? 'Unstar answer' : 'Star answer'}
                                  className={`inline-flex items-center gap-1 text-[11px] cursor-pointer ${
                                    msg.isStarred
                                      ? 'text-[var(--accent-text)]'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  <Star className={`w-3 h-3 ${msg.isStarred ? 'fill-current' : ''}`} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQuoteReply(msg)}
                                  title="Reply to this answer"
                                  aria-label="Reply to this answer"
                                  className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                >
                                  <Reply className="w-3 h-3" />
                                  <span className="hidden sm:inline">Reply</span>
                                </button>
                                {inboxItems.length > 0 && systemConfig.allowForwarding !== false && (
                                  <button
                                    type="button"
                                    onClick={() => setForwardingMsg(msg)}
                                    title="Forward to a chat"
                                    aria-label="Forward answer to a chat"
                                    className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                  >
                                    <Forward className="w-3 h-3" />
                                    <span className="hidden sm:inline">Forward</span>
                                  </button>
                                )}
                                {!isBusy && (
                                  <button
                                    type="button"
                                    onClick={() => handleRegenerate(msg.id)}
                                    title="Regenerate answer"
                                    aria-label="Regenerate answer"
                                    className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                  >
                                    <RotateCw className="w-3 h-3" />
                                    <span className="hidden sm:inline">Retry</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(msg.id, msg.text)}
                                  aria-label="Copy response"
                                  className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                >
                                  {copiedId === msg.id ? (
                                    <>
                                      <Check className="w-3 h-3 text-[var(--accent-text)]" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      Copy
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {msg.replyTo && (
                          <div
                            className={`mb-2 px-2.5 py-1.5 rounded-lg text-xs border border-black/10 dark:border-white/10 min-w-0 ${
                              isUser ? 'bg-[var(--bubble-sent-chip)]' : 'bg-[var(--surface-subtle)]'
                            }`}
                          >
                            <p className="font-semibold text-[11px] opacity-90 truncate">
                              {msg.replyTo.senderLabel}
                            </p>
                            <p className="text-[11.5px] opacity-80 line-clamp-2 [overflow-wrap:anywhere]">
                              {msg.replyTo.snippet}
                            </p>
                          </div>
                        )}

                        {msg.attachment?.kind === 'image' && msg.attachment.dataUrl && (
                          <img
                            src={msg.attachment.dataUrl}
                            alt={msg.attachment.fileName || 'Attached photo'}
                            className="max-h-56 rounded-xl mb-2 object-cover border border-black/10 dark:border-white/10"
                          />
                        )}

                        {msg.attachment?.kind === 'image' && !msg.attachment.dataUrl && (
                          <div className="mb-2 px-3 py-2 rounded-xl bg-[var(--bubble-sent-chip)] flex items-center gap-2 text-xs">
                            <ImageIcon className="w-4 h-4 shrink-0" />
                            <span className="truncate font-medium">
                              {msg.attachment.fileName || 'Attached image'}
                            </span>
                            {msg.attachment.fileSizeBytes && (
                              <span className="opacity-75 shrink-0">
                                ({formatFileSize(msg.attachment.fileSizeBytes)})
                              </span>
                            )}
                          </div>
                        )}

                        {msg.attachment?.kind === 'audio' && msg.attachment.dataUrl && (
                          <InlineAiAudioPreview attachment={msg.attachment} />
                        )}

                        {msg.attachment &&
                          (msg.attachment.kind === 'document' ||
                            msg.attachment.kind === 'text' ||
                            (msg.attachment.kind === 'audio' && !msg.attachment.dataUrl)) && (
                            <div className="mb-2 px-3 py-2 rounded-xl bg-[var(--bubble-sent-chip)] flex items-center gap-2.5 text-xs">
                              {msg.attachment.kind === 'text' ? (
                                <FileCode2 className="w-4 h-4 shrink-0" />
                              ) : msg.attachment.kind === 'audio' ? (
                                <Volume2 className="w-4 h-4 shrink-0" />
                              ) : (
                                <FileText className="w-4 h-4 shrink-0" />
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold truncate">
                                  {msg.attachment.fileName || 'Attached file'}
                                </p>
                                <p className="text-[11px] opacity-80">
                                  {msg.attachment.kind === 'document'
                                    ? 'PDF Document'
                                    : msg.attachment.kind === 'text'
                                      ? 'Text / Code Document'
                                      : 'Audio File'}
                                  {msg.attachment.fileSizeBytes
                                    ? ` · ${formatFileSize(msg.attachment.fileSizeBytes)}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                          )}

                        {msg.text ? (
                          <AiMarkdownRenderer
                            text={msg.text}
                            isUser={isUser}
                            isStreaming={isCurrentlyStreaming}
                            showLinkPreviews={systemConfig.allowLinkPreviews !== false}
                            references={
                              systemConfig.allowAiReferenceImages ? msg.references : undefined
                            }
                            onInspectImage={(img) => {
                              setLightboxUseDirectUrl(false);
                              setCopiedLightboxUrl(false);
                              setInspectedRefImage(img);
                            }}
                          />
                        ) : isCurrentlyStreaming ? (
                          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                            <div className="w-3.5 h-3.5 rounded-full border-2 border-[var(--accent)]/25 border-t-[var(--accent)] animate-spin" />
                            <span>Thinking...</span>
                          </div>
                        ) : null}

                        {isCurrentlyStreaming && continuing && (
                          <div className="mt-2 pt-1.5 border-t border-[var(--border-hairline)] flex items-center gap-2 text-[11px] text-[var(--accent-text)] font-medium">
                            <div className="w-3 h-3 rounded-full border-2 border-[var(--accent)]/30 border-t-[var(--accent)] animate-spin" />
                            <span>Continuing...</span>
                          </div>
                        )}

                        <div
                          className={`mt-1.5 flex items-center justify-between gap-2 text-[10.5px] font-mono-tabular ${
                            isUser ? 'opacity-80' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          <div className="flex items-center gap-1 min-w-0">
                            {!isUser && !isCurrentlyStreaming && msg.text && (
                              <div className="flex items-center gap-0.5 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                {['👍', '❤️', '🔥', '😂', '🙏'].map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => handleToggleReaction(msg.id, emoji)}
                                    aria-label={`React with ${emoji}`}
                                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[12px] cursor-pointer transition-colors ${
                                      msg.reaction === emoji
                                        ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/40'
                                        : 'hover:bg-[var(--surface-subtle)]'
                                    }`}
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {msg.isStarred && (
                              <Star className="w-3 h-3 fill-current text-[var(--accent-text)]" aria-label="Starred" />
                            )}
                            <span>{timeLabel}</span>
                            {isUser && (
                              <CheckCheck className="w-3.5 h-3.5 text-sky-400 dark:text-sky-300 shrink-0" />
                            )}
                          </div>
                        </div>
                      </div>

                      {msg.reaction && (
                        <button
                          type="button"
                          onClick={() => handleToggleReaction(msg.id, msg.reaction!)}
                          title="Tap to remove reaction"
                          className="-mt-2 ml-3 z-10 px-1.5 py-0.5 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xs text-xs cursor-pointer"
                        >
                          {msg.reaction}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {thinking && !streamingMsgId && (
                <div className="self-start px-4 py-3 rounded-2xl rounded-tl-xs bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-sm text-[var(--text-secondary)] flex items-center gap-2">
                  <div className="w-4 h-4 rounded-full border-2 border-[var(--accent)]/25 border-t-[var(--accent)] animate-spin" />
                  <span>Thinking...</span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="max-w-3xl mx-auto mt-3 p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-3"
            >
              <span className="leading-relaxed">{error}</span>
              {lastFailedPrompt && !isBusy && (
                <button
                  type="button"
                  onClick={() => void sendPrompt(lastFailedPrompt)}
                  className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold shrink-0 cursor-pointer transition-colors"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>

        {showScrollBottom && (
          <button
            type="button"
            onClick={scrollFeedToBottom}
            aria-label="Scroll to latest AI response"
            className="absolute right-5 bottom-4 z-20 w-10 h-10 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowDown className="w-5 h-5" />
          </button>
        )}
        </div>

        <footer
          onDragOver={handleComposerDragOver}
          onDragLeave={handleComposerDragLeave}
          onDrop={(e) => void handleComposerDrop(e)}
          className="px-3 pb-3 pt-1.5 shrink-0"
        >
          {forwardNotice && (
            <div className="max-w-3xl mx-auto mb-2 px-3.5 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-xs font-medium text-[var(--accent-text)] flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <CheckCheck className="w-4 h-4 shrink-0" />
                {forwardNotice}
              </span>
              <button
                type="button"
                onClick={() => setForwardNotice(null)}
                aria-label="Dismiss notice"
                className="text-[var(--accent-text)] hover:opacity-75 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {replyingTo && (
            <div className="max-w-3xl mx-auto mb-2 px-3 py-2 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 shadow-xs">
              <div className="min-w-0 flex-1 px-2.5 py-1.5 rounded-xl bg-[var(--accent-soft)]/55 border border-[var(--accent)]/25">
                <p className="text-[11px] font-semibold text-[var(--accent-text)] truncate">
                  Replying to {replyingTo.senderLabel}
                </p>
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  {replyingTo.snippet}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                aria-label="Cancel reply"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {pendingAttachment && (
            <div className="max-w-3xl mx-auto mb-2 px-3 py-2 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                {pendingAttachment.kind === 'image' && pendingAttachment.dataUrl ? (
                  <img
                    src={pendingAttachment.dataUrl}
                    alt={pendingAttachment.fileName || 'Attachment preview'}
                    className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[var(--border-hairline)]"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                    {pendingAttachment.kind === 'audio' ? (
                      <Mic className="w-5 h-5" />
                    ) : pendingAttachment.kind === 'text' ? (
                      <FileCode2 className="w-5 h-5" />
                    ) : (
                      <FileText className="w-5 h-5" />
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {pendingAttachment.fileName ||
                      (pendingAttachment.kind === 'image'
                        ? 'Photo attached for FortTran AI'
                        : `Voice note (${formatDuration(pendingAttachment.duration || 0)})`)}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {pendingAttachment.kind === 'image'
                      ? `Image${pendingAttachment.fileSizeBytes ? ` · ${formatFileSize(pendingAttachment.fileSizeBytes)}` : ''} · Max 8 MB`
                      : pendingAttachment.kind === 'document'
                        ? `PDF Document${pendingAttachment.fileSizeBytes ? ` · ${formatFileSize(pendingAttachment.fileSizeBytes)}` : ''} · Max 10 MB`
                        : pendingAttachment.kind === 'text'
                          ? `Text / Code${pendingAttachment.fileSizeBytes ? ` · ${formatFileSize(pendingAttachment.fileSizeBytes)}` : ''} · Max 3 MB`
                          : `Audio${pendingAttachment.fileSizeBytes ? ` · ${formatFileSize(pendingAttachment.fileSizeBytes)}` : ` · ${formatDuration(pendingAttachment.duration || 0)}`} · Max 5 MB`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingAttachment(null)}
                aria-label="Remove attachment"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div
            className={`max-w-3xl mx-auto rounded-2xl bg-[var(--surface-elevated)] border shadow-sm transition-colors ${
              isDraggingFile
                ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25'
                : 'border-[var(--border-hairline)]'
            }`}
          >
            {/* Row 1: Prompt input */}
            <div className="px-3.5 pt-3 pb-1.5">
              <textarea
                ref={composerInputRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  isDraggingFile
                    ? 'Drop image (≤ 8 MB), PDF (≤ 10 MB), or document (≤ 3 MB)...'
                    : 'Ask FortTran AI anything, attach a file, write code, or translate...'
                }
                aria-label="Ask FortTran AI"
                className="w-full max-h-36 min-h-[38px] resize-none bg-transparent text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none leading-snug"
              />
            </div>

            {/* Row 2: Organized Composer Action Toolbar */}
            <div className="px-2.5 pb-2 pt-1 border-t border-[var(--border-hairline)]/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 relative" ref={attachPopoverRef}>
                {/* Structured File Upload Trigger + Max Size Limits Menu */}
                <button
                  type="button"
                  onClick={() => setShowAttachMenu((v) => !v)}
                  disabled={isBusy || isRecording}
                  title="Attach photo, PDF, document, or audio"
                  aria-label="Attach file for FortTran AI"
                  aria-expanded={showAttachMenu}
                  className={`min-h-[40px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium border transition-colors shrink-0 cursor-pointer disabled:opacity-40 ${
                    showAttachMenu || pendingAttachment
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)]/30 text-[var(--accent-text)]'
                      : 'bg-[var(--surface-subtle)] border-transparent hover:border-[var(--border-hairline)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Paperclip className="w-4 h-4 shrink-0" />
                  <span>Attach</span>
                </button>

                {showAttachMenu && (
                  <div
                    role="menu"
                    aria-label="Choose file type to attach"
                    className="absolute bottom-12 left-0 z-30 w-72 p-2 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl space-y-1"
                  >
                    <div className="px-2.5 py-1.5 border-b border-[var(--border-hairline)]/70">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Upload File for AI to Read
                      </p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerFilePicker('image/*')}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-[var(--surface-subtle)] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          Photo or Screenshot
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          JPG, PNG, WebP, GIF · Max 8 MB
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerFilePicker('.pdf,application/pdf')}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-[var(--surface-subtle)] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          PDF Document
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          PDF reports &amp; books · Max 10 MB
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() =>
                        triggerFilePicker(
                          '.txt,.md,.markdown,.csv,.tsv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.sql,.xml,.yaml,.yml,.log',
                        )
                      }
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-[var(--surface-subtle)] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                        <FileCode2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          Text, Data &amp; Code
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          TXT, CSV, JSON, PY, JS, TS · Max 3 MB
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerFilePicker('audio/*')}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-[var(--surface-subtle)] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                        <Volume2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          Audio Recording
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          MP3, WAV, M4A, OGG · Max 5 MB
                        </p>
                      </div>
                    </button>
                  </div>
                )}

                {/* Record Live Voice Note */}
                <button
                  type="button"
                  onClick={() => void handleToggleAudioRecording()}
                  disabled={isBusy}
                  title={isRecording ? 'Stop recording voice note' : 'Record voice note for AI'}
                  aria-label={isRecording ? 'Stop recording voice note' : 'Record voice note for AI'}
                  className={`min-h-[40px] px-2.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                    isRecording
                      ? 'bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30'
                      : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span className="font-mono-tabular font-semibold">
                        {formatDuration(recordingSec)}
                      </span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span className="hidden sm:inline">Voice</span>
                    </>
                  )}
                </button>

                {/* Live Web Search Toggle (Organized inside composer toolbar) */}
                {systemConfig.allowAiWebSearch && (
                  <button
                    type="button"
                    onClick={() => setWebSearchEnabled((v) => !v)}
                    aria-pressed={webSearchEnabled}
                    title={webSearchEnabled ? 'Live web search enabled' : 'Live web search off'}
                    className={`min-h-[40px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                      webSearchEnabled
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]/30 text-[var(--accent-text)]'
                        : 'bg-[var(--surface-subtle)] border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Globe className="w-4 h-4 shrink-0" />
                    <span>
                      {webSearchEnabled ? 'Search On' : 'Search'}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden lg:inline text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                  Max 3 MB Doc · 8 MB Img · 10 MB PDF
                </span>

                {isBusy ? (
                  <button
                    type="button"
                    onClick={handleStopGeneration}
                    title="Stop generating"
                    aria-label="Stop response"
                    className="min-w-[44px] h-[40px] px-3 rounded-xl flex items-center justify-center gap-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-xs transition-colors shrink-0 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span className="hidden sm:inline">Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void sendPrompt()}
                    disabled={(!draft.trim() && !pendingAttachment) || isRecording}
                    aria-label="Send to FortTran AI"
                    className="min-w-[44px] h-[40px] px-3 rounded-xl flex items-center justify-center gap-1.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-black/10 dark:disabled:bg-white/10 text-white disabled:text-[var(--text-muted)] text-xs font-semibold shadow-xs transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <SendHorizontal className="w-4 h-4" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </footer>
      </div>

      {/* Chat Selector Modal when user requests In-App Read/Send without specifying chat name */}
      {chatPickerPrompt && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[var(--surface-elevated)] border border-[var(--border-hairline)] rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
                {chatPickerPrompt.mode === 'in_app_send'
                  ? 'Select Chat to Send Message'
                  : 'Select Single Chat to Read'}
              </h3>
              <button
                type="button"
                onClick={() => setChatPickerPrompt(null)}
                aria-label="Cancel chat selection"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto chat-scroll p-3 space-y-1">
              {inboxItems.map((item) => (
                <button
                  key={item.chatId}
                  type="button"
                  onClick={() => {
                    const pending = chatPickerPrompt;
                    setChatPickerPrompt(null);
                    if (pending.mode === 'in_app_send') {
                      void executeChatSendWithPermission(item, pending.prompt, pending.sessionId);
                    } else {
                      void executeChatReadWithPermission(item, pending.prompt, pending.sessionId);
                    }
                  }}
                  className="w-full px-3 py-2.5 rounded-xl flex items-center gap-3 hover:bg-[var(--surface-subtle)] text-left cursor-pointer"
                >
                  <Avatar name={item.title} photoURL={item.photoURL} type={item.type} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {item.type === 'self' ? `${item.title} (You)` : item.title}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {item.type === 'group' ? 'Group chat' : 'Direct chat'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Forward AI Response to Chat Modal */}
      {forwardingMsg && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[var(--surface-elevated)] border border-[var(--border-hairline)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82dvh]">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
                Forward AI Answer to Chat
              </h3>
              <button
                type="button"
                onClick={() => {
                  setForwardingMsg(null);
                  setForwardSearch('');
                }}
                aria-label="Close forward dialog"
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
                  value={forwardSearch}
                  onChange={(e) => setForwardSearch(e.target.value)}
                  placeholder="Search chats..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl bg-[var(--surface-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto chat-scroll p-2.5 space-y-1">
              {filteredForwardChats.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-6">
                  No matching chats found.
                </p>
              ) : (
                filteredForwardChats.map((item) => (
                  <button
                    key={item.chatId}
                    type="button"
                    disabled={forwardingBusy}
                    onClick={() => void handleForwardToChat(item)}
                    className="w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-[var(--surface-subtle)] text-left cursor-pointer disabled:opacity-50"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Avatar name={item.title} photoURL={item.photoURL} type={item.type} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {item.type === 'self' ? `${item.title} (You)` : item.title}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {item.type === 'group' ? 'Group chat' : 'Direct chat'}
                        </p>
                      </div>
                    </div>
                    <SendHorizontal className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reference Image Lightbox Preview */}
      {inspectedRefImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={inspectedRefImage.title}
          onClick={() => setInspectedRefImage(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="bg-black flex items-center justify-center max-h-[65dvh] overflow-hidden">
              <img
                src={
                  lightboxUseDirectUrl
                    ? inspectedRefImage.imageUrl
                    : getProxiedImageUrl(inspectedRefImage.imageUrl)
                }
                alt={inspectedRefImage.title}
                referrerPolicy="no-referrer"
                onError={() => {
                  if (!lightboxUseDirectUrl) setLightboxUseDirectUrl(true);
                }}
                className="w-full h-full max-h-[65dvh] object-contain"
              />
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
                  {inspectedRefImage.title}
                </p>
                {inspectedRefImage.sourceName && (
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {inspectedRefImage.sourceName}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {inspectedRefImage.sourceUrl && sanitizeSafeUrl(inspectedRefImage.sourceUrl) && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const safe = sanitizeSafeUrl(inspectedRefImage.sourceUrl!);
                        if (!safe) return;
                        void navigator.clipboard.writeText(safe).then(() => {
                          setCopiedLightboxUrl(true);
                          window.setTimeout(() => setCopiedLightboxUrl(false), 1600);
                        });
                      }}
                      title="Copy source link"
                      aria-label="Copy source link"
                      className="h-9 px-3 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedLightboxUrl ? (
                        <Check className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden sm:inline">
                        {copiedLightboxUrl ? 'Copied' : 'Copy'}
                      </span>
                    </button>
                    <a
                      href={sanitizeSafeUrl(inspectedRefImage.sourceUrl)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Open Source</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setInspectedRefImage(null)}
                  aria-label="Close image preview"
                  className="w-9 h-9 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Granular Permission Modal */}
      {pendingPermission && (
        <AiPermissionModal
          request={pendingPermission.request}
          onDecision={(decision) => {
            const resolver = pendingPermission.resolve;
            setPendingPermission(null);
            resolver(decision);
          }}
        />
      )}
    </section>
  );
}
