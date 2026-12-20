import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { BLUEPRINT_LIMITS, clampString } from '../lib/validation';
import type { ChatMessage } from '../types/chat';

export type AiPermissionType = 'read' | 'draft' | 'send';
export type AiPermissionStatus = 'allowed' | 'denied' | 'used';

export interface AiPermissionRecord {
  id: string;
  userId: string;
  chatId: string;
  permissionType: AiPermissionType;
  grantedAt: number;
  expiresAt: number;
  status: AiPermissionStatus;
  approvedBy: string;
}

const hourlyReadMemoryCache = new Map<string, { id: string; expiresAt: number }>();

function makePermissionId(): string {
  return `aiperm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeAuditId(): string {
  return `aiaud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Checks if user has an active 1-hour READ permission for this single chatId.
 */
export async function findActiveHourlyReadPermission(
  userId: string,
  chatId: string,
): Promise<{ id: string; expiresAt: number } | null> {
  const cacheKey = `${userId}::${chatId}`;
  const cached = hourlyReadMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 5000) {
    return cached;
  }
  hourlyReadMemoryCache.delete(cacheKey);

  try {
    const q = query(
      collection(db, 'aiPermissions'),
      where('userId', '==', userId),
      where('chatId', '==', chatId),
      where('permissionType', '==', 'read'),
      where('status', '==', 'allowed'),
      limit(10),
    );
    const snap = await getDocs(q);
    const now = Date.now();
    for (const d of snap.docs) {
      const data = d.data() as { expiresAt?: number; grantedAt?: number };
      const exp = Number(data.expiresAt || 0);
      const granted = Number(data.grantedAt || 0);
      // Only reuse long-lived (1-hour) read grants automatically; single-use grants expire after execution
      if (exp > now + 10_000 && exp - granted >= 20 * 60 * 1000) {
        const hit = { id: d.id, expiresAt: exp };
        hourlyReadMemoryCache.set(cacheKey, hit);
        return hit;
      }
    }
  } catch {
    // Non-fatal fallback if index is still building; user will simply be prompted cleanly
  }
  return null;
}

export async function logAiAuditEvent(params: {
  userId: string;
  chatId: string;
  action: string;
  permissionType: AiPermissionType | 'blocked';
  permissionId?: string;
  status: string;
  details: string;
}): Promise<void> {
  const auditId = makeAuditId();
  try {
    await setDoc(doc(db, 'aiAuditLogs', auditId), {
      id: auditId,
      userId: params.userId,
      chatId: clampString(params.chatId || 'none', BLUEPRINT_LIMITS.ID_MAX),
      action: clampString(params.action, 80),
      permissionType: params.permissionType,
      permissionId: clampString(params.permissionId || '', BLUEPRINT_LIMITS.ID_MAX),
      status: clampString(params.status, 40),
      details: clampString(params.details, 400),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit telemetry
  }
}

export async function createAiPermissionRecord(params: {
  userId: string;
  chatId: string;
  permissionType: AiPermissionType;
  status: 'allowed' | 'denied';
  durationMs: number;
}): Promise<string> {
  const permId = makePermissionId();
  const now = Date.now();
  const expiresAt = now + Math.max(0, params.durationMs);

  const ref = doc(db, 'aiPermissions', permId);
  try {
    await setDoc(ref, {
      id: permId,
      userId: params.userId,
      chatId: clampString(params.chatId, BLUEPRINT_LIMITS.ID_MAX),
      permissionType: params.permissionType,
      grantedAt: now,
      expiresAt,
      status: params.status,
      approvedBy: params.userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `aiPermissions/${permId}`);
  }

  if (params.permissionType === 'read' && params.status === 'allowed' && params.durationMs >= 20 * 60 * 1000) {
    hourlyReadMemoryCache.set(`${params.userId}::${params.chatId}`, {
      id: permId,
      expiresAt,
    });
  }

  await logAiAuditEvent({
    userId: params.userId,
    chatId: params.chatId,
    action: `permission_${params.status}`,
    permissionType: params.permissionType,
    permissionId: permId,
    status: params.status,
    details: `${params.permissionType} permission ${params.status} (${Math.round(params.durationMs / 1000)}s window)`,
  });

  return permId;
}

/**
 * Reads messages from a SINGLE chatId ONLY after the user grants permission.
 */
export async function fetchSingleChatMessagesForAi(
  chatId: string,
  maxMessages = 40,
): Promise<{ sender: string; text: string }[]> {
  try {
    const q = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(maxMessages),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ChatMessage)
      .reverse()
      .filter((m) => !m.isDeleted && m.type !== 'system' && m.type !== 'call')
      .map((m) => {
        const clean =
          m.text &&
          ![
            'encrypted message',
            'message unavailable from an earlier device key',
            'message unavailable from an earlier key session',
          ].includes(m.text.trim().toLowerCase())
            ? m.text
            : '';
        return {
          sender: m.senderName || 'Member',
          text:
            m.type === 'poll'
              ? `Poll: ${m.pollQuestion}`
              : m.type === 'image'
                ? clean || '[Photo]'
                : m.type === 'audio'
                  ? '[Voice note]'
                  : clean,
        };
      })
      .filter((m) => Boolean(m.text));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `chats/${chatId}/messages`);
  }
}
