import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { BLUEPRINT_LIMITS, clampString } from '../lib/validation';
import {
  ADMIN_EMAILS,
  adminEmailToDocId,
  isPrimaryAdmin,
  isSecondaryAdminEmail,
} from '../config/adminWhitelist';
import type {
  AbuseReport,
  AccountStatus,
  AdminAiPreferredProvider,
  AdminAuditLog,
  AiKnowledgeConfig,
  AiProviderMode,
  AiResponseStyle,
  EvidenceSnippet,
  GlobalBannerTone,
  PrivateUser,
  PublicProfile,
  ReportReason,
  SystemAnnouncement,
  SystemConfig,
} from '../types/chat';

export const BOOTSTRAP_ADMIN_EMAIL = ADMIN_EMAILS[1];

export const DEFAULT_AI_KNOWLEDGE: AiKnowledgeConfig = {
  content: '',
  updatedBy: '',
  updatedAt: null,
};

export const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  maintenanceMode: false,
  maintenanceMessage:
    'FortTran is undergoing brief scheduled maintenance to keep messaging fast and reliable. Please check back shortly.',
  allowSignups: true,
  allowCalls: true,
  allowMediaUploads: true,
  allowAiAssistant: true,
  activeAiProvider: 'auto_failover',
  aiDailyLimit: 60,
  platformName: 'FortTran',
  companyTagline: 'Enterprise Messaging & AI Workspace',
  supportEmail: 'support@forttran.app',
  showWelcomeAdModal: true,
  allowGuestAccess: true,
  requireVerifiedEmailForChat: false,
  enforceAnnouncementConfirm: true,
  allowScreenShare: true,
  callMaxVideoKbps: 950,
  callRingTimeoutSec: 42,
  allowStatusUpdates: true,
  statusExpiryHours: 24,
  maxGroupSize: 100,
  allowDisappearingMessages: true,
  maxVoiceNoteSec: 48,
  maxDocumentKb: 175,
  allowAiInChatRead: true,
  allowAbuseReporting: true,
  playStartupSound: true,
  allowPolls: true,
  allowMessageEditing: true,
  allowMessageDeletion: true,
  maxPinnedChats: 5,
  allowAiWebSearch: true,
  aiResponseStyle: 'balanced',
  allowVoiceNotes: true,
  allowForwarding: true,
  allowReactions: true,
  allowGroupCreation: true,
  allowAiSmartReplies: true,
  maxPollOptions: 6,
  defaultDisappearingTimerSec: 0,
  readOnlyMode: false,
  adminAiPreferredProvider: 'auto',
  allowAiReferenceImages: true,
  allowLinkPreviews: true,
  showTypingIndicators: true,
  showReadReceiptsGlobal: true,
  allowUserProfileEditing: true,
  maxMessageLength: 4000,
  slowModeSec: 0,
  autoArchiveInactiveDays: 0,
  globalBannerText: '',
  globalBannerTone: 'info',
  allowChatExport: true,
  allowQuickReplies: true,
  allowVoiceNoteAutoPlay: true,
  maxQuickReplies: 15,
  updatedBy: '',
  updatedAt: null,
};

function clampNumber(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function mergeSystemConfig(raw?: Partial<SystemConfig> | null): SystemConfig {
  const provider = raw?.activeAiProvider;
  const activeAiProvider: AiProviderMode =
    provider === 'gemini' || provider === 'groq' || provider === 'openrouter'
      ? provider
      : 'auto_failover';
  const style = raw?.aiResponseStyle;
  const aiResponseStyle: AiResponseStyle =
    style === 'concise' || style === 'detailed' ? style : 'balanced';
  return {
    maintenanceMode: Boolean(raw?.maintenanceMode),
    maintenanceMessage:
      typeof raw?.maintenanceMessage === 'string' && raw.maintenanceMessage.trim()
        ? raw.maintenanceMessage
        : DEFAULT_SYSTEM_CONFIG.maintenanceMessage,
    allowSignups: raw?.allowSignups !== false,
    allowCalls: raw?.allowCalls !== false,
    allowMediaUploads: raw?.allowMediaUploads !== false,
    allowAiAssistant: raw?.allowAiAssistant !== false,
    activeAiProvider,
    aiDailyLimit: clampNumber(raw?.aiDailyLimit, DEFAULT_SYSTEM_CONFIG.aiDailyLimit, 1, 5000),
    platformName:
      typeof raw?.platformName === 'string' && raw.platformName.trim()
        ? raw.platformName.trim().slice(0, 40)
        : DEFAULT_SYSTEM_CONFIG.platformName,
    companyTagline:
      typeof raw?.companyTagline === 'string' && raw.companyTagline.trim()
        ? raw.companyTagline.trim().slice(0, 100)
        : DEFAULT_SYSTEM_CONFIG.companyTagline,
    supportEmail:
      typeof raw?.supportEmail === 'string'
        ? raw.supportEmail.trim().slice(0, 160)
        : DEFAULT_SYSTEM_CONFIG.supportEmail,
    showWelcomeAdModal: raw?.showWelcomeAdModal !== false,
    allowGuestAccess: raw?.allowGuestAccess !== false,
    requireVerifiedEmailForChat: Boolean(raw?.requireVerifiedEmailForChat),
    enforceAnnouncementConfirm: raw?.enforceAnnouncementConfirm !== false,
    allowScreenShare: raw?.allowScreenShare !== false,
    callMaxVideoKbps: clampNumber(
      raw?.callMaxVideoKbps,
      DEFAULT_SYSTEM_CONFIG.callMaxVideoKbps,
      250,
      2500,
    ),
    callRingTimeoutSec: clampNumber(
      raw?.callRingTimeoutSec,
      DEFAULT_SYSTEM_CONFIG.callRingTimeoutSec,
      15,
      120,
    ),
    allowStatusUpdates: raw?.allowStatusUpdates !== false,
    statusExpiryHours: clampNumber(
      raw?.statusExpiryHours,
      DEFAULT_SYSTEM_CONFIG.statusExpiryHours,
      6,
      72,
    ),
    maxGroupSize: clampNumber(raw?.maxGroupSize, DEFAULT_SYSTEM_CONFIG.maxGroupSize, 5, 250),
    allowDisappearingMessages: raw?.allowDisappearingMessages !== false,
    maxVoiceNoteSec: clampNumber(
      raw?.maxVoiceNoteSec,
      DEFAULT_SYSTEM_CONFIG.maxVoiceNoteSec,
      15,
      180,
    ),
    maxDocumentKb: clampNumber(raw?.maxDocumentKb, DEFAULT_SYSTEM_CONFIG.maxDocumentKb, 50, 250),
    allowAiInChatRead: raw?.allowAiInChatRead !== false,
    allowAbuseReporting: raw?.allowAbuseReporting !== false,
    playStartupSound: raw?.playStartupSound !== false,
    allowPolls: raw?.allowPolls !== false,
    allowMessageEditing: raw?.allowMessageEditing !== false,
    allowMessageDeletion: raw?.allowMessageDeletion !== false,
    maxPinnedChats: clampNumber(raw?.maxPinnedChats, DEFAULT_SYSTEM_CONFIG.maxPinnedChats, 1, 15),
    allowAiWebSearch: raw?.allowAiWebSearch !== false,
    aiResponseStyle,
    allowVoiceNotes: raw?.allowVoiceNotes !== false,
    allowForwarding: raw?.allowForwarding !== false,
    allowReactions: raw?.allowReactions !== false,
    allowGroupCreation: raw?.allowGroupCreation !== false,
    allowAiSmartReplies: raw?.allowAiSmartReplies !== false,
    maxPollOptions: clampNumber(raw?.maxPollOptions, DEFAULT_SYSTEM_CONFIG.maxPollOptions, 2, 10),
    defaultDisappearingTimerSec:
      raw?.defaultDisappearingTimerSec === 86400 ||
      raw?.defaultDisappearingTimerSec === 604800 ||
      raw?.defaultDisappearingTimerSec === 7776000
        ? raw.defaultDisappearingTimerSec
        : 0,
    readOnlyMode: Boolean(raw?.readOnlyMode),
    adminAiPreferredProvider:
      raw?.adminAiPreferredProvider === 'gemini' ||
      raw?.adminAiPreferredProvider === 'groq' ||
      raw?.adminAiPreferredProvider === 'openrouter'
        ? raw.adminAiPreferredProvider
        : 'auto',
    allowAiReferenceImages: raw?.allowAiReferenceImages !== false,
    allowLinkPreviews: raw?.allowLinkPreviews !== false,
    showTypingIndicators: raw?.showTypingIndicators !== false,
    showReadReceiptsGlobal: raw?.showReadReceiptsGlobal !== false,
    allowUserProfileEditing: raw?.allowUserProfileEditing !== false,
    maxMessageLength: clampNumber(
      raw?.maxMessageLength,
      DEFAULT_SYSTEM_CONFIG.maxMessageLength,
      500,
      4000,
    ),
    slowModeSec: clampNumber(raw?.slowModeSec, DEFAULT_SYSTEM_CONFIG.slowModeSec, 0, 60),
    autoArchiveInactiveDays: clampNumber(
      raw?.autoArchiveInactiveDays,
      DEFAULT_SYSTEM_CONFIG.autoArchiveInactiveDays,
      0,
      365,
    ),
    globalBannerText:
      typeof raw?.globalBannerText === 'string'
        ? raw.globalBannerText.trim().slice(0, 180)
        : '',
    globalBannerTone:
      raw?.globalBannerTone === 'warning' || raw?.globalBannerTone === 'success'
        ? raw.globalBannerTone
        : 'info',
    allowChatExport: raw?.allowChatExport !== false,
    allowQuickReplies: raw?.allowQuickReplies !== false,
    allowVoiceNoteAutoPlay: raw?.allowVoiceNoteAutoPlay !== false,
    maxQuickReplies: clampNumber(
      raw?.maxQuickReplies,
      DEFAULT_SYSTEM_CONFIG.maxQuickReplies,
      5,
      50,
    ),
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : '',
    updatedAt: raw?.updatedAt ?? null,
  };
}

export async function fetchSystemConfigOnce(): Promise<SystemConfig> {
  try {
    const snap = await getDoc(doc(db, 'system_config', 'global'));
    if (!snap.exists()) return { ...DEFAULT_SYSTEM_CONFIG };
    return mergeSystemConfig(snap.data() as Partial<SystemConfig>);
  } catch {
    return { ...DEFAULT_SYSTEM_CONFIG };
  }
}

export function subscribeSystemConfig(onData: (config: SystemConfig) => void): () => void {
  return onSnapshot(
    doc(db, 'system_config', 'global'),
    (snap) => {
      if (!snap.exists()) {
        onData({ ...DEFAULT_SYSTEM_CONFIG });
      } else {
        onData(mergeSystemConfig(snap.data() as Partial<SystemConfig>));
      }
    },
    () => {
      onData({ ...DEFAULT_SYSTEM_CONFIG });
    },
  );
}

export function isBootstrapAdminEmail(email?: string | null, phone?: string | null): boolean {
  return isPrimaryAdmin(email, phone);
}

export async function isSecondaryAdminRevoked(email: string): Promise<boolean> {
  if (!isSecondaryAdminEmail(email)) return false;
  try {
    const snap = await getDoc(doc(db, 'revoked_admins', adminEmailToDocId(email)));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function verifyAdminAccess(
  uid: string,
  email?: string | null,
  phoneNumber?: string | null,
  emailVerified = false,
): Promise<boolean> {
  if (isPrimaryAdmin(email, phoneNumber)) return true;
  if (email && emailVerified && isSecondaryAdminEmail(email)) {
    try {
      const revokedSnap = await getDoc(doc(db, 'revoked_admins', adminEmailToDocId(email)));
      return !revokedSnap.exists();
    } catch {
      return false;
    }
  }
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchRevokedAdminEmails(): Promise<Set<string>> {
  try {
    const snap = await getDocs(collection(db, 'revoked_admins'));
    const revoked = new Set<string>();
    snap.docs.forEach((d) => {
      const data = d.data() as { email?: unknown };
      if (typeof data.email === 'string' && data.email.trim()) {
        revoked.add(data.email.trim().toLowerCase());
      }
    });
    return revoked;
  } catch {
    return new Set<string>();
  }
}

export async function adminRevokeSecondaryAdmin(params: {
  primaryAdminUid: string;
  primaryAdminEmail: string;
  targetEmail: string;
}): Promise<void> {
  const normalized = params.targetEmail.trim().toLowerCase();
  if (!isSecondaryAdminEmail(normalized)) {
    throw new Error('Only secondary administrators can be removed here.');
  }
  const overrideId = adminEmailToDocId(normalized);
  try {
    await setDoc(doc(db, 'revoked_admins', overrideId), {
      email: normalized,
      revokedBy: clampString(params.primaryAdminEmail || params.primaryAdminUid, BLUEPRINT_LIMITS.EMAIL_MAX),
      revokedAt: serverTimestamp(),
    });
    await writeAuditLog({
      adminUid: params.primaryAdminUid,
      adminEmail: params.primaryAdminEmail,
      action: 'revoke_secondary_admin',
      details: `Removed secondary admin access for ${normalized}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `revoked_admins/${overrideId}`);
  }
}

export async function adminRestoreSecondaryAdmin(params: {
  primaryAdminUid: string;
  primaryAdminEmail: string;
  targetEmail: string;
}): Promise<void> {
  const normalized = params.targetEmail.trim().toLowerCase();
  if (!isSecondaryAdminEmail(normalized)) {
    throw new Error('Only secondary administrators can be restored here.');
  }
  const overrideId = adminEmailToDocId(normalized);
  try {
    await deleteDoc(doc(db, 'revoked_admins', overrideId));
    await writeAuditLog({
      adminUid: params.primaryAdminUid,
      adminEmail: params.primaryAdminEmail,
      action: 'restore_secondary_admin',
      details: `Restored secondary admin access for ${normalized}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `revoked_admins/${overrideId}`);
  }
}

export async function fetchAiKnowledgeOnce(): Promise<AiKnowledgeConfig> {
  try {
    const snap = await getDoc(doc(db, 'system_config', 'ai_knowledge'));
    if (!snap.exists()) return { ...DEFAULT_AI_KNOWLEDGE };
    const data = snap.data() as Partial<AiKnowledgeConfig>;
    return {
      content: typeof data.content === 'string' ? data.content : '',
      updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : '',
      updatedAt: data.updatedAt ?? null,
    };
  } catch {
    return { ...DEFAULT_AI_KNOWLEDGE };
  }
}

export function subscribeAiKnowledge(
  onData: (knowledge: AiKnowledgeConfig) => void,
): () => void {
  return onSnapshot(
    doc(db, 'system_config', 'ai_knowledge'),
    (snap) => {
      if (!snap.exists()) {
        onData({ ...DEFAULT_AI_KNOWLEDGE });
      } else {
        const data = snap.data() as Partial<AiKnowledgeConfig>;
        onData({
          content: typeof data.content === 'string' ? data.content : '',
          updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : '',
          updatedAt: data.updatedAt ?? null,
        });
      }
    },
    () => {
      onData({ ...DEFAULT_AI_KNOWLEDGE });
    },
  );
}

export async function submitAbuseReport(params: {
  reporterUid: string;
  reporterName: string;
  reportedUid: string;
  reportedName: string;
  chatId: string;
  messageId?: string;
  reason: ReportReason;
  details: string;
  evidence: EvidenceSnippet[];
}): Promise<string> {
  const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const cleanEvidence = params.evidence.slice(0, 5).map((item) => ({
    messageId: clampString(item.messageId, BLUEPRINT_LIMITS.ID_MAX),
    senderName: clampString(item.senderName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
    text: clampString(item.text, 500),
    sentAt: clampString(item.sentAt, 64),
  }));

  try {
    await setDoc(doc(db, 'reports', reportId), {
      id: reportId,
      reporterUid: params.reporterUid,
      reporterName: clampString(params.reporterName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      reportedUid: params.reportedUid,
      reportedName: clampString(params.reportedName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      chatId: clampString(params.chatId, BLUEPRINT_LIMITS.ID_MAX),
      messageId: clampString(params.messageId || '', BLUEPRINT_LIMITS.ID_MAX),
      reason: params.reason,
      details: clampString(params.details, BLUEPRINT_LIMITS.REPORT_DETAILS_MAX),
      evidence: cleanEvidence,
      status: 'open',
      reviewedBy: '',
      resolutionNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reportId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
  }
}

export interface AdminUserRecord {
  publicProfile: PublicProfile;
  privateUser: PrivateUser | null;
}

export async function fetchAdminUsers(maxUsers = 100): Promise<AdminUserRecord[]> {
  try {
    const [pubSnap, privSnap] = await Promise.all([
      getDocs(query(collection(db, 'publicProfiles'), limit(maxUsers))),
      getDocs(query(collection(db, 'privateUsers'), limit(maxUsers))),
    ]);
    const privMap = new Map<string, PrivateUser>();
    privSnap.docs.forEach((d) => {
      privMap.set(d.id, d.data() as PrivateUser);
    });
    return pubSnap.docs.map((d) => {
      const pub = d.data() as PublicProfile;
      return {
        publicProfile: pub,
        privateUser: privMap.get(pub.uid) ?? null,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'publicProfiles');
  }
}

export async function fetchAdminReports(maxReports = 80): Promise<AbuseReport[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(maxReports)),
    );
    return snap.docs.map((d) => d.data() as AbuseReport);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'reports');
  }
}

export async function fetchAdminAuditLogs(maxLogs = 80): Promise<AdminAuditLog[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'admin_audit_logs'),
        orderBy('createdAt', 'desc'),
        limit(maxLogs),
      ),
    );
    return snap.docs.map((d) => d.data() as AdminAuditLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin_audit_logs');
  }
}

export async function fetchAllAnnouncements(maxItems = 30): Promise<SystemAnnouncement[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(maxItems)),
    );
    return snap.docs.map((d) => d.data() as SystemAnnouncement);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'announcements');
  }
}

export function subscribeActiveAnnouncements(
  onData: (items: SystemAnnouncement[]) => void,
): () => void {
  const q = query(
    collection(db, 'announcements'),
    where('active', '==', true),
    limit(5),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as SystemAnnouncement);
      list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      onData(list);
    },
    () => {
      onData([]);
    },
  );
}

async function writeAuditLog(params: {
  adminUid: string;
  adminEmail: string;
  action: string;
  targetUid?: string;
  targetReportId?: string;
  details: string;
}): Promise<void> {
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await setDoc(doc(db, 'admin_audit_logs', logId), {
    id: logId,
    adminUid: params.adminUid,
    adminEmail: clampString(params.adminEmail || BOOTSTRAP_ADMIN_EMAIL, BLUEPRINT_LIMITS.EMAIL_MAX),
    action: clampString(params.action, 80),
    targetUid: clampString(params.targetUid || '', BLUEPRINT_LIMITS.ID_MAX),
    targetReportId: clampString(params.targetReportId || '', BLUEPRINT_LIMITS.ID_MAX),
    details: clampString(params.details, 400),
    createdAt: serverTimestamp(),
  });
}

export async function adminSetUserStatus(params: {
  adminUid: string;
  adminEmail: string;
  adminPhone?: string | null;
  targetUid: string;
  targetEmail?: string | null;
  targetPhone?: string | null;
  status: AccountStatus;
  reason: string;
}): Promise<void> {
  if (
    !isPrimaryAdmin(params.adminEmail, params.adminPhone) &&
    isPrimaryAdmin(params.targetEmail, params.targetPhone)
  ) {
    throw new Error('Primary administrator accounts cannot be suspended by a secondary admin.');
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'publicProfiles', params.targetUid), {
      accountStatus: params.status,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'privateUsers', params.targetUid), {
      accountStatus: params.status,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: params.status === 'suspended' ? 'suspend_user' : 'restore_user',
      targetUid: params.targetUid,
      details: params.reason || `Set accountStatus to ${params.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${params.targetUid}`);
  }
}

export async function adminResolveReport(params: {
  adminUid: string;
  adminEmail: string;
  reportId: string;
  targetUid: string;
  resolution: 'dismissed' | 'warned' | 'banned';
  notes: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', params.reportId), {
      status: params.resolution,
      reviewedBy: clampString(params.adminEmail || params.adminUid, BLUEPRINT_LIMITS.EMAIL_MAX),
      resolutionNotes: clampString(params.notes, 400),
      updatedAt: serverTimestamp(),
    });

    if (params.resolution === 'warned' && params.targetUid) {
      await updateDoc(doc(db, 'publicProfiles', params.targetUid), {
        warningCount: increment(1),
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (params.resolution === 'banned' && params.targetUid) {
      await adminSetUserStatus({
        adminUid: params.adminUid,
        adminEmail: params.adminEmail,
        targetUid: params.targetUid,
        status: 'suspended',
        reason: `Banned via moderation report ${params.reportId}: ${params.notes}`,
      });
      return;
    }

    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: `report_${params.resolution}`,
      targetUid: params.targetUid,
      targetReportId: params.reportId,
      details: params.notes || `Report marked ${params.resolution}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${params.reportId}`);
  }
}

export async function adminPublishAnnouncement(params: {
  adminUid: string;
  adminEmail: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'critical';
}): Promise<void> {
  const id = `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'announcements', id), {
      id,
      title: clampString(params.title, BLUEPRINT_LIMITS.ANNOUNCEMENT_TITLE_MAX),
      body: clampString(params.body, BLUEPRINT_LIMITS.ANNOUNCEMENT_BODY_MAX),
      severity: params.severity,
      active: true,
      createdBy: params.adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: 'publish_announcement',
      details: clampString(params.title, 200),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function adminToggleAnnouncement(params: {
  adminUid: string;
  adminEmail: string;
  announcementId: string;
  active: boolean;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'announcements', params.announcementId), {
      active: params.active,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: params.active ? 'activate_announcement' : 'deactivate_announcement',
      details: `Announcement ${params.announcementId}`,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `announcements/${params.announcementId}`,
    );
  }
}

export async function adminLogComplianceExport(params: {
  adminUid: string;
  adminEmail: string;
  targetUid: string;
  format: 'json' | 'csv';
}): Promise<void> {
  await writeAuditLog({
    adminUid: params.adminUid,
    adminEmail: params.adminEmail,
    action: `export_metadata_${params.format}`,
    targetUid: params.targetUid,
    details: `Exported account metadata packet (${params.format.toUpperCase()})`,
  });
}

export async function adminUpdateSystemConfig(params: {
  adminUid: string;
  adminEmail: string;
  config: Omit<SystemConfig, 'updatedBy' | 'updatedAt'>;
}): Promise<void> {
  const safeMsg = clampString(
    params.config.maintenanceMessage || DEFAULT_SYSTEM_CONFIG.maintenanceMessage,
    400,
  );
  const safePlatformName =
    clampString(params.config.platformName || DEFAULT_SYSTEM_CONFIG.platformName, 40) ||
    DEFAULT_SYSTEM_CONFIG.platformName;
  const safeTagline =
    clampString(params.config.companyTagline || DEFAULT_SYSTEM_CONFIG.companyTagline, 100) ||
    DEFAULT_SYSTEM_CONFIG.companyTagline;
  const safeSupportEmail = clampString(
    params.config.supportEmail ?? DEFAULT_SYSTEM_CONFIG.supportEmail,
    160,
  );
  const safeLimit = clampNumber(params.config.aiDailyLimit, 60, 1, 5000);
  const safeVideoKbps = clampNumber(params.config.callMaxVideoKbps, 950, 250, 2500);
  const safeRingTimeout = clampNumber(params.config.callRingTimeoutSec, 42, 15, 120);
  const safeStatusHours = clampNumber(params.config.statusExpiryHours, 24, 6, 72);
  const safeGroupSize = clampNumber(params.config.maxGroupSize, 100, 5, 250);
  const safeVoiceSec = clampNumber(params.config.maxVoiceNoteSec, 48, 15, 180);
  const safeDocKb = clampNumber(params.config.maxDocumentKb, 175, 50, 250);
  const safePinnedChats = clampNumber(params.config.maxPinnedChats, 5, 1, 15);
  const safeMaxPollOptions = clampNumber(params.config.maxPollOptions, 6, 2, 10);
  const safeDisappearingTimer =
    params.config.defaultDisappearingTimerSec === 86400 ||
    params.config.defaultDisappearingTimerSec === 604800 ||
    params.config.defaultDisappearingTimerSec === 7776000
      ? params.config.defaultDisappearingTimerSec
      : 0;
  const safeResponseStyle: AiResponseStyle =
    params.config.aiResponseStyle === 'concise' || params.config.aiResponseStyle === 'detailed'
      ? params.config.aiResponseStyle
      : 'balanced';
  const safeAdminAiProvider: AdminAiPreferredProvider =
    params.config.adminAiPreferredProvider === 'gemini' ||
    params.config.adminAiPreferredProvider === 'groq' ||
    params.config.adminAiPreferredProvider === 'openrouter'
      ? params.config.adminAiPreferredProvider
      : 'auto';
  const safeMaxMessageLength = clampNumber(params.config.maxMessageLength, 4000, 500, 4000);
  const safeSlowModeSec = clampNumber(params.config.slowModeSec, 0, 0, 60);
  const safeAutoArchiveDays = clampNumber(params.config.autoArchiveInactiveDays, 0, 0, 365);
  const safeBannerText = clampString(params.config.globalBannerText || '', 180);
  const safeBannerTone: GlobalBannerTone =
    params.config.globalBannerTone === 'warning' || params.config.globalBannerTone === 'success'
      ? params.config.globalBannerTone
      : 'info';
  const safeMaxQuickReplies = clampNumber(params.config.maxQuickReplies, 15, 5, 50);

  try {
    await setDoc(
      doc(db, 'system_config', 'global'),
      {
        maintenanceMode: Boolean(params.config.maintenanceMode),
        maintenanceMessage: safeMsg,
        allowSignups: Boolean(params.config.allowSignups),
        allowCalls: Boolean(params.config.allowCalls),
        allowMediaUploads: Boolean(params.config.allowMediaUploads),
        allowAiAssistant: Boolean(params.config.allowAiAssistant),
        activeAiProvider: params.config.activeAiProvider,
        aiDailyLimit: safeLimit,
        platformName: safePlatformName,
        companyTagline: safeTagline,
        supportEmail: safeSupportEmail,
        showWelcomeAdModal: Boolean(params.config.showWelcomeAdModal),
        allowGuestAccess: Boolean(params.config.allowGuestAccess),
        requireVerifiedEmailForChat: Boolean(params.config.requireVerifiedEmailForChat),
        enforceAnnouncementConfirm: Boolean(params.config.enforceAnnouncementConfirm),
        allowScreenShare: Boolean(params.config.allowScreenShare),
        callMaxVideoKbps: safeVideoKbps,
        callRingTimeoutSec: safeRingTimeout,
        allowStatusUpdates: Boolean(params.config.allowStatusUpdates),
        statusExpiryHours: safeStatusHours,
        maxGroupSize: safeGroupSize,
        allowDisappearingMessages: Boolean(params.config.allowDisappearingMessages),
        maxVoiceNoteSec: safeVoiceSec,
        maxDocumentKb: safeDocKb,
        allowAiInChatRead: Boolean(params.config.allowAiInChatRead),
        allowAbuseReporting: Boolean(params.config.allowAbuseReporting),
        playStartupSound: Boolean(params.config.playStartupSound),
        allowPolls: Boolean(params.config.allowPolls),
        allowMessageEditing: Boolean(params.config.allowMessageEditing),
        allowMessageDeletion: Boolean(params.config.allowMessageDeletion),
        maxPinnedChats: safePinnedChats,
        allowAiWebSearch: Boolean(params.config.allowAiWebSearch),
        aiResponseStyle: safeResponseStyle,
        allowVoiceNotes: Boolean(params.config.allowVoiceNotes),
        allowForwarding: Boolean(params.config.allowForwarding),
        allowReactions: Boolean(params.config.allowReactions),
        allowGroupCreation: Boolean(params.config.allowGroupCreation),
        allowAiSmartReplies: Boolean(params.config.allowAiSmartReplies),
        maxPollOptions: safeMaxPollOptions,
        defaultDisappearingTimerSec: safeDisappearingTimer,
        readOnlyMode: Boolean(params.config.readOnlyMode),
        adminAiPreferredProvider: safeAdminAiProvider,
        allowAiReferenceImages: params.config.allowAiReferenceImages !== false,
        allowLinkPreviews: params.config.allowLinkPreviews !== false,
        showTypingIndicators: params.config.showTypingIndicators !== false,
        showReadReceiptsGlobal: params.config.showReadReceiptsGlobal !== false,
        allowUserProfileEditing: params.config.allowUserProfileEditing !== false,
        maxMessageLength: safeMaxMessageLength,
        slowModeSec: safeSlowModeSec,
        autoArchiveInactiveDays: safeAutoArchiveDays,
        globalBannerText: safeBannerText,
        globalBannerTone: safeBannerTone,
        allowChatExport: params.config.allowChatExport !== false,
        allowQuickReplies: params.config.allowQuickReplies !== false,
        allowVoiceNoteAutoPlay: params.config.allowVoiceNoteAutoPlay !== false,
        maxQuickReplies: safeMaxQuickReplies,
        updatedBy: clampString(params.adminEmail || params.adminUid, BLUEPRINT_LIMITS.EMAIL_MAX),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: 'update_system_config',
      details: `brand=${safePlatformName}, readOnly=${params.config.readOnlyMode}, maint=${params.config.maintenanceMode}, signups=${params.config.allowSignups}, adminAi=${safeAdminAiProvider}, refImgs=${params.config.allowAiReferenceImages !== false}, slowMode=${safeSlowModeSec}s, maxMsg=${safeMaxMessageLength}, chatExport=${params.config.allowChatExport !== false}, quickReplies=${params.config.allowQuickReplies !== false}, banner=${safeBannerText ? safeBannerTone : 'off'}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'system_config/global');
  }
}

export async function adminSetUserVerified(params: {
  adminUid: string;
  adminEmail: string;
  targetUid: string;
  isVerified: boolean;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'publicProfiles', params.targetUid), {
      isVerified: Boolean(params.isVerified),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: params.isVerified ? 'verify_user' : 'unverify_user',
      targetUid: params.targetUid,
      details: params.isVerified ? 'Granted verified badge' : 'Removed verified badge',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${params.targetUid}`);
  }
}

export async function adminDeleteUserAccountData(params: {
  adminUid: string;
  adminEmail: string;
  adminPhone?: string | null;
  targetUid: string;
  targetDisplayName: string;
  targetEmail?: string | null;
  targetPhone?: string | null;
}): Promise<void> {
  if (params.targetUid === params.adminUid) {
    throw new Error('You cannot delete your own active administrator profile.');
  }
  if (
    !isPrimaryAdmin(params.adminEmail, params.adminPhone) &&
    isPrimaryAdmin(params.targetEmail, params.targetPhone)
  ) {
    throw new Error('Primary administrator accounts cannot be deleted by a secondary admin.');
  }
  try {
    await Promise.all([
      deleteDoc(doc(db, 'publicProfiles', params.targetUid)),
      deleteDoc(doc(db, 'privateUsers', params.targetUid)),
    ]);
    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: 'delete_user_profile',
      targetUid: params.targetUid,
      details: `Removed directory & private profile for ${clampString(params.targetDisplayName || params.targetUid, 80)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `publicProfiles/${params.targetUid}`);
  }
}

export async function adminUpdateAiKnowledge(params: {
  adminUid: string;
  adminEmail: string;
  content: string;
}): Promise<void> {
  const safeContent = clampString(params.content || '', 4000);
  try {
    await setDoc(
      doc(db, 'system_config', 'ai_knowledge'),
      {
        content: safeContent,
        updatedBy: clampString(params.adminEmail || params.adminUid, BLUEPRINT_LIMITS.EMAIL_MAX),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: 'update_ai_knowledge',
      details: `Updated AI knowledge instructions (${safeContent.length} chars)`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'system_config/ai_knowledge');
  }
}

export async function adminUpdateAnnouncement(params: {
  adminUid: string;
  adminEmail: string;
  announcementId: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'critical';
}): Promise<void> {
  const safeTitle = clampString(params.title, BLUEPRINT_LIMITS.ANNOUNCEMENT_TITLE_MAX);
  const safeBody = clampString(params.body, BLUEPRINT_LIMITS.ANNOUNCEMENT_BODY_MAX);
  try {
    await updateDoc(doc(db, 'announcements', params.announcementId), {
      title: safeTitle,
      body: safeBody,
      severity: params.severity,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: 'update_announcement',
      details: `Updated ${params.announcementId}: ${safeTitle}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `announcements/${params.announcementId}`);
  }
}

export async function adminDeleteAnnouncement(params: {
  adminUid: string;
  adminEmail: string;
  announcementId: string;
  title: string;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', params.announcementId));
    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: 'delete_announcement',
      details: `Deleted announcement: ${clampString(params.title, 80)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `announcements/${params.announcementId}`);
  }
}

export async function adminResetUserWarnings(params: {
  adminUid: string;
  adminEmail: string;
  targetUid: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'publicProfiles', params.targetUid), {
      warningCount: 0,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: 'reset_user_warnings',
      targetUid: params.targetUid,
      details: 'Reset moderation warning count to 0',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${params.targetUid}`);
  }
}



