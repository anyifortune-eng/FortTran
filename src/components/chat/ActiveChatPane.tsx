import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from 'react';
import { Ban, Check, CheckSquare, Copy, Loader2, Lock, MessageSquarePlus, Pin, Search, SendHorizontal, Sparkles, Star, Trash2, Upload, X } from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { useAppearance } from '../../context/AppearanceContext';
import { useAuth } from '../../context/AuthContext';
import { useCall } from '../../context/CallContext';
import { buildWallpaperSvgDataUrl } from '../../data/themesAndWallpapers';
import { db } from '../../firebase';
import { getCachedChatMessages, setCachedChatMessages } from '../../lib/cache';
import { handleFirestoreError, OperationType } from '../../lib/firestoreError';
import { formatLastSeen, formatMessageTime, isUserTrulyOnline } from '../../lib/formatTime';
import { isLegacyEncryptedPlaceholder, stripLegacyPlaceholder } from '../../lib/legacyPlaceholder';
import {
  blobToDataUrl,
  compressImageFile,
  formatDuration,
  photoCompressionProfile,
  pickAudioMimeType,
} from '../../lib/media';
import { isFreeMediaHostConfigured, maxUploadBytesFor } from '../../lib/freeMediaHost';
import { useDataSaver } from '../../lib/network';
import { acceptPeer, addReminder, addScheduledMessage, removeScheduledMessage, useDeviceState } from '../../lib/deviceStore';
import { isMessageRequest } from '../../lib/messageRequests';
import { ScheduleMessageModal, RemindMeModal } from '../modals/ScheduleAndRemindModals';
import { uploadChatFile } from '../../services/storageService';
import { safeGetStorage, safeSetStorage } from '../../lib/safeStorage';
import { loadQuickReplies, type QuickReplyItem } from '../../lib/quickReplies';
import { playMessagePing } from '../../lib/sound';
import {
  detectBlockedSecurityAction,
  detectForttranMode,
  parseForttranMention,
} from '../../lib/forttranAiSpec';
import {
  createSmoothTypewriter,
  type SmoothTypewriterController,
} from '../../lib/smoothTypewriter';
import {
  createAiPermissionRecord,
  findActiveHourlyReadPermission,
  logAiAuditEvent,
} from '../../services/aiPermissionService';
import { aiRouterService } from '../../services/aiRouterService';
import {
  editTextMessage,
  fetchOlderMessages,
  makeMessageId,
  markChatAsRead,
  pinChatMessage,
  sendMediaMessage,
  sendPollMessage,
  sendTextMessage,
  setTypingStatus,
  softDeleteMessages,
  toggleStarMessages,
  unpinChatMessage,
  updateInboxFlags,
} from '../../services/chatService';
import {
  decryptWithAnyKey,
  deriveCandidateAesKeys,
  deriveSharedAesKey,
} from '../../services/cryptoService';
import type {
  ChatDoc,
  ChatMember,
  ChatMessage,
  ContactEntry,
  InboxItem,
  PrivacyLevel,
  PublicProfile,
} from '../../types/chat';
import { AiPermissionModal, type AiPermissionRequest } from '../modals/AiPermissionModal';
import { CreatePollModal } from '../modals/CreatePollModal';
import { ForwardMessageModal } from '../modals/ForwardMessageModal';
import { MediaLightbox } from '../modals/MediaLightbox';
import { MessageInfoModal } from '../modals/MessageInfoModal';
import { ReportModal } from '../modals/ReportModal';
import { KeyBackupModal } from '../modals/KeyBackupModal';
import { SafetyNumberModal } from '../modals/SafetyNumberModal';
import { AiMarkdownRenderer } from '../common/AiMarkdownRenderer';
import { FortTranLogo } from '../common/FortTranLogo';
import { ChatHeader } from './ChatHeader';
import type { AiSeedPayload } from './MessageBubble';
import { MessageFeed } from './MessageFeed';
import { MessageInput } from './MessageInput';
import { ReplyPreview, type PendingAttachmentState } from './ReplyPreview';

interface ActiveChatPaneProps {
  inboxItem: InboxItem | null;
  inboxItems: InboxItem[];
  contacts: ContactEntry[];
  focusMode: boolean;
  onToggleFocusMode: () => void;
  onBackMobile: () => void;
  onOpenInfo: () => void;
  onOpenNewChat: () => void;
  onOpenWallpaper: (chatId: string) => void;
  onOpenAi: (seed?: string | AiSeedPayload) => void;
  onSelectChat: (chatId: string) => void;
  onDeleteChat?: (chatId: string) => void;
}

const MAX_VOICE_SECONDS = 48;

function canViewPrivacy(level: PrivacyLevel | undefined, isContact: boolean): boolean {
  if (!level || level === 'everyone') return true;
  if (level === 'nobody') return false;
  return isContact;
}

export function ActiveChatPane({
  inboxItem,
  inboxItems,
  contacts,
  focusMode,
  onToggleFocusMode,
  onBackMobile,
  onOpenInfo,
  onOpenNewChat,
  onOpenWallpaper,
  onOpenAi,
  onSelectChat,
  onDeleteChat,
}: ActiveChatPaneProps) {
  const {
    authReady,
    user,
    profile,
    settings,
    isAdmin,
    systemConfig,
    updateSettings,
    keySyncNonce,
  } = useAuth();
  const { activeCall, startCall } = useCall();
  const maxVoiceSeconds = systemConfig.maxVoiceNoteSec || MAX_VOICE_SECONDS;
  const maxDocumentKb = systemConfig.maxDocumentKb || 175;
  const effectiveReadReceipts =
    systemConfig.showReadReceiptsGlobal !== false && settings.readReceipts;
  const effectiveTypingIndicators = systemConfig.showTypingIndicators !== false;
  const effectiveSlowModeSec = isAdmin ? 0 : Math.max(0, systemConfig.slowModeSec || 0);
  const needsEmailVerificationToChat = Boolean(
    systemConfig.requireVerifiedEmailForChat &&
      user &&
      !user.isAnonymous &&
      user.email &&
      !user.emailVerified,
  );
  const {
    isDarkTheme,
    getEffectiveWallpaper,
    isFavoriteChat,
    toggleFavoriteChat,
    getClearedAt,
    clearChatHistoryLocally,
  } = useAppearance();

  const chatId = inboxItem?.chatId ?? null;
  const uid = profile?.uid ?? null;

  const [chatDoc, setChatDoc] = useState<ChatDoc | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [peerProfile, setPeerProfile] = useState<PublicProfile | null>(null);
  const [presenceNowMs, setPresenceNowMs] = useState(() => Date.now());
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    chatId ? (getCachedChatMessages(chatId) ?? []) : [],
  );
  const [olderMessages, setOlderMessages] = useState<ChatMessage[]>([]);
  const [optimisticMessages, setOptimisticMessages] = useState<ChatMessage[]>([]);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [draft, setDraft] = useState(() =>
    chatId && uid ? (safeGetStorage(`fortran_draft_${uid}_${chatId}`) ?? '') : '',
  );
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [forwardMsg, setForwardMsg] = useState<ChatMessage | null>(null);
  const [lightboxMsg, setLightboxMsg] = useState<ChatMessage | null>(null);
  const [messageInfoTarget, setMessageInfoTarget] = useState<ChatMessage | null>(null);
  const [unreadAnchorId, setUnreadAnchorId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showPollModal, setShowPollModal] = useState(false);

  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachmentState | null>(null);
  const [sendingMedia, setSendingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const { active: dataSaverActive } = useDataSaver();
  const deviceState = useDeviceState();
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [remindTarget, setRemindTarget] = useState<ChatMessage | null>(null);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);
  const requestHidesReceipts = Boolean(uid && isMessageRequest(inboxItem, contacts, deviceState, uid));
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);

  const [showChatSearch, setShowChatSearch] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [smartReplies, setSmartReplies] = useState<string[]>([]);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [rewriting, setRewriting] = useState(false);
  const [inlineAiAnswer, setInlineAiAnswer] = useState<{
    prompt: string;
    answer: string;
    loading: boolean;
    isTyping?: boolean;
    continuing?: boolean;
    copied?: boolean;
  } | null>(null);
  const [pendingPermission, setPendingPermission] = useState<{
    request: AiPermissionRequest;
    resolve: (decision: 'once' | 'hour' | 'deny' | 'expired') => void;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [sharedAesKey, setSharedAesKey] = useState<CryptoKey | null>(null);
  const [candidateAesKeys, setCandidateAesKeys] = useState<CryptoKey[]>([]);
  const [decryptedById, setDecryptedById] = useState<Record<string, string>>({});
  const [failedDecryptIds, setFailedDecryptIds] = useState<Record<string, true>>({});
  const [peerProfileSettled, setPeerProfileSettled] = useState(false);
  const [peerKeyResolved, setPeerKeyResolved] = useState(false);
  const [showSafetyModal, setShowSafetyModal] = useState(false);
  const [showKeyBackupModal, setShowKeyBackupModal] = useState(false);
  const [hiddenLegacyIds, setHiddenLegacyIds] = useState<Set<string>>(() => new Set());
  const [reportTargetMsg, setReportTargetMsg] = useState<ChatMessage | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteChat, setConfirmDeleteChat] = useState(false);
  const [bulkActionBusy, setBulkActionBusy] = useState(false);
  const [slowModeRemainingSec, setSlowModeRemainingSec] = useState(0);
  const [autoPlayVoiceNoteId, setAutoPlayVoiceNoteId] = useState<string | null>(null);
  const [quickReplies, setQuickReplies] = useState<QuickReplyItem[]>(() => loadQuickReplies(uid));

  useEffect(() => {
    setQuickReplies(loadQuickReplies(uid));
  }, [uid, showAttachMenu]);

  useEffect(() => {
    setAutoPlayVoiceNoteId(null);
  }, [chatId]);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastSentAtRef = useRef<Record<string, number>>({});
  const inlineAnswerScrollRef = useRef<HTMLDivElement | null>(null);
  const inlineTypewriterRef = useRef<SmoothTypewriterController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);
  const cancelRecordingRef = useRef(false);

  const isTypingRef = useRef(false);
  const typingTimerRef = useRef<number | null>(null);
  const lastMarkedMsgIdRef = useRef<string | null>(null);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const messagesHydratedRef = useRef(false);
  const oldestSnapshotRef = useRef<QueryDocumentSnapshot | null>(null);
  const olderLoadedOnceRef = useRef(false);
  const unreadCapturedChatRef = useRef<string | null>(null);
  const syncedLegacyInboxRef = useRef<Set<string>>(new Set());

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
    const savedDraft = uid && chatId ? (safeGetStorage(`fortran_draft_${uid}_${chatId}`) ?? '') : '';
    setDraft(savedDraft);
    setReplyTo(null);
    setEditingMsg(null);
    setPendingAttachment(null);
    setForwardMsg(null);
    setLightboxMsg(null);
    setMessageInfoTarget(null);
    setUnreadAnchorId(null);
    setIsDraggingFile(false);
    cancelRecordingRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    stopRecordingCleanup();
    setShowEmojiPicker(false);
    setShowAttachMenu(false);
    setShowChatSearch(false);
    setChatSearchQuery('');
    setHighlightedMsgId(null);
    setSummaryText(null);
    setSmartReplies([]);
    inlineTypewriterRef.current?.cancel();
    inlineTypewriterRef.current = null;
    setInlineAiAnswer(null);
    setAiError(null);
    setDecryptedById({});
    setFailedDecryptIds({});
    setPeerProfileSettled(false);
    setPeerKeyResolved(false);
    setShowSafetyModal(false);
    setShowKeyBackupModal(false);
    if (uid && chatId) {
      try {
        const raw = safeGetStorage(`fortran_hidden_legacy_${uid}_${chatId}`);
        const parsed = raw ? (JSON.parse(raw) as string[]) : [];
        setHiddenLegacyIds(new Set(Array.isArray(parsed) ? parsed : []));
      } catch {
        setHiddenLegacyIds(new Set());
      }
    } else {
      setHiddenLegacyIds(new Set());
    }
    setReportTargetMsg(null);
    setSelectionMode(false);
    setSelectedMsgIds(new Set());
    setConfirmDeleteChat(false);
    setBulkActionBusy(false);
    setOlderMessages([]);
    setOptimisticMessages([]);
    setHasOlderMessages(false);
    setLoadingOlder(false);
    isTypingRef.current = false;
    lastMarkedMsgIdRef.current = null;
    seenMsgIdsRef.current = new Set();
    messagesHydratedRef.current = false;
    oldestSnapshotRef.current = null;
    olderLoadedOnceRef.current = false;
    unreadCapturedChatRef.current = null;
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (chatId) {
      const cached = getCachedChatMessages(chatId);
      setMessages(cached ?? []);
    } else {
      setMessages([]);
    }
  }, [chatId, uid]);

  useEffect(() => {
    if (!chatId || effectiveSlowModeSec <= 0) {
      setSlowModeRemainingSec(0);
      return;
    }
    const updateCooldown = () => {
      const lastMs = lastSentAtRef.current[chatId] ?? 0;
      const remaining = Math.ceil((lastMs + effectiveSlowModeSec * 1000 - Date.now()) / 1000);
      setSlowModeRemainingSec(remaining > 0 ? remaining : 0);
    };
    updateCooldown();
    const timer = window.setInterval(updateCooldown, 250);
    return () => window.clearInterval(timer);
  }, [chatId, effectiveSlowModeSec]);

  const recordSlowModeSend = useCallback(() => {
    if (!chatId || effectiveSlowModeSec <= 0) return;
    lastSentAtRef.current[chatId] = Date.now();
    setSlowModeRemainingSec(effectiveSlowModeSec);
  }, [chatId, effectiveSlowModeSec]);

  const checkSlowModeBlocked = useCallback((): boolean => {
    if (!chatId || effectiveSlowModeSec <= 0) return false;
    const lastMs = lastSentAtRef.current[chatId] ?? 0;
    const remaining = Math.ceil((lastMs + effectiveSlowModeSec * 1000 - Date.now()) / 1000);
    if (remaining > 0) {
      setSlowModeRemainingSec(remaining);
      setAiError(`Slow mode is active. Wait ${remaining}s before sending another message.`);
      return true;
    }
    return false;
  }, [chatId, effectiveSlowModeSec]);

  useEffect(() => {
    return () => {
      inlineTypewriterRef.current?.cancel();
      cancelRecordingRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopRecordingCleanup();
    };
  }, []);

  useEffect(() => {
    if (inlineAiAnswer?.isTyping && inlineAnswerScrollRef.current) {
      inlineAnswerScrollRef.current.scrollTop = inlineAnswerScrollRef.current.scrollHeight;
    }
  }, [inlineAiAnswer?.answer, inlineAiAnswer?.isTyping]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [draft]);

  useEffect(() => {
    if (!authReady || !uid || !chatId) {
      setChatDoc(null);
      return;
    }
    const path = `chats/${chatId}`;
    return onSnapshot(
      doc(db, 'chats', chatId),
      (snap) => {
        if (snap.exists()) {
          setChatDoc({ id: snap.id, ...(snap.data() as Omit<ChatDoc, 'id'>) });
        } else {
          setChatDoc(null);
        }
      },
      (error) => {
        if ((error as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(error, OperationType.GET, path);
        }
      },
    );
  }, [authReady, uid, chatId]);

  useEffect(() => {
    if (!authReady || !uid || !chatId) {
      setMembers([]);
      return;
    }
    const path = `chats/${chatId}/members`;
    return onSnapshot(
      query(collection(db, 'chats', chatId, 'members'), limit(50)),
      (snap) => setMembers(snap.docs.map((d) => d.data() as ChatMember)),
      (error) => {
        if ((error as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(error, OperationType.LIST, path);
        }
      },
    );
  }, [authReady, uid, chatId]);

  useEffect(() => {
    if (!authReady || !uid || !inboxItem || inboxItem.type !== 'direct' || !inboxItem.peerUid) {
      setPeerProfile(null);
      setPeerProfileSettled(true);
      return;
    }
    setPeerProfileSettled(false);
    const peerUid = inboxItem.peerUid;
    return onSnapshot(
      doc(db, 'publicProfiles', peerUid),
      (snap) => {
        setPresenceNowMs(Date.now());
        setPeerProfile(snap.exists() ? (snap.data() as PublicProfile) : null);
        setPeerProfileSettled(true);
      },
      (error) => {
        setPeerProfileSettled(true);
        if ((error as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(error, OperationType.GET, `publicProfiles/${peerUid}`);
        }
      },
    );
  }, [authReady, uid, inboxItem]);

  const hasExpiringMessages = messages.some((m) => typeof m.expiresAtMs === 'number' && m.expiresAtMs > 0);

  useEffect(() => {
    if (!peerProfile?.isOnline && !hasExpiringMessages) return;
    setPresenceNowMs(Date.now());
    const id = window.setInterval(() => setPresenceNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [peerProfile?.isOnline, peerProfile?.uid, hasExpiringMessages]);

  useEffect(() => {
    let active = true;
    if (!uid || inboxItem?.type !== 'direct') {
      setSharedAesKey(null);
      setCandidateAesKeys([]);
      setPeerKeyResolved(true);
      return;
    }
    if (!peerProfileSettled) {
      setSharedAesKey(null);
      setCandidateAesKeys([]);
      setPeerKeyResolved(false);
      return;
    }
    if (!peerProfile?.publicKey) {
      setSharedAesKey(null);
      setCandidateAesKeys([]);
      setPeerKeyResolved(true);
      return;
    }
    setPeerKeyResolved(false);
    void Promise.all([
      deriveSharedAesKey(uid, peerProfile.publicKey),
      deriveCandidateAesKeys(uid, peerProfile.publicKey),
    ])
      .then(([primary, candidates]) => {
        if (active) {
          setSharedAesKey(primary);
          setCandidateAesKeys(candidates);
          setFailedDecryptIds({});
          setPeerKeyResolved(true);
        }
      })
      .catch(() => {
        if (active) {
          setSharedAesKey(null);
          setCandidateAesKeys([]);
          setPeerKeyResolved(true);
        }
      });
    return () => {
      active = false;
    };
  }, [uid, inboxItem?.type, peerProfileSettled, peerProfile?.publicKey, keySyncNonce]);

  useEffect(() => {
    if (!authReady || !uid || !chatId) {
      setMessages([]);
      return;
    }
    const hasCached = Boolean(getCachedChatMessages(chatId));
    setLoadingMessages(!hasCached);
    const path = `chats/${chatId}/messages`;
    const q = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(120),
    );
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        if (!olderLoadedOnceRef.current) {
          oldestSnapshotRef.current = snap.docs[snap.docs.length - 1] ?? null;
          setHasOlderMessages(snap.docs.length === 120);
        }

        const list: ChatMessage[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatMessage, 'id'>),
            pending: d.metadata.hasPendingWrites,
            optimisticStatus: d.metadata.hasPendingWrites ? ('sending' as const) : ('sent' as const),
          }))
          .reverse();

        if (!messagesHydratedRef.current) {
          list.forEach((m) => seenMsgIdsRef.current.add(m.id));
          messagesHydratedRef.current = true;
        } else {
          let latestRemoteMsg: ChatMessage | null = null;
          for (const m of list) {
            if (!seenMsgIdsRef.current.has(m.id)) {
              seenMsgIdsRef.current.add(m.id);
              if (m.senderId !== uid && !m.isDeleted && m.type !== 'system' && m.type !== 'call') {
                latestRemoteMsg = m;
              }
            }
          }
          const senderKnown =
            !settings.muteUnknownNotifs ||
            inboxItem?.type === 'self' ||
            (latestRemoteMsg
              ? contacts.some((c) => c.contactUid === latestRemoteMsg!.senderId)
              : true);
          if (latestRemoteMsg && !inboxItem?.isMuted && senderKnown) {
            playMessagePing('incoming');
            if (
              settings.pushEnabled &&
              document.visibilityState === 'hidden' &&
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted'
            ) {
              const cleanRemoteText =
                stripLegacyPlaceholder(latestRemoteMsg.text) ||
                (latestRemoteMsg.isEncrypted ? decryptedById[latestRemoteMsg.id] || '' : '');
              const body = settings.notificationPreviews
                ? cleanRemoteText || 'Sent a message'
                : 'New message on FortTran';
              try {
                new Notification(latestRemoteMsg.senderName || 'FortTran', {
                  body,
                  icon: '/icon.svg',
                });
              } catch {
                // ignore
              }
            }
          }
        }

        const confirmedIds = new Set(list.map((m) => m.id));
        setOptimisticMessages((prev) => prev.filter((opt) => !confirmedIds.has(opt.id)));
        setCachedChatMessages(chatId, list);
        setMessages(list);
        setLoadingMessages(false);
      },
      (error) => {
        setLoadingMessages(false);
        if ((error as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(error, OperationType.LIST, path);
        }
      },
    );
  }, [
    authReady,
    uid,
    chatId,
    inboxItem?.isMuted,
    inboxItem?.type,
    contacts,
    settings.muteUnknownNotifs,
    settings.pushEnabled,
    settings.notificationPreviews,
  ]);

  const latestMsgId = messages[messages.length - 1]?.id ?? null;
  const latestMsgSender = messages[messages.length - 1]?.senderId ?? null;

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 260 || messages.length <= 20 || latestMsgSender === uid) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, chatId, latestMsgSender, uid]);

  useEffect(() => {
    if (!uid || !chatId || !inboxItem) return;
    const syncRead = () => {
      if (document.visibilityState === 'hidden') return;
      const shouldMark =
        inboxItem.unreadCount > 0 ||
        (latestMsgId && latestMsgSender !== uid && lastMarkedMsgIdRef.current !== latestMsgId);

      if (shouldMark) {
        lastMarkedMsgIdRef.current = latestMsgId;
        void markChatAsRead(uid, chatId, effectiveReadReceipts && !requestHidesReceipts);
      }
    };

    syncRead();
    document.addEventListener('visibilitychange', syncRead);
    return () => document.removeEventListener('visibilitychange', syncRead);
  }, [uid, chatId, inboxItem, latestMsgId, latestMsgSender, effectiveReadReceipts, requestHidesReceipts]);

  const clearedAtMs = chatId ? getClearedAt(chatId) : 0;

  const combinedMessages = useMemo(() => {
    const seen = new Set<string>();
    const out: ChatMessage[] = [];
    for (const m of olderMessages) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        out.push(m);
      }
    }
    for (const m of messages) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        out.push(m);
      }
    }
    for (const m of optimisticMessages) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        out.push(m);
      }
    }
    return out;
  }, [olderMessages, messages, optimisticMessages]);

  useEffect(() => {
    if (!peerKeyResolved || candidateAesKeys.length === 0 || combinedMessages.length === 0) return;
    let active = true;
    const encryptedMsgs = combinedMessages.filter(
      (m) =>
        !m.isDeleted &&
        m.isEncrypted &&
        m.ciphertext &&
        m.iv &&
        !(m.id in decryptedById) &&
        !(m.id in failedDecryptIds),
    );
    if (encryptedMsgs.length === 0) return;
    void Promise.all(
      encryptedMsgs.map(async (m) => {
        const plain = await decryptWithAnyKey(m.ciphertext!, m.iv!, candidateAesKeys);
        const cleaned = stripLegacyPlaceholder(plain);
        return [m.id, cleaned] as const;
      }),
    ).then((pairs) => {
      if (!active) return;
      setDecryptedById((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const [id, plain] of pairs) {
          if (plain) {
            next[id] = plain;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      setFailedDecryptIds((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const [id, plain] of pairs) {
          if (!plain && !(id in next)) {
            next[id] = true;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });
    return () => {
      active = false;
    };
  }, [combinedMessages, peerKeyResolved, candidateAesKeys, decryptedById, failedDecryptIds]);

  const resolveMessageText = useCallback(
    (m: ChatMessage) => decryptedById[m.id] || stripLegacyPlaceholder(m.text),
    [decryptedById],
  );

  useEffect(() => {
    if (!chatId || !uid || !inboxItem) return;
    if (unreadCapturedChatRef.current === chatId) return;
    if (messages.length === 0) return;
    unreadCapturedChatRef.current = chatId;
    if (inboxItem.unreadCount <= 0) return;
    const nonDeleted = messages.filter((m) => !m.isDeleted);
    if (nonDeleted.length === 0) return;
    const idx = Math.max(0, nonDeleted.length - inboxItem.unreadCount);
    setUnreadAnchorId(nonDeleted[idx]?.id ?? null);
  }, [chatId, uid, inboxItem, messages]);

  const {
    visibleMessages,
    unreadableLegacyCount,
    unreadableLegacyIds,
    ownUnreadableLegacyIds,
  } = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    const out: ChatMessage[] = [];
    const legacyIds: string[] = [];
    const ownLegacyIds: string[] = [];

    for (const m of combinedMessages) {
      if (
        typeof m.expiresAtMs === 'number' &&
        m.expiresAtMs > 0 &&
        m.expiresAtMs <= presenceNowMs
      ) {
        continue;
      }
      const msgTime = m.createdAt?.toMillis() ?? Date.now();
      if (clearedAtMs > 0 && msgTime <= clearedAtMs) continue;

      const cleanText = resolveMessageText(m);
      const isEmptyTextOnly =
        !m.isDeleted &&
        (m.type === 'text' || !m.type) &&
        !m.mediaUrl &&
        !m.pollQuestion &&
        !cleanText;

      const isUnreadableLegacy =
        isEmptyTextOnly &&
        (Boolean(m.isEncrypted) || isLegacyEncryptedPlaceholder(m.text));

      if (isUnreadableLegacy) {
        const settled =
          !m.isEncrypted ||
          (peerKeyResolved && (candidateAesKeys.length === 0 || Boolean(failedDecryptIds[m.id])));
        if (settled && !hiddenLegacyIds.has(m.id)) {
          legacyIds.push(m.id);
          if (uid && m.senderId === uid) ownLegacyIds.push(m.id);
        }
        continue;
      }

      if (q) {
        const matches =
          !m.isDeleted &&
          (cleanText.toLowerCase().includes(q) ||
            m.pollQuestion.toLowerCase().includes(q) ||
            m.senderName.toLowerCase().includes(q));
        if (!matches) continue;
      }

      out.push(decryptedById[m.id] ? { ...m, text: decryptedById[m.id] } : m);
    }

    return {
      visibleMessages: out,
      unreadableLegacyCount: legacyIds.length,
      unreadableLegacyIds: legacyIds,
      ownUnreadableLegacyIds: ownLegacyIds,
    };
  }, [
    combinedMessages,
    chatSearchQuery,
    clearedAtMs,
    presenceNowMs,
    resolveMessageText,
    peerKeyResolved,
    candidateAesKeys.length,
    failedDecryptIds,
    hiddenLegacyIds,
    uid,
  ]);

  const handleDismissLegacyNotice = useCallback(() => {
    if (!uid || !chatId || unreadableLegacyIds.length === 0) return;
    setHiddenLegacyIds((prev) => {
      const next = new Set(prev);
      unreadableLegacyIds.forEach((id) => next.add(id));
      safeSetStorage(
        `fortran_hidden_legacy_${uid}_${chatId}`,
        JSON.stringify(Array.from(next).slice(-500)),
      );
      return next;
    });
  }, [uid, chatId, unreadableLegacyIds]);

  const handleCleanupOwnLegacy = useCallback(async () => {
    if (!chatId || ownUnreadableLegacyIds.length === 0) return;
    await softDeleteMessages(chatId, ownUnreadableLegacyIds);
    handleDismissLegacyNotice();
  }, [chatId, ownUnreadableLegacyIds, handleDismissLegacyNotice]);

  useEffect(() => {
    if (!uid || !chatId || !inboxItem || !peerKeyResolved || loadingMessages) return;
    if (!isLegacyEncryptedPlaceholder(inboxItem.lastMessageText)) return;
    if (syncedLegacyInboxRef.current.has(chatId)) return;
    syncedLegacyInboxRef.current.add(chatId);

    const latestReadable = [...visibleMessages].reverse().find((m) => !m.isDeleted);
    let preview = 'Tap to open chat';
    if (latestReadable) {
      if (latestReadable.type === 'image') {
        preview = resolveMessageText(latestReadable) ? `Photo: ${resolveMessageText(latestReadable)}` : 'Photo';
      } else if (latestReadable.type === 'audio') {
        preview = 'Voice note';
      } else if (latestReadable.type === 'poll') {
        preview = `Poll: ${latestReadable.pollQuestion}`;
      } else {
        preview = resolveMessageText(latestReadable) || 'Tap to open chat';
      }
    }

    void updateDoc(doc(db, 'userChats', uid, 'inbox', chatId), {
      lastMessageText: preview.slice(0, 120),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }, [uid, chatId, inboxItem, peerKeyResolved, loadingMessages, visibleMessages, resolveMessageText]);

  const typingPeers = useMemo(() => {
    if (!uid || !effectiveTypingIndicators) return [];
    const now = Date.now();
    return members.filter((m) => {
      if (m.uid === uid || !m.isTyping) return false;
      const updatedMs = m.typingUpdatedAt?.toMillis() ?? 0;
      return now - updatedMs < 8000;
    });
  }, [members, uid, effectiveTypingIndicators]);

  const maxPeerReadMs = useMemo(() => {
    if (!uid) return 0;
    if (inboxItem?.type === 'self') return Number.MAX_SAFE_INTEGER;
    let maxMs = 0;
    for (const m of members) {
      if (m.uid !== uid && m.lastReadAt) {
        const ms = m.lastReadAt.toMillis();
        if (ms > maxMs) maxMs = ms;
      }
    }
    return maxMs;
  }, [members, uid, inboxItem?.type]);

  const transcriptForAi = useMemo(
    () =>
      visibleMessages
        .filter((m) => !m.isDeleted && m.type !== 'system' && m.type !== 'call')
        .slice(-30)
        .map((m) => {
          const resolved = resolveMessageText(m);
          return {
            sender: m.senderId === uid ? 'Me' : m.senderName,
            text:
              m.type === 'poll'
                ? `Poll: ${m.pollQuestion}`
                : m.type === 'image'
                  ? resolved || '[Photo]'
                  : m.type === 'audio'
                    ? `[Voice note ${formatDuration(m.mediaDuration || 0)}]`
                    : resolved,
          };
        })
        .filter((entry) => entry.text.trim().length > 0),
    [visibleMessages, uid, resolveMessageText],
  );

  const wallpaper = getEffectiveWallpaper(chatId);
  const patternSvg = buildWallpaperSvgDataUrl(
    wallpaper.pattern,
    isDarkTheme ? '#E2E8F0' : '#0F172A',
  );

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setShowScrollBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 260);
    if (el.scrollTop < 120 && hasOlderMessages && !loadingOlder) {
      void handleLoadOlderMessages();
    }
  };

  const scrollToBottom = () => {
    const el = scrollContainerRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  const handleLoadOlderMessages = useCallback(async () => {
    if (!chatId || !oldestSnapshotRef.current || loadingOlder) return;
    setLoadingOlder(true);
    const el = scrollContainerRef.current;
    const prevScrollHeight = el?.scrollHeight ?? 0;
    const prevScrollTop = el?.scrollTop ?? 0;

    try {
      const res = await fetchOlderMessages(chatId, oldestSnapshotRef.current, 80);
      olderLoadedOnceRef.current = true;
      oldestSnapshotRef.current = res.oldestDoc;
      setHasOlderMessages(res.hasMore);
      if (res.messages.length > 0) {
        setOlderMessages((prev) => [...res.messages, ...prev]);
        requestAnimationFrame(() => {
          if (el) {
            const delta = el.scrollHeight - prevScrollHeight;
            el.scrollTop = prevScrollTop + delta;
          }
        });
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to load older messages.');
    } finally {
      setLoadingOlder(false);
    }
  }, [chatId, loadingOlder]);

  const handleJumpToMessage = useCallback((messageId: string) => {
    const target = document.getElementById(`msg-${messageId}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(messageId);
      window.setTimeout(() => setHighlightedMsgId(null), 1600);
    }
  }, []);

  const handleReplyMsg = useCallback((m: ChatMessage) => {
    setEditingMsg(null);
    setReplyTo(m);
    textareaRef.current?.focus();
  }, []);

  const handleEditMsg = useCallback(
    (m: ChatMessage) => {
      setReplyTo(null);
      setEditingMsg(m);
      setDraft(resolveMessageText(m));
      textareaRef.current?.focus();
    },
    [resolveMessageText],
  );

  const handleForwardMsg = useCallback((m: ChatMessage) => {
    if (!systemConfig.allowForwarding) return;
    setForwardMsg(m);
  }, [systemConfig.allowForwarding]);
  const handleLightboxMsg = useCallback((m: ChatMessage) => setLightboxMsg(m), []);
  const handleReportMsg = useCallback((m: ChatMessage) => setReportTargetMsg(m), []);
  const handleMessageInfo = useCallback((m: ChatMessage) => setMessageInfoTarget(m), []);
  const handleOpenSafety = useCallback(() => setShowSafetyModal(true), []);

  const canPinInChat =
    inboxItem?.type !== 'group' || members.some((m) => m.uid === uid && m.role === 'admin');

  const handlePinMessage = useCallback(
    async (m: ChatMessage) => {
      if (!chatId || !canPinInChat) return;
      if (chatDoc?.pinnedMessageId === m.id) {
        await unpinChatMessage(chatId);
        return;
      }
      const resolvedText = resolveMessageText(m) || 'Pinned message';
      const preview =
        m.type === 'poll'
          ? `Poll: ${m.pollQuestion}`
          : m.type === 'image'
            ? resolvedText || 'Photo'
            : m.type === 'audio'
              ? 'Voice note'
              : resolvedText || 'Message';
      await pinChatMessage({
        chatId,
        messageId: m.id,
        previewText: preview,
        senderName: m.senderName,
      });
    },
    [chatId, canPinInChat, chatDoc?.pinnedMessageId, resolveMessageText],
  );
  const askPermissionModal = useCallback(
    (request: AiPermissionRequest) =>
      new Promise<'once' | 'hour' | 'deny' | 'expired'>((resolve) => {
        setPendingPermission({ request, resolve });
      }),
    [],
  );

  const handleAskAiCb = useCallback(
    async (seed: string | AiSeedPayload) => {
      if (typeof seed !== 'string' && seed.mediaUrl && profile && chatId && inboxItem) {
        const isVoice = seed.kind === 'audio';
        const decision = await askPermissionModal({
          permissionType: 'read',
          chatId,
          chatTitle: isVoice ? 'Single selected voice note' : 'Single selected photo',
          isGroup: inboxItem.type === 'group',
          memberCount: inboxItem.type === 'group' ? members.length : undefined,
          targetSummary: `Allow Forttran AI to inspect ONLY this 1 ${
            isVoice ? 'voice note' : 'photo'
          } from "${chatDoc?.title || inboxItem.title}"? Other files and messages stay private.`,
        });
        if (decision === 'deny' || decision === 'expired') {
          await createAiPermissionRecord({
            userId: profile.uid,
            chatId,
            permissionType: 'read',
            status: 'denied',
            durationMs: 0,
          });
          setAiError(
            decision === 'expired'
              ? 'Permission expired. Request again if needed.'
              : 'Permission denied. File was not read by AI.',
          );
          return;
        }
        await createAiPermissionRecord({
          userId: profile.uid,
          chatId,
          permissionType: 'read',
          status: 'allowed',
          durationMs: decision === 'hour' ? 60 * 60 * 1000 : 5 * 60 * 1000,
        });
      }
      onOpenAi(seed);
    },
    [onOpenAi, askPermissionModal, profile, chatId, inboxItem, members.length, chatDoc?.title],
  );

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!editingMsg && chatId && uid) {
      safeSetStorage(`fortran_draft_${uid}_${chatId}`, val);
    }
    if (!chatId || !uid || inboxItem?.type === 'self') return;
    if (!effectiveTypingIndicators) {
      if (isTypingRef.current) {
        isTypingRef.current = false;
        void setTypingStatus(chatId, uid, false);
      }
      return;
    }

    const hasText = val.trim().length > 0;
    if (hasText && !isTypingRef.current) {
      isTypingRef.current = true;
      void setTypingStatus(chatId, uid, true);
    }

    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);

    if (hasText) {
      typingTimerRef.current = window.setTimeout(() => {
        if (isTypingRef.current) {
          isTypingRef.current = false;
          void setTypingStatus(chatId, uid, false);
        }
      }, 2400);
    } else if (isTypingRef.current) {
      isTypingRef.current = false;
      void setTypingStatus(chatId, uid, false);
    }
  };

  const compressPickedPhoto = (file: File) => {
    const profileOpts = photoCompressionProfile({
      hosted: isFreeMediaHostConfigured(),
      dataSaver: dataSaverActive,
    });
    return compressImageFile(file, profileOpts.maxBytes, profileOpts.maxDimension);
  };

  const formatFileSize = (bytes: number) =>
    bytes < 1024
      ? `${bytes} B`
      : bytes < 1024 * 1024
        ? `${Math.round(bytes / 1024)} KB`
        : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

  /** Attach any non-photo file. Large files and videos are uploaded on send. */
  const attachNonImageFile = async (file: File) => {
    const mime = file.type || 'application/octet-stream';
    const isVideo = mime.startsWith('video/');
    const sizeLabel = formatFileSize(file.size);
    const smallEnoughInline = file.size <= maxDocumentKb * 1024 && !isVideo;

    if (!smallEnoughInline) {
      const hosted = isFreeMediaHostConfigured();
      const limit = hosted ? maxUploadBytesFor(mime) : 0;
      if (!hosted) {
        setAiError(
          isVideo
            ? 'Video sharing needs the free media host. Ask the app admin to add the Cloudinary keys.'
            : `Files over ${maxDocumentKb} KB need the free media host. Ask the app admin to add the Cloudinary keys.`,
        );
        return;
      }
      if (file.size > limit) {
        setAiError(`That file is ${sizeLabel}. The limit is ${formatFileSize(limit)}.`);
        return;
      }
      setPendingAttachment({
        kind: isVideo ? 'video' : 'document',
        dataUrl: '',
        mimeType: mime,
        fileName: file.name,
        fileSizeLabel: sizeLabel,
        file,
      });
      textareaRef.current?.focus();
      return;
    }

    try {
      const dataUrl = await blobToDataUrl(file);
      setPendingAttachment({
        kind: 'document',
        dataUrl,
        mimeType: mime,
        fileName: file.name,
        fileSizeLabel: sizeLabel,
      });
      textareaRef.current?.focus();
    } catch {
      setAiError('Unable to read that file.');
    }
  };

  const handlePickImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!systemConfig.allowMediaUploads) {
      setAiError('Media uploads are temporarily paused by an administrator.');
      return;
    }
    setAiError(null);
    try {
      const compressed = await compressPickedPhoto(file);
      setPendingAttachment({
        kind: 'image',
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
      });
      textareaRef.current?.focus();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to attach image.');
    }
  };

  const handlePickDocument = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!systemConfig.allowMediaUploads) {
      setAiError('Document & media uploads are temporarily paused by an administrator.');
      return;
    }
    setAiError(null);
    await attachNonImageFile(file);
  };

  const activeDisappearingSec = systemConfig.allowDisappearingMessages
    ? (chatDoc?.disappearingTimerSec ??
        (settings.disappearingTimerSec || systemConfig.defaultDisappearingTimerSec || 0))
    : 0;
  const disappearingLabel =
    activeDisappearingSec === 86400
      ? '24h'
      : activeDisappearingSec === 604800
        ? '7d'
        : activeDisappearingSec === 7776000
          ? '90d'
          : null;
  const computeExpiresAtMs = () =>
    activeDisappearingSec > 0 ? Date.now() + activeDisappearingSec * 1000 : undefined;

  const attachDroppedFile = async (file: File) => {
    if (!systemConfig.allowMediaUploads) {
      setAiError('Media uploads are temporarily paused by an administrator.');
      return;
    }
    setAiError(null);
    if (file.type.startsWith('image/')) {
      try {
        const compressed = await compressPickedPhoto(file);
        setPendingAttachment({
          kind: 'image',
          dataUrl: compressed.dataUrl,
          mimeType: compressed.mimeType,
        });
        textareaRef.current?.focus();
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Unable to attach dropped image.');
      }
      return;
    }
    await attachNonImageFile(file);
  };

  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) void attachDroppedFile(file);
  };

  const handleStartRecording = async () => {
    if (isRecording || !profile || !chatId) return;
    if (!systemConfig.allowMediaUploads || !systemConfig.allowVoiceNotes) {
      setAiError('Voice notes are temporarily paused by an administrator.');
      return;
    }
    if (checkSlowModeBlocked()) return;
    setAiError(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAiError('Voice note recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const mimeType = pickAudioMimeType();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 20000,
      });

      recordChunksRef.current = [];
      cancelRecordingRef.current = false;
      recordStartRef.current = Date.now();
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const shouldCancel = cancelRecordingRef.current;
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const chunks = [...recordChunksRef.current];
        const recordedMime = recorder.mimeType || mimeType || 'audio/webm';
        stopRecordingCleanup();

        if (shouldCancel || chunks.length === 0) return;

        const msgId = makeMessageId();
        const activeReply = replyTo
          ? {
              id: replyTo.id,
              senderName: replyTo.senderName,
              text: resolveMessageText(replyTo) || 'Message',
            }
          : null;

        try {
          setSendingMedia(true);
          const blob = new Blob(chunks, { type: recordedMime });
          const dataUrl = await blobToDataUrl(blob);
          const cleanMime = recordedMime.split(';')[0];

          setOptimisticMessages((prev) => [
            ...prev,
            {
              id: msgId,
              chatId,
              senderId: profile.uid,
              senderName: profile.displayName,
              senderPhotoURL: profile.photoURL,
              type: 'audio',
              text: '',
              mediaUrl: dataUrl,
              mediaMime: cleanMime,
              mediaDuration: durationSec,
              replyToId: activeReply?.id ?? '',
              replyToSenderName: activeReply?.senderName ?? '',
              replyToText: activeReply?.text ?? '',
              pollQuestion: '',
              pollOptions: [],
              pollVotes: {},
              reactions: {},
              starredBy: {},
              isEdited: false,
              isDeleted: false,
              createdAt: Timestamp.now(),
              updatedAt: Timestamp.now(),
              pending: true,
              optimisticStatus: 'sending',
            },
          ]);
          setReplyTo(null);

          await sendMediaMessage({
            messageId: msgId,
            chatId,
            sender: profile,
            type: 'audio',
            mediaUrl: dataUrl,
            mediaMime: cleanMime,
            mediaDuration: durationSec,
            members,
            peerUid: inboxItem?.peerUid,
            replyTo: activeReply,
            expiresAtMs: computeExpiresAtMs(),
          });
          recordSlowModeSend();
        } catch (err) {
          setOptimisticMessages((prev) =>
            prev.map((m) => (m.id === msgId ? { ...m, optimisticStatus: 'failed' } : m)),
          );
          setAiError(err instanceof Error ? err.message : 'Failed to send voice note.');
        } finally {
          setSendingMedia(false);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSec(0);

      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordStartRef.current) / 1000);
        setRecordingSec(elapsed);
        if (elapsed >= maxVoiceSeconds && mediaRecorderRef.current?.state === 'recording') {
          cancelRecordingRef.current = false;
          mediaRecorderRef.current.stop();
        }
      }, 250);
    } catch {
      stopRecordingCleanup();
      setAiError('Microphone permission denied. Allow microphone access to send voice notes.');
    }
  };

  const handleStopAndSendRecording = () => {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') return;
    cancelRecordingRef.current = false;
    mediaRecorderRef.current.stop();
  };

  const handleCancelRecording = () => {
    cancelRecordingRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingCleanup();
    }
  };

  const handleSend = async () => {
    if (!profile || !chatId) return;
    const text = draft.trim();
    // Replying to someone accepts their message request.
    if (inboxItem?.type === 'direct' && inboxItem.peerUid && (text || pendingAttachment)) {
      acceptPeer(inboxItem.peerUid);
    }

    if (pendingAttachment) {
      if (!systemConfig.allowMediaUploads) {
        setAiError('Media uploads are temporarily paused by an administrator.');
        return;
      }
      if (checkSlowModeBlocked()) return;
      recordSlowModeSend();
      const att = pendingAttachment;
      const msgId = makeMessageId();
      setPendingAttachment(null);
      setDraft('');
      safeSetStorage(`fortran_draft_${profile.uid}_${chatId}`, '');
      setSendingMedia(true);
      const activeReply = replyTo
        ? {
            id: replyTo.id,
            senderName: replyTo.senderName,
            text: resolveMessageText(replyTo) || 'Message',
          }
        : null;
      setReplyTo(null);

      const docLabel = `${att.kind === 'video' ? '🎬 ' : ''}${att.fileName || (att.kind === 'video' ? 'Video' : 'Document')} (${att.fileSizeLabel || ''})`;
      const optimisticText = att.kind === 'image' ? text : text ? `${docLabel}\n${text}` : docLabel;
      const localPreviewUrl = att.file ? URL.createObjectURL(att.file) : att.dataUrl;

      setOptimisticMessages((prev) => [
        ...prev,
        {
          id: msgId,
          chatId,
          senderId: profile.uid,
          senderName: profile.displayName,
          senderPhotoURL: profile.photoURL,
          type: att.kind === 'image' ? 'image' : 'text',
          text: optimisticText,
          mediaUrl: localPreviewUrl,
          mediaMime: att.mimeType,
          replyToId: activeReply?.id ?? '',
          replyToSenderName: activeReply?.senderName ?? '',
          replyToText: activeReply?.text ?? '',
          pollQuestion: '',
          pollOptions: [],
          pollVotes: {},
          reactions: {},
          starredBy: {},
          isEdited: false,
          isDeleted: false,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
          pending: true,
          optimisticStatus: 'sending',
        },
      ]);

      const expiresAtMs = computeExpiresAtMs();
      try {
        if (att.kind === 'image') {
          await sendMediaMessage({
            messageId: msgId,
            chatId,
            sender: profile,
            type: 'image',
            mediaUrl: att.dataUrl,
            mediaMime: att.mimeType,
            caption: text,
            members,
            peerUid: inboxItem?.peerUid,
            replyTo: activeReply,
            expiresAtMs,
          });
        } else {
          let finalUrl = att.dataUrl;
          if (att.file) {
            setUploadProgress(0);
            finalUrl = await uploadChatFile({
              chatId,
              senderUid: profile.uid,
              messageId: msgId,
              file: att.file,
              mime: att.mimeType,
              fileName: att.fileName || 'file',
              onProgress: (f) => setUploadProgress(f),
            });
          }
          await sendTextMessage({
            messageId: msgId,
            chatId,
            sender: profile,
            text: optimisticText,
            mediaUrl: finalUrl,
            mediaMime: att.mimeType,
            members,
            peerUid: inboxItem?.peerUid,
            replyTo: activeReply,
            expiresAtMs,
          });
        }
      } catch (err) {
        setOptimisticMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, optimisticStatus: 'failed' } : m)),
        );
        setAiError(err instanceof Error ? err.message : 'Failed to send attachment.');
      } finally {
        setSendingMedia(false);
        setUploadProgress(null);
      }
      return;
    }

    if (!text) return;

    // @Forttran or @ai wake-up inside any chat/group (AI stays OFF by default otherwise)
    const mention = !editingMsg ? parseForttranMention(text) : { isMention: false, question: '' };
    if (mention.isMention) {
      const prompt = mention.question;
      setDraft('');
      setShowEmojiPicker(false);
      setShowAttachMenu(false);
      if (!prompt) {
        onOpenAi();
        return;
      }

      setAiError(null);
      const activeTitle = chatDoc?.title || inboxItem?.title || 'this chat';

      // Level 4 NEVER ALLOW hard guard
      const blockCheck = detectBlockedSecurityAction(prompt);
      if (blockCheck.blocked) {
        void logAiAuditEvent({
          userId: profile.uid,
          chatId,
          action: 'blocked_in_chat_request',
          permissionType: 'blocked',
          status: 'blocked',
          details: prompt.slice(0, 200),
        });
        setInlineAiAnswer({ prompt, answer: blockCheck.message, loading: false });
        return;
      }

      const detected = detectForttranMode(prompt);

      // Level 3 SEND permission (ask every time, exact preview)
      if (detected === 'in_app_send') {
        const quoted = /["“]([^"”]+)["”]/.exec(prompt);
        const colonIdx = prompt.indexOf(':');
        const exactText =
          quoted?.[1]?.trim() ||
          (colonIdx !== -1 ? prompt.slice(colonIdx + 1).trim() : '') ||
          prompt
            .replace(/^(?:send message to|send to group|send this message|send it to)\s*/i, '')
            .trim();

        const decision = await askPermissionModal({
          permissionType: 'send',
          chatId,
          chatTitle: activeTitle,
          isGroup: inboxItem?.type === 'group',
          memberCount: inboxItem?.type === 'group' ? members.length : undefined,
          targetSummary: 'Confirm sending this message inside FortTran App:',
          exactMessageText: exactText,
        });

        if (decision === 'deny' || decision === 'expired') {
          await createAiPermissionRecord({
            userId: profile.uid,
            chatId,
            permissionType: 'send',
            status: 'denied',
            durationMs: 0,
          });
          setInlineAiAnswer({
            prompt,
            answer:
              decision === 'expired'
                ? 'Permission expired. Request again if needed.'
                : 'Permission denied. Nothing sent.',
            loading: false,
          });
          return;
        }

        setInlineAiAnswer({ prompt, answer: '', loading: true });
        try {
          const permId = await createAiPermissionRecord({
            userId: profile.uid,
            chatId,
            permissionType: 'send',
            status: 'allowed',
            durationMs: 5 * 60 * 1000,
          });
          const sendRes = await aiRouterService.runPermittedAction<{
            ok: boolean;
            messageId: string;
          }>({
            uid: profile.uid,
            enabled: systemConfig.allowAiAssistant,
            dailyLimit: systemConfig.aiDailyLimit,
            payload: {
              action: 'send',
              permissionId: permId,
              chatId,
              chatTitle: activeTitle,
              messageText: exactText,
              senderName: profile.displayName,
              senderPhotoURL: profile.photoURL,
            },
          });
          setInlineAiAnswer({
            prompt,
            answer: `Sent to ${activeTitle} (Message ID: ${sendRes.messageId}).`,
            loading: false,
          });
        } catch (err) {
          setInlineAiAnswer(null);
          setAiError(err instanceof Error ? err.message : 'Unable to send message.');
        }
        return;
      }

      // Level 1 READ permission for reading/summarizing this specific chat ONLY
      if (detected === 'in_app_read') {
        if (!systemConfig.allowAiInChatRead) {
          setInlineAiAnswer({
            prompt,
            answer: 'In-chat AI reading is disabled by your workspace administrator.',
            loading: false,
          });
          return;
        }
        let permId = (await findActiveHourlyReadPermission(profile.uid, chatId))?.id;
        if (!permId) {
          const decision = await askPermissionModal({
            permissionType: 'read',
            chatId,
            chatTitle: activeTitle,
            isGroup: inboxItem?.type === 'group',
            memberCount: inboxItem?.type === 'group' ? members.length : undefined,
            targetSummary: `Forttran AI needs your permission to read "${activeTitle}" ONLY to answer: "${prompt}".`,
          });

          if (decision === 'deny' || decision === 'expired') {
            await createAiPermissionRecord({
              userId: profile.uid,
              chatId,
              permissionType: 'read',
              status: 'denied',
              durationMs: 0,
            });
            setInlineAiAnswer({
              prompt,
              answer:
                decision === 'expired'
                  ? 'Permission expired. Request again if needed.'
                  : 'Permission denied. I did not read this chat.',
              loading: false,
            });
            return;
          }

          permId = await createAiPermissionRecord({
            userId: profile.uid,
            chatId,
            permissionType: 'read',
            status: 'allowed',
            durationMs: decision === 'hour' ? 60 * 60 * 1000 : 5 * 60 * 1000,
          });
        }

        inlineTypewriterRef.current?.cancel();
        setInlineAiAnswer({ prompt, answer: '', loading: true });
        try {
          const readRes = await aiRouterService.runPermittedAction<{
            ok: boolean;
            answer: string;
          }>({
            uid: profile.uid,
            enabled: systemConfig.allowAiAssistant,
            dailyLimit: systemConfig.aiDailyLimit,
            payload: {
              action: 'read',
              permissionId: permId,
              chatId,
              chatTitle: activeTitle,
              question: prompt,
              messages: transcriptForAi,
            },
          });
          const typewriter = createSmoothTypewriter((visibleText) => {
            setInlineAiAnswer({ prompt, answer: visibleText, loading: false, isTyping: true });
          });
          inlineTypewriterRef.current = typewriter;
          typewriter.pushTarget(readRes.answer);
          await typewriter.finish(readRes.answer);
          if (inlineTypewriterRef.current === typewriter) {
            inlineTypewriterRef.current = null;
          }
          setInlineAiAnswer((prev) =>
            prev ? { ...prev, answer: readRes.answer, loading: false, isTyping: false } : prev,
          );
        } catch (err) {
          inlineTypewriterRef.current?.cancel();
          setInlineAiAnswer(null);
          setAiError(err instanceof Error ? err.message : 'Unable to read chat.');
        }
        return;
      }

      // General / Coding / Translator / Image Prompt @Forttran question (no chat history read)
      inlineTypewriterRef.current?.cancel();
      setInlineAiAnswer({ prompt, answer: '', loading: true, isTyping: true, continuing: false });
      const typewriter = createSmoothTypewriter((visibleText) => {
        setInlineAiAnswer((prev) => ({
          prompt,
          answer: visibleText,
          loading: false,
          isTyping: true,
          continuing: prev?.continuing ?? false,
        }));
      });
      inlineTypewriterRef.current = typewriter;

      try {
        const res = await aiRouterService.streamChat({
          uid: profile.uid,
          enabled: systemConfig.allowAiAssistant,
          dailyLimit: systemConfig.aiDailyLimit,
          prompt,
          history: [],
          enableWebSearch: systemConfig.allowAiWebSearch,
          onChunk: (partial) => {
            typewriter.pushTarget(partial);
          },
          onStatus: (status) => {
            setInlineAiAnswer((prev) =>
              prev ? { ...prev, continuing: status === 'continuing' } : prev,
            );
          },
        });
        await typewriter.finish(res.text);
        if (inlineTypewriterRef.current === typewriter) {
          inlineTypewriterRef.current = null;
        }
        setInlineAiAnswer({
          prompt,
          answer: res.text,
          loading: false,
          isTyping: false,
          continuing: false,
        });
      } catch (err) {
        typewriter.cancel();
        if (inlineTypewriterRef.current === typewriter) {
          inlineTypewriterRef.current = null;
        }
        setInlineAiAnswer(null);
        setAiError(err instanceof Error ? err.message : 'FortTran AI could not respond right now.');
      }
      return;
    }

    setDraft('');
    safeSetStorage(`fortran_draft_${profile.uid}_${chatId}`, '');
    setSmartReplies([]);
    setShowEmojiPicker(false);
    setShowAttachMenu(false);

    if (isTypingRef.current) {
      isTypingRef.current = false;
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      void setTypingStatus(chatId, profile.uid, false);
    }

    if (editingMsg) {
      const targetId = editingMsg.id;
      setEditingMsg(null);
      await editTextMessage(chatId, targetId, text, null);
      return;
    }

    if (checkSlowModeBlocked()) return;
    recordSlowModeSend();

    const activeReply = replyTo
      ? {
          id: replyTo.id,
          senderName: replyTo.senderName,
          text:
            replyTo.type === 'poll'
              ? `Poll: ${replyTo.pollQuestion}`
              : replyTo.type === 'image'
                ? replyTo.text || 'Photo'
                : replyTo.type === 'audio'
                  ? 'Voice note'
                  : resolveMessageText(replyTo),
        }
      : null;
    setReplyTo(null);

    const msgId = makeMessageId();
    setOptimisticMessages((prev) => [
      ...prev,
      {
        id: msgId,
        chatId,
        senderId: profile.uid,
        senderName: profile.displayName,
        senderPhotoURL: profile.photoURL,
        type: 'text',
        text,
        replyToId: activeReply?.id ?? '',
        replyToSenderName: activeReply?.senderName ?? '',
        replyToText: activeReply?.text ?? '',
        pollQuestion: '',
        pollOptions: [],
        pollVotes: {},
        reactions: {},
        starredBy: {},
        isEdited: false,
        isDeleted: false,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        pending: true,
        optimisticStatus: 'sending',
      },
    ]);

    try {
      await sendTextMessage({
        messageId: msgId,
        chatId,
        sender: profile,
        text,
        members,
        peerUid: inboxItem?.peerUid,
        replyTo: activeReply,
        encryptedPayload: null,
        expiresAtMs: computeExpiresAtMs(),
      });
    } catch (err) {
      setOptimisticMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, optimisticStatus: 'failed' } : m)),
      );
      setAiError(err instanceof Error ? err.message : 'Message failed to send.');
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const shouldSendOnEnter = settings.enterToSend
      ? e.key === 'Enter' && !e.shiftKey
      : e.key === 'Enter' && (e.metaKey || e.ctrlKey);
    if (shouldSendOnEnter) {
      e.preventDefault();
      void handleSend();
    } else if (e.key === 'Escape') {
      setShowEmojiPicker(false);
      setShowAttachMenu(false);
      setReplyTo(null);
      setEditingMsg(null);
      setPendingAttachment(null);
    }
  };

  const handleSummarize = async () => {
    if (summarizing || !profile || !chatId || !inboxItem) return;
    if (!systemConfig.allowAiInChatRead) {
      setAiError('In-chat AI reading & summarization is disabled by an administrator.');
      return;
    }
    setAiError(null);
    const activeTitle = chatDoc?.title || inboxItem.title;

    let permId = (await findActiveHourlyReadPermission(profile.uid, chatId))?.id;
    if (!permId) {
      const decision = await askPermissionModal({
        permissionType: 'read',
        chatId,
        chatTitle: activeTitle,
        isGroup: inboxItem.type === 'group',
        memberCount: inboxItem.type === 'group' ? members.length : undefined,
        targetSummary: `Allow Forttran AI to read "${activeTitle}" ONLY to summarise recent messages?`,
      });
      if (decision === 'deny' || decision === 'expired') {
        await createAiPermissionRecord({
          userId: profile.uid,
          chatId,
          permissionType: 'read',
          status: 'denied',
          durationMs: 0,
        });
        setAiError(
          decision === 'expired'
            ? 'Permission expired. Request again if needed.'
            : 'Permission denied. Chat was not read.',
        );
        return;
      }
      permId = await createAiPermissionRecord({
        userId: profile.uid,
        chatId,
        permissionType: 'read',
        status: 'allowed',
        durationMs: decision === 'hour' ? 60 * 60 * 1000 : 5 * 60 * 1000,
      });
    }

    setSummarizing(true);
    try {
      const res = await aiRouterService.runPermittedAction<{
        ok: boolean;
        answer: string;
      }>({
        uid: profile.uid,
        enabled: systemConfig.allowAiAssistant,
        dailyLimit: systemConfig.aiDailyLimit,
        payload: {
          action: 'read',
          permissionId: permId,
          chatId,
          chatTitle: activeTitle,
          question: 'Summarise this chat concisely with key points and action items.',
          messages: transcriptForAi,
        },
      });
      setSummaryText(res.answer);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to summarize conversation.');
    } finally {
      setSummarizing(false);
    }
  };

  const handleSmartReplies = async () => {
    if (loadingReplies || !profile || !systemConfig.allowAiSmartReplies) return;
    setAiError(null);
    setLoadingReplies(true);
    try {
      const replies = await aiRouterService.smartReplies({
        uid: profile.uid,
        enabled: systemConfig.allowAiAssistant,
        dailyLimit: systemConfig.aiDailyLimit,
        messages: transcriptForAi,
      });
      setSmartReplies(replies);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to suggest quick replies.');
    } finally {
      setLoadingReplies(false);
    }
  };

  const handleRewrite = async (tone: string) => {
    if (!draft.trim() || rewriting || !profile) return;
    setAiError(null);
    setRewriting(true);
    try {
      const revised = await aiRouterService.rewrite({
        uid: profile.uid,
        enabled: systemConfig.allowAiAssistant,
        dailyLimit: systemConfig.aiDailyLimit,
        draft,
        tone,
      });
      setDraft(revised);
      textareaRef.current?.focus();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to refine message.');
    } finally {
      setRewriting(false);
    }
  };

  const handleExportTranscript = () => {
    if (!inboxItem || visibleMessages.length === 0 || !systemConfig.allowChatExport) return;
    const lines = visibleMessages
      .filter((m) => !m.isDeleted)
      .map((m) => {
        const ts = formatMessageTime(m.createdAt);
        const resolved = resolveMessageText(m);
        const body =
          m.type === 'poll'
            ? `[Poll] ${m.pollQuestion}`
            : m.type === 'image'
              ? `[Photo] ${resolved || ''}`
              : m.type === 'audio'
                ? `[Voice note ${formatDuration(m.mediaDuration || 0)}]`
                : resolved;
        return `[${ts}] ${m.senderName}: ${body}`;
      })
      .join('\n');

    const blob = new Blob([`${chatDoc?.title || inboxItem.title}\n${'='.repeat(32)}\n${lines}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(chatDoc?.title || inboxItem.title).replace(/[^a-z0-9_-]/gi, '_')}_fortran.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInitiateCall = (kind: 'voice' | 'video') => {
    if (!inboxItem || inboxItem.type !== 'direct' || !inboxItem.peerUid || !chatId) return;
    const targetPeer: PublicProfile = peerProfile ?? {
      uid: inboxItem.peerUid,
      displayName: inboxItem.title,
      handle: inboxItem.title.toLowerCase().replace(/\s+/g, '_'),
      photoURL: inboxItem.photoURL,
      about: '',
      isOnline: false,
      lastSeen: null,
      createdAt: null,
      updatedAt: null,
    };
    void startCall(targetPeer, chatId, kind);
  };

  const handleToggleSelectMsg = useCallback((msgId: string) => {
    setSelectedMsgIds((prev) => {
      const next = new Set(prev);
      if (next.has(msgId)) next.delete(msgId);
      else next.add(msgId);
      return next;
    });
  }, []);

  const handleEnterSelectMode = useCallback((msgId: string) => {
    setSelectionMode(true);
    setSelectedMsgIds(new Set([msgId]));
  }, []);

  const handleCopySelected = () => {
    const selectedList = visibleMessages.filter((m) => selectedMsgIds.has(m.id));
    const text = selectedList
      .map((m) => resolveMessageText(m))
      .filter(Boolean)
      .join('\n');
    if (text) {
      void navigator.clipboard?.writeText(text);
    }
    setSelectionMode(false);
    setSelectedMsgIds(new Set());
  };

  const handleStarSelected = async () => {
    if (!chatId || !profile || selectedMsgIds.size === 0 || bulkActionBusy) return;
    setBulkActionBusy(true);
    try {
      await toggleStarMessages(chatId, profile.uid, Array.from(selectedMsgIds), true);
      setSelectionMode(false);
      setSelectedMsgIds(new Set());
    } finally {
      setBulkActionBusy(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (!chatId || !profile || selectedMsgIds.size === 0 || bulkActionBusy) return;
    const ownIds = visibleMessages
      .filter((m) => selectedMsgIds.has(m.id) && m.senderId === profile.uid && !m.isDeleted)
      .map((m) => m.id);
    if (ownIds.length === 0) return;
    setBulkActionBusy(true);
    try {
      await softDeleteMessages(chatId, ownIds);
      setSelectionMode(false);
      setSelectedMsgIds(new Set());
    } finally {
      setBulkActionBusy(false);
    }
  };

  if (!inboxItem || !profile) {
    return (
      <div className="hidden md:flex flex-1 flex-col items-center justify-center chat-canvas-grid px-8 text-center">
        <div className="max-w-md flex flex-col items-center p-8 rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-sm">
          <div className="mb-5 shadow-xs">
            <FortTranLogo size={56} />
          </div>
          <h2
            className="font-display text-2xl font-bold text-[var(--text-primary)] mb-2"
            style={{ textWrap: 'balance' }}
          >
            FortTran Web
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-6">
            Select a chat to start messaging, send voice notes, or make HD voice and video calls.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenNewChat}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4" />
              New Chat
            </button>
            <button
              type="button"
              onClick={() => onOpenAi()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-sm font-medium text-[var(--accent-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              FortTran AI
            </button>
          </div>
          <p className="mt-6 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <Lock className="w-3 h-3" />
            <span>Protected with Google Sign-In &amp; real-time sync</span>
          </p>
        </div>
      </div>
    );
  }

  const isPeerContact = Boolean(
    inboxItem.peerUid && contacts.some((c) => c.contactUid === inboxItem.peerUid),
  );
  const canSeePeerLastSeen = canViewPrivacy(peerProfile?.privacyLastSeen, isPeerContact);
  const canSeePeerPhoto = canViewPrivacy(peerProfile?.privacyPhoto, isPeerContact);
  const isPeerBlocked = Boolean(
    inboxItem.type === 'direct' &&
      inboxItem.peerUid &&
      settings.blockedUids.includes(inboxItem.peerUid),
  );

  const peerTrulyOnline = isUserTrulyOnline(peerProfile, presenceNowMs);
  const isRequestChat = Boolean(
    profile && isMessageRequest(inboxItem, contacts, deviceState, profile.uid),
  );

  let statusText = '';
  let statusHighlighted = false;
  if (typingPeers.length > 0) {
    statusHighlighted = true;
    statusText =
      inboxItem.type === 'group'
        ? `${typingPeers.map((p) => p.displayName.split(' ')[0]).join(', ')} typing...`
        : 'typing...';
  } else if (inboxItem.type === 'self') {
    statusText = 'Notes, links & reminders';
  } else if (inboxItem.type === 'group') {
    statusText = `${members.length} ${members.length === 1 ? 'member' : 'members'}`;
  } else if (isPeerBlocked) {
    statusText = 'Blocked';
  } else if (peerProfile && canSeePeerLastSeen) {
    if (peerTrulyOnline) {
      statusText = 'online';
      statusHighlighted = true;
    } else {
      statusText = `last seen ${formatLastSeen(peerProfile.lastSeen)}`;
    }
  } else {
    statusText = 'Direct message';
  }

  const isFavorite = isFavoriteChat(inboxItem.chatId);
  const myMember = members.find((m) => m.uid === uid);
  const readOnlyReason =
    systemConfig.readOnlyMode && !isAdmin
      ? 'Workspace is in read-only mode. Only administrators can send messages.'
      : inboxItem.type === 'group' && chatDoc?.adminOnly && myMember?.role !== 'admin'
        ? 'Only group admins can send messages in this group.'
        : null;

  return (
    <section
      aria-label={`Chat with ${inboxItem.title}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="flex-1 h-full flex flex-col min-w-0 relative overflow-hidden"
      style={{
        backgroundColor: wallpaper.color || 'var(--chat-wallpaper-base)',
      }}
    >
      {isDraggingFile && (
        <div className="absolute inset-0 z-40 bg-[var(--accent)]/15 backdrop-blur-xs border-2 border-dashed border-[var(--accent)] m-3 rounded-3xl flex flex-col items-center justify-center pointer-events-none">
          <div className="p-5 rounded-2xl bg-[var(--surface-elevated)] shadow-xl text-center max-w-xs border border-[var(--border-hairline)]">
            <Upload className="w-8 h-8 text-[var(--accent-text)] mx-auto mb-2" />
            <p className="font-display font-semibold text-sm text-[var(--text-primary)]">
              Drop file to attach
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Photos are compressed cleanly; documents under {maxDocumentKb} KB
            </p>
          </div>
        </div>
      )}
      {/* Custom Uploaded Image Wallpaper Layer */}
      {wallpaper.customImageUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-cover bg-center transition-all"
          style={{
            backgroundImage: `url(${wallpaper.customImageUrl})`,
            filter: `brightness(${wallpaper.brightness})`,
          }}
        />
      )}

      {/* Solid Brightness Overlay when no custom image */}
      {!wallpaper.customImageUrl && wallpaper.brightness !== 1 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundColor:
              wallpaper.brightness < 1
                ? `rgba(0, 0, 0, ${Math.min(0.65, (1 - wallpaper.brightness) * 1.1)})`
                : `rgba(255, 255, 255, ${Math.min(0.45, (wallpaper.brightness - 1.0) * 1.2)})`,
          }}
        />
      )}

      {/* Subtle SVG Doodle Pattern Overlay */}
      {patternSvg && !wallpaper.customImageUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: patternSvg,
            backgroundRepeat: 'repeat',
            opacity: wallpaper.doodleOpacity,
          }}
        />
      )}

      <ChatHeader
        title={chatDoc?.title || inboxItem.title}
        photoURL={inboxItem.type === 'direct' && !canSeePeerPhoto ? '' : inboxItem.photoURL}
        chatType={inboxItem.type}
        statusText={statusText}
        statusHighlighted={statusHighlighted}
        isPeerOnline={Boolean(
          inboxItem.type === 'direct' &&
            !isPeerBlocked &&
            canSeePeerLastSeen &&
            peerTrulyOnline,
        )}
        isVerified={Boolean(inboxItem.type === 'direct' && peerProfile?.isVerified)}
        canCall={Boolean(inboxItem.type === 'direct' && inboxItem.peerUid && !isPeerBlocked)}
        callActive={Boolean(activeCall)}
        isMuted={inboxItem.isMuted}
        isFavorite={isFavorite}
        showChatSearch={showChatSearch}
        focusMode={focusMode}
        summarizing={summarizing}
        hasMessages={visibleMessages.length > 0}
        disappearingLabel={disappearingLabel}
        adminOnlyBadge={Boolean(inboxItem.type === 'group' && chatDoc?.adminOnly)}
        onBackMobile={onBackMobile}
        onOpenInfo={onOpenInfo}
        onStartVoiceCall={() => handleInitiateCall('voice')}
        onStartVideoCall={() => handleInitiateCall('video')}
        onToggleSearch={() => {
          setShowChatSearch((v) => !v);
          setChatSearchQuery('');
        }}
        onToggleMute={() => {
          void updateInboxFlags(profile.uid, inboxItem.chatId, { isMuted: !inboxItem.isMuted });
        }}
        onToggleFavorite={() => toggleFavoriteChat(inboxItem.chatId)}
        onOpenWallpaper={() => onOpenWallpaper(inboxItem.chatId)}
        onSummarize={() => void handleSummarize()}
        onExportTranscript={handleExportTranscript}
        allowChatExport={systemConfig.allowChatExport !== false}
        onClearChat={() => clearChatHistoryLocally(inboxItem.chatId)}
        onDeleteChat={onDeleteChat ? () => setConfirmDeleteChat(true) : undefined}
        onSelectMessages={() => {
          setSelectionMode((v) => !v);
          setSelectedMsgIds(new Set());
        }}
        onToggleFocusMode={onToggleFocusMode}
      />

      {chatDoc?.pinnedMessageId && (
        <div className="px-4 py-2 bg-[var(--surface-panel)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0 z-10">
          <button
            type="button"
            onClick={() => handleJumpToMessage(chatDoc.pinnedMessageId!)}
            className="flex-1 min-w-0 flex items-center gap-2.5 text-left hover:opacity-85 transition-opacity cursor-pointer"
          >
            <Pin className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[var(--accent-text)] truncate">
                Pinned · {chatDoc.pinnedMessageSender || 'Message'}
              </p>
              <p className="text-xs text-[var(--text-primary)] truncate">
                {chatDoc.pinnedMessageText || 'Jump to pinned message'}
              </p>
            </div>
          </button>
          {canPinInChat && (
            <button
              type="button"
              onClick={() => void unpinChatMessage(inboxItem.chatId)}
              aria-label="Unpin message"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {selectionMode && (
        <div className="px-4 py-2.5 bg-[var(--surface-elevated)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 shrink-0 z-10 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
            <CheckSquare className="w-4 h-4 text-[var(--accent-text)]" />
            <span>{selectedMsgIds.size} selected</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={selectedMsgIds.size === 0 || bulkActionBusy}
              onClick={handleCopySelected}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-40 text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </button>
            <button
              type="button"
              disabled={selectedMsgIds.size === 0 || bulkActionBusy}
              onClick={() => void handleStarSelected()}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-40 text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Star className="w-3.5 h-3.5" />
              Star
            </button>
            {systemConfig.allowMessageDeletion &&
              visibleMessages.some((m) => selectedMsgIds.has(m.id) && m.senderId === profile.uid && !m.isDeleted) && (
                <button
                  type="button"
                  disabled={bulkActionBusy}
                  onClick={() => void handleDeleteSelected()}
                  className="px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 disabled:opacity-40 text-xs font-medium text-red-600 dark:text-red-400 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              )}
            <button
              type="button"
              onClick={() => {
                setSelectionMode(false);
                setSelectedMsgIds(new Set());
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {summaryText && (
        <div className="mx-3 mt-2.5 p-3.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--accent)]/25 shadow-sm shrink-0 z-10">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-semibold text-[var(--accent-text)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Conversation Summary
            </span>
            <button
              type="button"
              onClick={() => setSummaryText(null)}
              aria-label="Dismiss summary"
              className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs sm:text-[13px] text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
            {summaryText}
          </p>
        </div>
      )}

      {aiError && (
        <div className="mx-3 mt-2 px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-500/25 flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300 shrink-0 z-10">
          <span>{aiError}</span>
          <button
            type="button"
            onClick={() => setAiError(null)}
            aria-label="Dismiss notification"
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showChatSearch && (
        <div className="px-4 py-2.5 bg-[var(--surface-panel)] border-b border-[var(--border-hairline)] flex items-center gap-2 shrink-0 z-10">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            type="text"
            value={chatSearchQuery}
            onChange={(e) => setChatSearchQuery(e.target.value)}
            placeholder="Search messages in this chat..."
            autoFocus
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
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
            aria-label="Close in-chat search"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <MessageFeed
        scrollContainerRef={scrollContainerRef}
        messages={visibleMessages}
        loadingMessages={loadingMessages}
        hasOlderMessages={hasOlderMessages}
        loadingOlder={loadingOlder}
        onLoadOlder={() => void handleLoadOlderMessages()}
        chatSearchQuery={chatSearchQuery}
        currentUid={profile.uid}
        chatType={inboxItem.type}
        maxPeerReadMs={maxPeerReadMs}
        pinnedMessageId={chatDoc?.pinnedMessageId}
        unreadAnchorId={unreadAnchorId}
        showReadTicks={effectiveReadReceipts}
        aiEnabled={systemConfig.allowAiAssistant}
        aiDailyLimit={systemConfig.aiDailyLimit}
        allowEditing={systemConfig.allowMessageEditing}
        allowDeletion={systemConfig.allowMessageDeletion}
        allowForwarding={systemConfig.allowForwarding}
        allowReactions={systemConfig.allowReactions}
        allowLinkPreviews={systemConfig.allowLinkPreviews !== false}
        compactDensity={Boolean(settings.compactMessageDensity)}
        autoDownloadMedia={settings.autoDownloadMedia !== false && !dataSaverActive && !isRequestChat}
        dataSaverActive={dataSaverActive}
        onRemindMe={(m) => setRemindTarget(m)}
        autoPlayVoiceNoteId={
          systemConfig.allowVoiceNoteAutoPlay !== false && settings.autoPlayVoiceNotes !== false
            ? autoPlayVoiceNoteId
            : null
        }
        onVoiceNoteEnded={(endedId) => {
          if (
            systemConfig.allowVoiceNoteAutoPlay === false ||
            settings.autoPlayVoiceNotes === false
          ) {
            return;
          }
          const idx = visibleMessages.findIndex((m) => m.id === endedId);
          if (idx < 0) return;
          const nextVoice = visibleMessages
            .slice(idx + 1)
            .find((m) => !m.isDeleted && m.type === 'audio' && Boolean(m.mediaUrl));
          if (nextVoice) setAutoPlayVoiceNoteId(nextVoice.id);
        }}
        onVoiceAutoPlayHandled={(id) => {
          setAutoPlayVoiceNoteId((curr) => (curr === id ? null : curr));
        }}
        sharedAesKey={sharedAesKey}
        unreadableLegacyCount={chatSearchQuery ? 0 : unreadableLegacyCount}
        highlightedMsgId={highlightedMsgId}
        showScrollBottom={showScrollBottom}
        onScroll={handleScroll}
        onScrollToBottom={scrollToBottom}
        onReply={handleReplyMsg}
        onEdit={handleEditMsg}
        onForward={handleForwardMsg}
        onPinMessage={canPinInChat ? (m) => void handlePinMessage(m) : undefined}
        onMessageInfo={handleMessageInfo}
        onOpenLightbox={handleLightboxMsg}
        onJumpToMessage={handleJumpToMessage}
        onAskAi={handleAskAiCb}
        onOpenSafetyModal={handleOpenSafety}
        onManageLegacyKeys={() => setShowKeyBackupModal(true)}
        onDismissLegacyNotice={handleDismissLegacyNotice}
        onReportMessage={systemConfig.allowAbuseReporting ? handleReportMsg : undefined}
        selectionMode={selectionMode}
        selectedMsgIds={selectedMsgIds}
        onToggleSelect={handleToggleSelectMsg}
        onEnterSelectMode={handleEnterSelectMode}
      />

      {inlineAiAnswer && (
        <div className="mx-3 mb-2 p-3.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--accent)]/30 shadow-md shrink-0 z-10">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-semibold text-[var(--accent-text)] flex items-center gap-1.5 truncate">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">FortTran AI: {inlineAiAnswer.prompt}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                inlineTypewriterRef.current?.cancel();
                inlineTypewriterRef.current = null;
                setInlineAiAnswer(null);
              }}
              aria-label="Close AI response"
              className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {inlineAiAnswer.loading ? (
            <div className="flex items-center gap-2 py-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)]" />
              Forttran is thinking...
            </div>
          ) : (
            <>
              <div
                ref={inlineAnswerScrollRef}
                className="max-h-48 overflow-y-auto chat-scroll text-[var(--text-primary)]"
              >
                <AiMarkdownRenderer
                  text={inlineAiAnswer.answer}
                  isStreaming={Boolean(inlineAiAnswer.isTyping)}
                  showLinkPreviews={systemConfig.allowLinkPreviews !== false}
                />
              </div>
              {inlineAiAnswer.continuing && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--accent-text)] font-medium">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Continuing...</span>
                </div>
              )}
              {!inlineAiAnswer.isTyping && (
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(inlineAiAnswer.answer);
                      setInlineAiAnswer(null);
                      textareaRef.current?.focus();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SendHorizontal className="w-3.5 h-3.5" />
                    Use in reply
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(inlineAiAnswer.answer);
                      setInlineAiAnswer((prev) => (prev ? { ...prev, copied: true } : prev));
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {inlineAiAnswer.copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {inlineAiAnswer.copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {smartReplies.length > 0 && !isPeerBlocked && (
        <div className="mx-3 mb-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0 z-10">
          {smartReplies.map((reply, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setDraft(reply);
                setSmartReplies([]);
                textareaRef.current?.focus();
              }}
              className="px-3 py-1.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--accent)]/25 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--surface-selected)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {reply}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSmartReplies([])}
            aria-label="Clear smart replies"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {isRequestChat && !isPeerBlocked ? (
        <footer className="px-4 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--surface-panel)] shrink-0 z-10 space-y-2.5">
          <p className="text-xs text-[var(--text-secondary)] text-center leading-relaxed">
            <span className="font-semibold text-[var(--text-primary)]">{inboxItem.title}</span> isn’t in
            your contacts. They won’t see that you read their messages, and their photos and videos
            stay hidden until you accept.
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                const peer = inboxItem.peerUid;
                if (peer && !settings.blockedUids.includes(peer)) {
                  void updateSettings({ blockedUids: [...settings.blockedUids, peer] });
                }
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-red-600 bg-red-500/10 hover:bg-red-500/15 cursor-pointer"
            >
              Block
            </button>
            {systemConfig.allowAbuseReporting && (
              <button
                type="button"
                onClick={() => {
                  const lastFromPeer = [...messages]
                    .reverse()
                    .find((m) => m.senderId === inboxItem.peerUid && !m.isDeleted);
                  if (lastFromPeer) setReportTargetMsg(lastFromPeer);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--text-primary)] bg-[var(--surface-elevated)] border border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Report
              </button>
            )}
            <button
              type="button"
              onClick={() => inboxItem.peerUid && acceptPeer(inboxItem.peerUid)}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] cursor-pointer"
            >
              Accept
            </button>
          </div>
        </footer>
      ) : isPeerBlocked ? (
        <footer className="px-4 py-3 border-t border-[var(--border-hairline)] bg-[var(--surface-panel)] flex items-center justify-center shrink-0 z-10">
          <button
            type="button"
            onClick={() =>
              void updateSettings({
                blockedUids: settings.blockedUids.filter((id) => id !== inboxItem.peerUid),
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Ban className="w-3.5 h-3.5 text-red-500" />
            <span>You blocked this contact. Tap to unblock.</span>
          </button>
        </footer>
      ) : needsEmailVerificationToChat ? (
        <footer className="px-4 py-3 border-t border-[var(--border-hairline)] bg-amber-500/10 flex items-center justify-center shrink-0 z-10">
          <p className="text-xs font-medium text-amber-800 dark:text-amber-300 text-center">
            Verify your email address before sending messages in this workspace.
          </p>
        </footer>
      ) : (
        <>
          <ReplyPreview
            replyTo={replyTo}
            editingMsg={editingMsg}
            pendingAttachment={pendingAttachment}
            onClearReplyOrEdit={() => {
              setReplyTo(null);
              setEditingMsg(null);
              if (editingMsg) setDraft('');
            }}
            onClearAttachment={() => setPendingAttachment(null)}
          />

          {deviceState.scheduled.some((m) => m.chatId === chatId) && (
            <div className="mx-3 mb-1.5 px-3 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/20 shrink-0 space-y-1">
              {deviceState.scheduled
                .filter((m) => m.chatId === chatId)
                .sort((a, b) => a.sendAtMs - b.sendAtMs)
                .map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="min-w-0 truncate text-[var(--text-primary)]">
                      <span className="font-semibold text-[var(--accent-text)]">
                        {m.status === 'failed' ? 'Failed · ' : ''}
                        {new Date(m.sendAtMs).toLocaleString([], {
                          weekday: 'short',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>{' '}
                      · {m.text}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeScheduledMessage(m.id)}
                      className="shrink-0 text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
            </div>
          )}

          {uploadProgress !== null && (
            <div className="mx-3 mb-1.5 px-3 py-2 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] shrink-0">
              <div className="flex items-center justify-between mb-1">
                <span>Uploading…</span>
                <span className="font-mono-tabular">{Math.round(uploadProgress * 100)}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all"
                  style={{ width: `${Math.max(3, Math.round(uploadProgress * 100))}%` }}
                />
              </div>
            </div>
          )}
          <MessageInput
            textareaRef={textareaRef}
            draft={draft}
            isEditing={Boolean(editingMsg)}
            hasPendingAttachment={Boolean(pendingAttachment)}
            isRecording={isRecording}
            recordingSec={recordingSec}
            maxVoiceSeconds={maxVoiceSeconds}
            sendingMedia={sendingMedia}
            rewriting={rewriting}
            loadingReplies={loadingReplies}
            showEmojiPicker={showEmojiPicker}
            showAttachMenu={showAttachMenu}
            aiEnabled={systemConfig.allowAiAssistant}
            smartRepliesEnabled={systemConfig.allowAiSmartReplies}
            mediaEnabled={systemConfig.allowMediaUploads}
            voiceNotesEnabled={systemConfig.allowMediaUploads && systemConfig.allowVoiceNotes}
            allowPolls={systemConfig.allowPolls}
            allowQuickReplies={systemConfig.allowQuickReplies !== false}
            quickReplies={quickReplies}
            spellingAutoCheck={settings.spellingAutoCheck !== false}
            slowModeRemainingSec={slowModeRemainingSec}
            readOnlyReason={readOnlyReason}
            onToggleEmojiPicker={() => {
              setShowAttachMenu(false);
              setShowEmojiPicker((v) => !v);
            }}
            onToggleAttachMenu={() => {
              setShowEmojiPicker(false);
              setShowAttachMenu((v) => !v);
            }}
            onDraftChange={handleDraftChange}
            onKeyDown={handleKeyDown}
            onPickImage={(e) => void handlePickImage(e)}
            onPickDocument={(e) => void handlePickDocument(e)}
            onOpenSchedule={() => setShowScheduleModal(true)}
            onOpenPollModal={() => setShowPollModal(true)}
            onSmartReplies={() => void handleSmartReplies()}
            onRewrite={(tone) => void handleRewrite(tone)}
            onSend={() => void handleSend()}
            onStartRecording={() => void handleStartRecording()}
            onStopAndSendRecording={handleStopAndSendRecording}
            onCancelRecording={handleCancelRecording}
          />
        </>
      )}

      {showPollModal && (
        <CreatePollModal
          maxOptions={systemConfig.maxPollOptions || 6}
          onClose={() => setShowPollModal(false)}
          onCreatePoll={(question, options) => {
            setShowPollModal(false);
            void sendPollMessage({
              chatId: inboxItem.chatId,
              sender: profile,
              question,
              options,
              members,
              peerUid: inboxItem.peerUid,
              expiresAtMs: computeExpiresAtMs(),
            });
          }}
        />
      )}

      {forwardMsg && (
        <ForwardMessageModal
          message={forwardMsg}
          inboxItems={inboxItems}
          onClose={() => setForwardMsg(null)}
          onForwarded={(targetId) => onSelectChat(targetId)}
        />
      )}

      {lightboxMsg && (
        <MediaLightbox
          message={lightboxMsg}
          onClose={() => setLightboxMsg(null)}
          onAskAi={(m) => {
            if (m.mediaUrl) {
              onOpenAi({
                text: resolveMessageText(m) || 'Describe this image and help me reply to it.',
                mediaUrl: m.mediaUrl,
                mediaMime: m.mediaMime || 'image/webp',
                kind: 'image',
              });
            }
          }}
        />
      )}

      {messageInfoTarget && (
        <MessageInfoModal
          message={messageInfoTarget}
          chatType={inboxItem.type}
          members={members}
          currentUid={profile.uid}
          onClose={() => setMessageInfoTarget(null)}
        />
      )}

      {showSafetyModal && inboxItem.type === 'direct' && (
        <SafetyNumberModal
          peerName={peerProfile?.displayName || inboxItem.title}
          myPublicKey={profile.publicKey ?? ''}
          peerPublicKey={peerProfile?.publicKey ?? ''}
          onManageBackups={() => setShowKeyBackupModal(true)}
          onClose={() => setShowSafetyModal(false)}
        />
      )}

      {showKeyBackupModal && (
        <KeyBackupModal
          unreadableCount={unreadableLegacyCount}
          ownUnreadableCount={ownUnreadableLegacyIds.length}
          onCleanupOwn={handleCleanupOwnLegacy}
          onHideAllLegacy={handleDismissLegacyNotice}
          onRetryDecrypt={() => setFailedDecryptIds({})}
          onClose={() => setShowKeyBackupModal(false)}
        />
      )}

      {showScheduleModal && profile && chatId && inboxItem && (
        <ScheduleMessageModal
          initialText={draft}
          onClose={() => setShowScheduleModal(false)}
          onSchedule={(text, sendAtMs) => {
            addScheduledMessage({
              chatId,
              chatTitle: inboxItem.title,
              peerUid: inboxItem.peerUid || '',
              memberUids: members.map((m) => m.uid),
              text,
              sendAtMs,
            });
            if (inboxItem.type === 'direct' && inboxItem.peerUid) acceptPeer(inboxItem.peerUid);
            setShowScheduleModal(false);
            setDraft('');
            safeSetStorage(`fortran_draft_${profile.uid}_${chatId}`, '');
            setScheduleNotice(
              `Scheduled for ${new Date(sendAtMs).toLocaleString([], {
                weekday: 'short',
                hour: 'numeric',
                minute: '2-digit',
              })}`,
            );
            window.setTimeout(() => setScheduleNotice(null), 4000);
          }}
        />
      )}

      {remindTarget && chatId && inboxItem && (
        <RemindMeModal
          preview={resolveMessageText(remindTarget) || (remindTarget.type === 'image' ? 'Photo' : 'Message')}
          onClose={() => setRemindTarget(null)}
          onSet={(remindAtMs) => {
            addReminder({
              chatId,
              chatTitle: inboxItem.title,
              messageId: remindTarget.id,
              preview: (resolveMessageText(remindTarget) || 'Message').slice(0, 140),
              remindAtMs,
            });
            if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
              void Notification.requestPermission().catch(() => undefined);
            }
            setRemindTarget(null);
            setScheduleNotice('Reminder set');
            window.setTimeout(() => setScheduleNotice(null), 3000);
          }}
        />
      )}

      {scheduleNotice && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-24 z-50 px-4 py-2 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-lg text-xs font-medium text-[var(--text-primary)]">
          {scheduleNotice}
        </div>
      )}

      {reportTargetMsg && (
        <ReportModal
          reportedUid={reportTargetMsg.senderId}
          reportedName={reportTargetMsg.senderName}
          chatId={inboxItem.chatId}
          focusMessageId={reportTargetMsg.id}
          recentMessages={messages}
          sharedAesKey={sharedAesKey}
          alreadyBlocked={settings.blockedUids.includes(reportTargetMsg.senderId)}
          onBlockUser={async () => {
            if (!settings.blockedUids.includes(reportTargetMsg.senderId)) {
              await updateSettings({
                blockedUids: [...settings.blockedUids, reportTargetMsg.senderId],
              });
            }
          }}
          onClose={() => setReportTargetMsg(null)}
        />
      )}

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

      {confirmDeleteChat && onDeleteChat && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteChat(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl p-5"
          >
            <h3 className="font-display font-semibold text-base text-[var(--text-primary)]">
              {inboxItem.type === 'group' ? 'Leave and delete group?' : 'Delete chat?'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-1.5 leading-relaxed">
              {inboxItem.type === 'group'
                ? `You will leave "${chatDoc?.title || inboxItem.title}" and remove it from your chat list.`
                : `This removes "${chatDoc?.title || inboxItem.title}" from your chat list. Your account stays active.`}
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteChat(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = inboxItem.chatId;
                  setConfirmDeleteChat(false);
                  onDeleteChat(id);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-semibold text-white cursor-pointer"
              >
                Delete chat
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
