import type { Timestamp } from 'firebase/firestore';

export type ChatType = 'self' | 'direct' | 'group';
export type MessageType = 'text' | 'poll' | 'image' | 'audio' | 'call' | 'system';
export type MemberRole = 'admin' | 'member';
export type ThemeMode = 'light' | 'dark';
export type CallKind = 'voice' | 'video';
export type CallStatus = 'ringing' | 'active' | 'ended' | 'declined' | 'missed';
export type PrivacyLevel = 'everyone' | 'contacts' | 'nobody';
export type ChatFontSize = 'small' | 'medium' | 'large';
export type AccountStatus = 'active' | 'suspended';
export type AiProviderMode = 'auto_failover' | 'gemini' | 'groq' | 'openrouter';
export type AdminAiPreferredProvider = 'auto' | 'gemini' | 'groq' | 'openrouter';
export type AiResponseStyle = 'concise' | 'balanced' | 'detailed';
export type GlobalBannerTone = 'info' | 'warning' | 'success';

export interface UserSettings {
  privacyLastSeen: PrivacyLevel;
  privacyPhoto: PrivacyLevel;
  privacyAbout: PrivacyLevel;
  privacyStatus: PrivacyLevel;
  readReceipts: boolean;
  disappearingTimerSec: 0 | 86400 | 604800 | 7776000;
  blockedUids: string[];
  enterToSend: boolean;
  fontSize: ChatFontSize;
  notificationSounds: boolean;
  notificationPreviews: boolean;
  pushEnabled: boolean;
  compactMessageDensity: boolean;
  autoDownloadMedia: boolean;
  autoPlayVoiceNotes: boolean;
  spellingAutoCheck: boolean;
  muteUnknownNotifs: boolean;
  defaultChatFilter: 'all' | 'unread' | 'favorites' | 'groups';
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  handle: string;
  photoURL: string;
  about: string;
  isOnline: boolean;
  lastSeen: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  publicKey?: string;
  accountStatus?: AccountStatus;
  warningCount?: number;
  isVerified?: boolean;
  privacyLastSeen?: PrivacyLevel;
  privacyPhoto?: PrivacyLevel;
  privacyAbout?: PrivacyLevel;
  privacyStatus?: PrivacyLevel;
}

export interface PrivateUser {
  uid: string;
  email: string;
  phoneNumber?: string;
  theme: ThemeMode;
  settings?: Partial<UserSettings>;
  accountStatus?: AccountStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SystemConfig {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowSignups: boolean;
  allowCalls: boolean;
  allowMediaUploads: boolean;
  allowAiAssistant: boolean;
  activeAiProvider: AiProviderMode;
  aiDailyLimit: number;
  platformName: string;
  companyTagline: string;
  supportEmail: string;
  showWelcomeAdModal: boolean;
  allowGuestAccess: boolean;
  requireVerifiedEmailForChat: boolean;
  enforceAnnouncementConfirm: boolean;
  allowScreenShare: boolean;
  callMaxVideoKbps: number;
  callRingTimeoutSec: number;
  allowStatusUpdates: boolean;
  statusExpiryHours: number;
  maxGroupSize: number;
  allowDisappearingMessages: boolean;
  maxVoiceNoteSec: number;
  maxDocumentKb: number;
  allowAiInChatRead: boolean;
  allowAbuseReporting: boolean;
  playStartupSound: boolean;
  allowPolls: boolean;
  allowMessageEditing: boolean;
  allowMessageDeletion: boolean;
  maxPinnedChats: number;
  allowAiWebSearch: boolean;
  aiResponseStyle: AiResponseStyle;
  allowVoiceNotes: boolean;
  allowForwarding: boolean;
  allowReactions: boolean;
  allowGroupCreation: boolean;
  allowAiSmartReplies: boolean;
  maxPollOptions: number;
  defaultDisappearingTimerSec: 0 | 86400 | 604800 | 7776000;
  readOnlyMode: boolean;
  adminAiPreferredProvider: AdminAiPreferredProvider;
  allowAiReferenceImages: boolean;
  allowLinkPreviews: boolean;
  showTypingIndicators: boolean;
  showReadReceiptsGlobal: boolean;
  allowUserProfileEditing: boolean;
  maxMessageLength: number;
  slowModeSec: number;
  autoArchiveInactiveDays: number;
  globalBannerText: string;
  globalBannerTone: GlobalBannerTone;
  allowChatExport: boolean;
  allowQuickReplies: boolean;
  allowVoiceNoteAutoPlay: boolean;
  maxQuickReplies: number;
  updatedBy: string;
  updatedAt: Timestamp | null;
}

export interface AiKnowledgeConfig {
  content: string;
  updatedBy: string;
  updatedAt: Timestamp | null;
}

export interface ContactEntry {
  ownerId: string;
  contactUid: string;
  displayName: string;
  handle: string;
  photoURL: string;
  about: string;
  createdAt: Timestamp | null;
}

export interface ChatDoc {
  id: string;
  type: ChatType;
  title: string;
  description: string;
  photoURL: string;
  createdBy: string;
  lastMessageId: string;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageSenderName: string;
  lastMessageAt: Timestamp | null;
  pinnedMessageId?: string;
  pinnedMessageText?: string;
  pinnedMessageSender?: string;
  disappearingTimerSec?: 0 | 86400 | 604800 | 7776000;
  adminOnly?: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChatMember {
  chatId: string;
  uid: string;
  role: MemberRole;
  displayName: string;
  photoURL: string;
  isTyping: boolean;
  typingUpdatedAt: Timestamp | null;
  lastReadAt: Timestamp | null;
  joinedAt: Timestamp | null;
}

export interface InboxItem {
  chatId: string;
  ownerId: string;
  type: ChatType;
  title: string;
  photoURL: string;
  peerUid: string;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageSenderName: string;
  lastMessageType: MessageType;
  lastMessageAt: Timestamp | null;
  unreadCount: number;
  isPinned: boolean;
  isMuted: boolean;
  isArchived: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  senderPhotoURL: string;
  type: MessageType;
  text: string;
  isEncrypted?: boolean;
  ciphertext?: string;
  iv?: string;
  mediaUrl?: string;
  mediaMime?: string;
  mediaDuration?: number;
  replyToId: string;
  replyToSenderName: string;
  replyToText: string;
  pollQuestion: string;
  pollOptions: string[];
  pollVotes: Record<string, number>;
  reactions: Record<string, string>;
  starredBy: Record<string, boolean>;
  isEdited: boolean;
  isDeleted: boolean;
  isForwarded?: boolean;
  expiresAtMs?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  /** Client-only optimistic delivery state (not persisted to Firestore). */
  pending?: boolean;
  optimisticStatus?: 'sending' | 'sent' | 'failed';
}

export interface CallSession {
  callId: string;
  chatId: string;
  callerUid: string;
  callerName: string;
  callerPhotoURL: string;
  calleeUid: string;
  calleeName: string;
  calleePhotoURL: string;
  kind: CallKind;
  status: CallStatus;
  callProvider?: 'daily' | 'agora' | 'webrtc';
  offerSdp: string;
  answerSdp: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'impersonation'
  | 'scam_fraud'
  | 'inappropriate_content'
  | 'other';

export interface EvidenceSnippet {
  messageId: string;
  senderName: string;
  text: string;
  sentAt: string;
}

export interface AbuseReport {
  id: string;
  reporterUid: string;
  reporterName: string;
  reportedUid: string;
  reportedName: string;
  chatId: string;
  messageId: string;
  reason: ReportReason;
  details: string;
  evidence: EvidenceSnippet[];
  status: 'open' | 'dismissed' | 'warned' | 'banned';
  reviewedBy: string;
  resolutionNotes: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SystemAnnouncement {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'critical';
  active: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AdminAuditLog {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetUid: string;
  targetReportId: string;
  details: string;
  createdAt: Timestamp | null;
}

export interface StatusUpdateRecord {
  id: string;
  authorUid: string;
  authorName: string;
  authorPhotoURL: string;
  text: string;
  bgColor: string;
  imageUrl: string;
  visibility?: 'public' | 'contacts' | 'custom';
  viewerUids: string[];
  seenBy?: Record<string, boolean>;
  expiresAtMs: number;
  createdAt: Timestamp | null;
}

export type InboxFilter =
  | 'all'
  | 'unread'
  | 'favorites'
  | 'groups'
  | 'archived'
  | 'requests'
  | `folder:${string}`;
