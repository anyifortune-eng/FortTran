import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  adminEmailToDocId,
  isSecondaryAdminEmail,
  isWhitelistedAdminEmail,
  isWhitelistedAdminPhone,
} from '../src/config/adminWhitelist.ts';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedFirebaseConfig: FirebaseAppletConfig | null = null;

export function getFirebaseConfig(): FirebaseAppletConfig {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const configPath = path.resolve(__dirname, '../firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  cachedFirebaseConfig = JSON.parse(raw) as FirebaseAppletConfig;
  return cachedFirebaseConfig;
}

function getDatabaseBaseUrl(): string {
  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}`;
}

export interface DecodedJwtClaims {
  uid: string;
  email?: string;
  phoneNumber?: string;
}

/**
 * Extracts user UID from Firebase ID Token JWT payload.
 * Authenticity is strictly enforced downstream by forwarding the Bearer ID Token
 * directly to Firestore REST API (which cryptographically verifies the signature and enforces firestore.rules).
 */
export function extractUidFromBearerToken(authHeader?: string): {
  idToken: string;
  claims: DecodedJwtClaims;
} | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const payloadJson = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    const payload = JSON.parse(payloadJson) as {
      user_id?: string;
      sub?: string;
      email?: string;
      phone_number?: string;
      exp?: number;
    };
    const uid = payload.user_id || payload.sub || '';
    if (!uid) return null;
    if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now() - 30_000) {
      return null;
    }
    return {
      idToken,
      claims: {
        uid,
        email: payload.email,
        phoneNumber: payload.phone_number,
      },
    };
  } catch {
    return null;
  }
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } }
  | { nullValue: null };

export function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function fromFirestoreValue(v?: FirestoreValue): unknown {
  if (!v) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map((item) => fromFirestoreValue(item));
  if ('mapValue' in v) {
    const obj: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v.mapValue.fields || {})) {
      obj[k] = fromFirestoreValue(val);
    }
    return obj;
  }
  return undefined;
}

export function fromFirestoreDoc(docJson: {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(docJson.fields || {})) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

export async function firestoreRestGetDoc(
  docPath: string,
  idToken: string,
): Promise<{ exists: boolean; data?: Record<string, unknown>; status: number; error?: string }> {
  const base = getDatabaseBaseUrl();
  const cleanPath = docPath.replace(/^\/+/, '');
  const res = await fetch(`${base}/documents/${cleanPath}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });

  if (res.status === 404) {
    return { exists: false, status: 404 };
  }

  const json = (await res.json().catch(() => ({}))) as {
    fields?: Record<string, FirestoreValue>;
    error?: { message?: string };
  };

  if (!res.ok) {
    return {
      exists: false,
      status: res.status,
      error: json.error?.message || `Firestore GET failed (${res.status})`,
    };
  }

  return {
    exists: true,
    status: res.status,
    data: fromFirestoreDoc(json),
  };
}

export interface VerifiedAdminInfo {
  uid: string;
  email: string;
  phoneNumber: string;
  authMethod:
    | 'email_whitelist'
    | 'phone_whitelist'
    | 'secondary_email_whitelist'
    | 'admins_doc'
    | 'firestore_rule';
}

/**
 * Cryptographically verifies the Firebase ID token with Google Identity Toolkit
 * (and/or Firestore REST) and checks whether the caller is a verified administrator
 * via verified email whitelist, verified phone whitelist, admins/{uid} doc, or
 * Firestore isAdmin() rule.
 */
export async function verifyAdminViaFirestoreRest(
  idToken: string,
): Promise<{ ok: true; admin: VerifiedAdminInfo } | { ok: false; status: number; error: string }> {
  const cfg = getFirebaseConfig();
  const base = getDatabaseBaseUrl();

  let verifiedUid = '';
  let verifiedEmail = '';
  let verifiedEmailFlag = false;
  let verifiedPhone = '';

  // 1. Cryptographically verify the ID token via Firebase Auth Identity Toolkit (public web apiKey, no IAM required)
  if (cfg.apiKey) {
    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        },
      );
      if (!lookupRes.ok) {
        if (lookupRes.status === 400 || lookupRes.status === 401) {
          return {
            ok: false,
            status: 401,
            error: 'Your session expired or is invalid. Please sign in again.',
          };
        }
      } else {
        const lookupJson = (await lookupRes.json().catch(() => ({}))) as {
          users?: Array<{
            localId?: string;
            email?: string;
            emailVerified?: boolean;
            phoneNumber?: string;
          }>;
        };
        const userRec = lookupJson.users?.[0];
        if (!userRec || !userRec.localId) {
          return {
            ok: false,
            status: 401,
            error: 'Could not verify your account session. Please sign in again.',
          };
        }
        verifiedUid = userRec.localId;
        verifiedEmail = (userRec.email || '').trim().toLowerCase();
        verifiedEmailFlag = Boolean(userRec.emailVerified);
        verifiedPhone = (userRec.phoneNumber || '').trim();

        // Check verified primary email whitelist (requires Google/Firebase verified email)
        if (verifiedEmailFlag && isWhitelistedAdminEmail(verifiedEmail)) {
          return {
            ok: true,
            admin: {
              uid: verifiedUid,
              email: verifiedEmail,
              phoneNumber: verifiedPhone,
              authMethod: 'email_whitelist',
            },
          };
        }

        // Check verified primary phone whitelist (Firebase Auth cryptographically verifies OTP phone numbers)
        if (verifiedPhone && isWhitelistedAdminPhone(verifiedPhone)) {
          return {
            ok: true,
            admin: {
              uid: verifiedUid,
              email: verifiedEmail,
              phoneNumber: verifiedPhone,
              authMethod: 'phone_whitelist',
            },
          };
        }

        // Check revocable secondary admin email whitelist (only active when no revocation doc exists)
        if (verifiedEmailFlag && isSecondaryAdminEmail(verifiedEmail)) {
          const revDoc = await firestoreRestGetDoc(
            `revoked_admins/${adminEmailToDocId(verifiedEmail)}`,
            idToken,
          );
          if (revDoc.status === 404 && !revDoc.exists) {
            return {
              ok: true,
              admin: {
                uid: verifiedUid,
                email: verifiedEmail,
                phoneNumber: verifiedPhone,
                authMethod: 'secondary_email_whitelist',
              },
            };
          }
          if (revDoc.exists) {
            return {
              ok: false,
              status: 403,
              error: 'Your secondary administrator access has been removed by the primary administrator.',
            };
          }
        }
      }
    } catch {
      // Fall through to Firestore REST cryptographic verification below
    }
  }

  // 2. Fallback/supplement: verify directly via Firestore REST admins/{uid} doc (enforces firestore.rules)
  if (verifiedUid) {
    try {
      const adminDoc = await firestoreRestGetDoc(`admins/${verifiedUid}`, idToken);
      if (adminDoc.exists) {
        return {
          ok: true,
          admin: {
            uid: verifiedUid,
            email: verifiedEmail,
            phoneNumber: verifiedPhone,
            authMethod: 'admins_doc',
          },
        };
      }
    } catch {
      // continue to final audit log rule check
    }
  }

  // 3. Final check: lightweight read against admin-only admin_audit_logs collection
  try {
    const res = await fetch(`${base}/documents/admin_audit_logs?pageSize=1`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (res.ok) {
      return {
        ok: true,
        admin: {
          uid: verifiedUid || 'verified_admin',
          email: verifiedEmail,
          phoneNumber: verifiedPhone,
          authMethod: 'firestore_rule',
        },
      };
    }
    if (res.status === 401) {
      return { ok: false, status: 401, error: 'Your session expired. Please sign in again.' };
    }
    if (res.status === 403) {
      const hint =
        verifiedEmail && !verifiedEmailFlag
          ? ` Please verify your email (${verifiedEmail}) or sign in with Google to use the Admin AI Assistant.`
          : '';
      return {
        ok: false,
        status: 403,
        error: `Administrator privileges are required to use the Admin AI Assistant.${hint}`,
      };
    }
    const errJson = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    return {
      ok: false,
      status: 502,
      error: errJson.error?.message || `Unable to verify admin access (${res.status}).`,
    };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Unable to reach verification service right now.',
    };
  }
}

export interface VerifiedPermissionDoc {
  id: string;
  userId: string;
  chatId: string;
  permissionType: 'read' | 'draft' | 'send';
  status: 'allowed' | 'denied' | 'used';
  expiresAtMs: number;
}

/**
 * Verifies a granular permission record directly against Firestore using the caller's Firebase ID token.
 */
export async function verifyFirestorePermission(params: {
  permissionId: string;
  expectedUid: string;
  expectedChatId: string;
  expectedType: 'read' | 'draft' | 'send';
  idToken: string;
}): Promise<{ ok: true; permission: VerifiedPermissionDoc } | { ok: false; status: number; error: string }> {
  const { permissionId, expectedUid, expectedChatId, expectedType, idToken } = params;
  if (!permissionId || !/^[a-zA-Z0-9_-]{1,128}$/.test(permissionId)) {
    return { ok: false, status: 400, error: 'Missing or invalid permissionId.' };
  }

  const fetched = await firestoreRestGetDoc(`aiPermissions/${permissionId}`, idToken);
  if (!fetched.exists || !fetched.data) {
    return {
      ok: false,
      status: fetched.status === 403 ? 403 : 404,
      error: fetched.error || 'Permission record not found.',
    };
  }

  const d = fetched.data;
  const userId = String(d.userId || '');
  const chatId = String(d.chatId || '');
  const permissionType = String(d.permissionType || '') as 'read' | 'draft' | 'send';
  const status = String(d.status || '') as 'allowed' | 'denied' | 'used';
  const expiresAtRaw = d.expiresAt;
  const expiresAtMs =
    typeof expiresAtRaw === 'number'
      ? expiresAtRaw
      : typeof expiresAtRaw === 'string'
        ? Date.parse(expiresAtRaw)
        : 0;

  if (userId !== expectedUid) {
    return { ok: false, status: 403, error: 'Permission belongs to a different user.' };
  }
  if (chatId !== expectedChatId) {
    return { ok: false, status: 403, error: 'Permission is scoped to a different chat.' };
  }
  if (permissionType !== expectedType) {
    return {
      ok: false,
      status: 403,
      error: `Permission type mismatch (expected ${expectedType}, got ${permissionType}).`,
    };
  }
  if (status === 'denied') {
    return { ok: false, status: 403, error: 'Permission denied. Nothing sent.' };
  }
  if (status === 'used') {
    return { ok: false, status: 403, error: 'Permission has already been used.' };
  }
  if (status !== 'allowed') {
    return { ok: false, status: 403, error: 'Permission is not active.' };
  }
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
    return { ok: false, status: 403, error: 'Permission expired. Request again if needed.' };
  }

  return {
    ok: true,
    permission: {
      id: permissionId,
      userId,
      chatId,
      permissionType,
      status,
      expiresAtMs,
    },
  };
}

export async function consumePermissionInFirestore(
  permissionId: string,
  idToken: string,
): Promise<boolean> {
  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const base = getDatabaseBaseUrl();
  const docName = `projects/${cfg.projectId}/databases/${dbId}/documents/aiPermissions/${permissionId}`;

  const res = await fetch(`${base}/documents:commit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields: {
              status: toFirestoreValue('used'),
            },
          },
          updateMask: { fieldPaths: ['status', 'updatedAt'] },
          updateTransforms: [
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: { exists: true },
        },
      ],
    }),
  });

  return res.ok;
}

export async function sendChatMessageViaFirestoreRest(params: {
  idToken: string;
  chatId: string;
  messageId: string;
  senderUid: string;
  senderName: string;
  senderPhotoURL: string;
  text: string;
  permissionId: string;
}): Promise<{ ok: true; messageId: string } | { ok: false; status: number; error: string }> {
  const {
    idToken,
    chatId,
    messageId,
    senderUid,
    senderName,
    senderPhotoURL,
    text,
    permissionId,
  } = params;

  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const base = getDatabaseBaseUrl();
  const docPrefix = `projects/${cfg.projectId}/databases/${dbId}/documents`;

  const cleanText = text.trim().slice(0, 4000);
  const preview = cleanText.slice(0, 500);
  const auditId = `aiaud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const writes = [
    // 1. Mark single-use send permission as 'used'
    {
      update: {
        name: `${docPrefix}/aiPermissions/${permissionId}`,
        fields: {
          status: toFirestoreValue('used'),
        },
      },
      updateMask: { fieldPaths: ['status', 'updatedAt'] },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: true },
    },
    // 2. Create real chat message in chats/{chatId}/messages/{messageId}
    {
      update: {
        name: `${docPrefix}/chats/${chatId}/messages/${messageId}`,
        fields: {
          chatId: toFirestoreValue(chatId),
          senderId: toFirestoreValue(senderUid),
          senderName: toFirestoreValue(senderName.slice(0, 60) || 'FortTran User'),
          senderPhotoURL: toFirestoreValue(senderPhotoURL.slice(0, 65000)),
          type: toFirestoreValue('text'),
          text: toFirestoreValue(cleanText),
          replyToId: toFirestoreValue(''),
          replyToSenderName: toFirestoreValue(''),
          replyToText: toFirestoreValue(''),
          pollQuestion: toFirestoreValue(''),
          pollOptions: toFirestoreValue([]),
          pollVotes: toFirestoreValue({}),
          reactions: toFirestoreValue({}),
          starredBy: toFirestoreValue({}),
          isEdited: toFirestoreValue(false),
          isDeleted: toFirestoreValue(false),
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
      currentDocument: { exists: false },
    },
    // 3. Update parent chat summary
    {
      update: {
        name: `${docPrefix}/chats/${chatId}`,
        fields: {
          lastMessageId: toFirestoreValue(messageId),
          lastMessageText: toFirestoreValue(preview),
          lastMessageSenderId: toFirestoreValue(senderUid),
          lastMessageSenderName: toFirestoreValue(senderName.slice(0, 60) || 'FortTran User'),
        },
      },
      updateMask: {
        fieldPaths: [
          'lastMessageId',
          'lastMessageText',
          'lastMessageSenderId',
          'lastMessageSenderName',
          'lastMessageAt',
          'updatedAt',
        ],
      },
      updateTransforms: [
        { fieldPath: 'lastMessageAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
      currentDocument: { exists: true },
    },
    // 4. Update sender inbox summary
    {
      update: {
        name: `${docPrefix}/userChats/${senderUid}/inbox/${chatId}`,
        fields: {
          lastMessageText: toFirestoreValue(preview),
          lastMessageSenderId: toFirestoreValue(senderUid),
          lastMessageSenderName: toFirestoreValue(senderName.slice(0, 60) || 'FortTran User'),
          lastMessageType: toFirestoreValue('text'),
          unreadCount: toFirestoreValue(0),
          isArchived: toFirestoreValue(false),
        },
      },
      updateMask: {
        fieldPaths: [
          'lastMessageText',
          'lastMessageSenderId',
          'lastMessageSenderName',
          'lastMessageType',
          'lastMessageAt',
          'unreadCount',
          'isArchived',
          'updatedAt',
        ],
      },
      updateTransforms: [
        { fieldPath: 'lastMessageAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
      currentDocument: { exists: true },
    },
    // 5. Append immutable audit log entry
    {
      update: {
        name: `${docPrefix}/aiAuditLogs/${auditId}`,
        fields: {
          id: toFirestoreValue(auditId),
          userId: toFirestoreValue(senderUid),
          chatId: toFirestoreValue(chatId),
          action: toFirestoreValue('in_app_send_executed'),
          permissionType: toFirestoreValue('send'),
          permissionId: toFirestoreValue(permissionId),
          status: toFirestoreValue('success'),
          details: toFirestoreValue(`Sent message ${messageId} via Forttran AI`),
        },
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    },
  ];

  const res = await fetch(`${base}/documents:commit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ writes }),
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    return {
      ok: false,
      status: res.status,
      error: errJson.error?.message || `Failed to commit message (${res.status})`,
    };
  }

  return { ok: true, messageId };
}
