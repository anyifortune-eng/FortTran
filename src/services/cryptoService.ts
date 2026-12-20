// Web Crypto API End-to-End Encryption (ECDH P-256 + AES-GCM 256-bit)
// Supports a multi-key local keyring in IndexedDB plus optional passphrase-encrypted
// recovery backups (PBKDF2-SHA256 + AES-256-GCM) so users never lose access across devices.

const DB_NAME = 'fortran_e2ee_keystore';
const DB_VERSION = 2;
const STORE_NAME = 'identity_keys';
const KEYRING_STORE = 'keyring_entries';

export interface StoredKeyRecord {
  uid: string;
  privateKey: CryptoKey;
  publicKeyJwkString: string;
  extractable?: boolean;
  createdAt?: number;
}

interface KeyringEntry {
  id: string;
  uid: string;
  privateKey: CryptoKey;
  publicKeyJwkString: string;
  createdAt: number;
  label?: string;
}

export interface EncryptedKeyBackupPayload {
  version: 1;
  app: 'FortTran';
  uid: string;
  salt: string;
  iv: string;
  ciphertext: string;
  keyCount: number;
  createdAt: string;
}

const memoryKeyPairCache = new Map<string, StoredKeyRecord>();
const memoryKeyringCache = new Map<string, KeyringEntry[]>();
const derivedAesCache = new Map<string, CryptoKey>();

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'uid' });
      }
      if (!db.objectStoreNames.contains(KEYRING_STORE)) {
        const ring = db.createObjectStore(KEYRING_STORE, { keyPath: 'id' });
        ring.createIndex('by_uid', 'uid', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open keystore'));
  });
}

function makeKeyringId(uid: string, publicKeyJwkString: string): string {
  return `${uid}::${publicKeyJwkString}`;
}

async function readKeyRecord(uid: string): Promise<StoredKeyRecord | null> {
  const cached = memoryKeyPairCache.get(uid);
  if (cached) return cached;
  try {
    const db = await openKeyDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(uid);
      req.onsuccess = () => {
        const res = req.result as StoredKeyRecord | undefined;
        if (res?.privateKey && res?.publicKeyJwkString) {
          memoryKeyPairCache.set(uid, res);
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeKeyRecord(record: StoredKeyRecord): Promise<void> {
  memoryKeyPairCache.set(record.uid, record);
  try {
    const db = await openKeyDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // non-fatal in memory-only fallback
  }
}

async function readKeyring(uid: string): Promise<KeyringEntry[]> {
  const cached = memoryKeyringCache.get(uid);
  if (cached && cached.length > 0) return cached;
  try {
    const db = await openKeyDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(KEYRING_STORE, 'readonly');
      const store = tx.objectStore(KEYRING_STORE);
      const index = store.indexNames.contains('by_uid') ? store.index('by_uid') : null;
      const req = index ? index.getAll(uid) : store.getAll();
      req.onsuccess = () => {
        const rows = ((req.result as KeyringEntry[]) || []).filter(
          (r) => r && r.uid === uid && r.privateKey && r.publicKeyJwkString,
        );
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        memoryKeyringCache.set(uid, rows);
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function saveKeyringEntry(entry: KeyringEntry): Promise<void> {
  const existing = memoryKeyringCache.get(entry.uid) ?? [];
  const next = [entry, ...existing.filter((e) => e.id !== entry.id)];
  memoryKeyringCache.set(entry.uid, next);
  try {
    const db = await openKeyDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(KEYRING_STORE, 'readwrite');
      tx.objectStore(KEYRING_STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // non-fatal in memory-only fallback
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function serializePublicJwk(exported: JsonWebKey): string {
  return JSON.stringify({
    kty: exported.kty,
    crv: exported.crv,
    x: exported.x,
    y: exported.y,
  });
}

async function createPortableKeyPair(uid: string, label?: string): Promise<StoredKeyRecord> {
  const pair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey'],
  );
  const exported = await window.crypto.subtle.exportKey('jwk', pair.publicKey);
  const publicKeyJwkString = serializePublicJwk(exported);
  const now = Date.now();
  const record: StoredKeyRecord = {
    uid,
    privateKey: pair.privateKey,
    publicKeyJwkString,
    extractable: true,
    createdAt: now,
  };
  await writeKeyRecord(record);
  await saveKeyringEntry({
    id: makeKeyringId(uid, publicKeyJwkString),
    uid,
    privateKey: pair.privateKey,
    publicKeyJwkString,
    createdAt: now,
    label,
  });
  return record;
}

export async function ensureIdentityKeyPair(uid: string): Promise<StoredKeyRecord | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  const existing = await readKeyRecord(uid);
  if (existing) {
    // Ensure existing primary key is also present in the multi-key keyring
    const ring = await readKeyring(uid);
    const id = makeKeyringId(uid, existing.publicKeyJwkString);
    if (!ring.some((e) => e.id === id)) {
      await saveKeyringEntry({
        id,
        uid,
        privateKey: existing.privateKey,
        publicKeyJwkString: existing.publicKeyJwkString,
        createdAt: existing.createdAt ?? Date.now(),
        label: 'Primary device key',
      });
    }
    return existing;
  }
  return createPortableKeyPair(uid, 'Primary device key');
}

export async function rotateToPortableIdentityKey(uid: string): Promise<StoredKeyRecord | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  // Preserve current key inside the keyring so older messages stay decryptable
  const current = await readKeyRecord(uid);
  if (current) {
    await saveKeyringEntry({
      id: makeKeyringId(uid, current.publicKeyJwkString),
      uid,
      privateKey: current.privateKey,
      publicKeyJwkString: current.publicKeyJwkString,
      createdAt: current.createdAt ?? Date.now(),
      label: 'Archived device key',
    });
  }
  const next = await createPortableKeyPair(uid, 'Portable device key');
  for (const k of Array.from(derivedAesCache.keys())) {
    if (k.startsWith(`${uid}::`)) derivedAesCache.delete(k);
  }
  return next;
}

async function importPeerPublicKey(peerPublicKeyJwkString: string): Promise<CryptoKey | null> {
  try {
    const jwk = JSON.parse(peerPublicKeyJwkString) as JsonWebKey;
    return await window.crypto.subtle.importKey(
      'jwk',
      { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, ext: true },
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
  } catch {
    return null;
  }
}

export async function deriveSharedAesKey(
  myUid: string,
  peerPublicKeyJwkString: string,
): Promise<CryptoKey | null> {
  if (!peerPublicKeyJwkString || typeof window === 'undefined' || !window.crypto?.subtle) {
    return null;
  }

  const cacheKey = `${myUid}::${peerPublicKeyJwkString}`;
  const cached = derivedAesCache.get(cacheKey);
  if (cached) return cached;

  const myIdentity = await ensureIdentityKeyPair(myUid);
  if (!myIdentity) return null;

  try {
    const peerPublicKey = await importPeerPublicKey(peerPublicKeyJwkString);
    if (!peerPublicKey) return null;
    const aesKey = await window.crypto.subtle.deriveKey(
      { name: 'ECDH', public: peerPublicKey },
      myIdentity.privateKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    derivedAesCache.set(cacheKey, aesKey);
    return aesKey;
  } catch {
    return null;
  }
}

export async function deriveCandidateAesKeys(
  myUid: string,
  peerPublicKeyJwkString: string,
): Promise<CryptoKey[]> {
  if (!peerPublicKeyJwkString || typeof window === 'undefined' || !window.crypto?.subtle) {
    return [];
  }
  const peerPublicKey = await importPeerPublicKey(peerPublicKeyJwkString);
  if (!peerPublicKey) return [];

  const keysOut: CryptoKey[] = [];
  const seenPublic = new Set<string>();
  const primary = await ensureIdentityKeyPair(myUid);
  const ring = await readKeyring(myUid);

  const sources: { publicKeyJwkString: string; privateKey: CryptoKey }[] = [];
  if (primary) {
    sources.push(primary);
    seenPublic.add(primary.publicKeyJwkString);
  }
  for (const entry of ring) {
    if (!seenPublic.has(entry.publicKeyJwkString)) {
      seenPublic.add(entry.publicKeyJwkString);
      sources.push(entry);
    }
  }

  for (const src of sources) {
    try {
      const aes = await window.crypto.subtle.deriveKey(
        { name: 'ECDH', public: peerPublicKey },
        src.privateKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      );
      keysOut.push(aes);
    } catch {
      // skip incompatible key
    }
  }
  return keysOut;
}

export async function encryptDirectText(
  plaintext: string,
  aesKey: CryptoKey,
): Promise<{ ciphertext: string; iv: string }> {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    encoded,
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    iv: bytesToBase64(iv),
  };
}

export async function decryptDirectText(
  ciphertext: string,
  iv: string,
  aesKey: CryptoKey,
): Promise<string | null> {
  try {
    const ivBytes = base64ToBytes(iv);
    const cipherBytes = base64ToBytes(ciphertext);
    const plainBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(ivBytes) },
      aesKey,
      toArrayBuffer(cipherBytes),
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

export async function decryptWithAnyKey(
  ciphertext: string,
  iv: string,
  candidateKeys: CryptoKey[],
): Promise<string | null> {
  for (const key of candidateKeys) {
    const plain = await decryptDirectText(ciphertext, iv, key);
    if (plain !== null) return plain;
  }
  return null;
}

export async function getExportableKeyCount(uid: string): Promise<{
  total: number;
  exportable: number;
}> {
  await ensureIdentityKeyPair(uid);
  const ring = await readKeyring(uid);
  let exportable = 0;
  for (const entry of ring) {
    if (entry.privateKey.extractable) exportable += 1;
  }
  return { total: ring.length, exportable };
}

async function deriveBackupAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: 210_000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function exportEncryptedKeyBackup(
  uid: string,
  passphrase: string,
): Promise<EncryptedKeyBackupPayload> {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Use a backup passphrase with at least 6 characters.');
  }
  await ensureIdentityKeyPair(uid);
  const ring = await readKeyring(uid);
  const exportedKeys: { privateJwk: JsonWebKey; publicKeyJwkString: string; createdAt: number; label?: string }[] = [];

  for (const entry of ring) {
    if (!entry.privateKey.extractable) continue;
    try {
      const privateJwk = await window.crypto.subtle.exportKey('jwk', entry.privateKey);
      exportedKeys.push({
        privateJwk,
        publicKeyJwkString: entry.publicKeyJwkString,
        createdAt: entry.createdAt,
        label: entry.label,
      });
    } catch {
      // skip non-exportable keys
    }
  }

  if (exportedKeys.length === 0) {
    throw new Error(
      'This browser holds an older non-exportable key. Create a portable key first to enable backups.',
    );
  }

  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const backupKey = await deriveBackupAesKey(passphrase, salt);
  const plain = new TextEncoder().encode(JSON.stringify({ keys: exportedKeys }));
  const cipherBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    backupKey,
    plain,
  );

  return {
    version: 1,
    app: 'FortTran',
    uid,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    keyCount: exportedKeys.length,
    createdAt: new Date().toISOString(),
  };
}

export async function importEncryptedKeyBackup(
  uid: string,
  payload: EncryptedKeyBackupPayload,
  passphrase: string,
): Promise<{ importedCount: number; primaryPublicKey: string | null }> {
  if (!payload || payload.app !== 'FortTran' || payload.version !== 1) {
    throw new Error('This file is not a valid FortTran key backup.');
  }
  if (!passphrase) {
    throw new Error('Enter the passphrase you used when creating this backup.');
  }

  const salt = base64ToBytes(payload.salt);
  const iv = base64ToBytes(payload.iv);
  const cipher = base64ToBytes(payload.ciphertext);
  const backupKey = await deriveBackupAesKey(passphrase, salt);

  let decoded: { keys?: { privateJwk: JsonWebKey; publicKeyJwkString: string; createdAt?: number; label?: string }[] };
  try {
    const plainBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      backupKey,
      toArrayBuffer(cipher),
    );
    decoded = JSON.parse(new TextDecoder().decode(plainBuf)) as typeof decoded;
  } catch {
    throw new Error('Incorrect backup passphrase or damaged backup file.');
  }

  const entries = Array.isArray(decoded?.keys) ? decoded.keys : [];
  if (entries.length === 0) {
    throw new Error('This backup does not contain any keys.');
  }

  let importedCount = 0;
  let newestRecord: StoredKeyRecord | null = null;

  for (const item of entries) {
    if (!item?.privateJwk || !item?.publicKeyJwkString) continue;
    try {
      const privateKey = await window.crypto.subtle.importKey(
        'jwk',
        item.privateJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveKey'],
      );
      const createdAt = typeof item.createdAt === 'number' ? item.createdAt : Date.now();
      await saveKeyringEntry({
        id: makeKeyringId(uid, item.publicKeyJwkString),
        uid,
        privateKey,
        publicKeyJwkString: item.publicKeyJwkString,
        createdAt,
        label: item.label || 'Restored from backup',
      });
      importedCount += 1;
      if (!newestRecord || createdAt >= (newestRecord.createdAt ?? 0)) {
        newestRecord = {
          uid,
          privateKey,
          publicKeyJwkString: item.publicKeyJwkString,
          extractable: true,
          createdAt,
        };
      }
    } catch {
      // skip invalid entry
    }
  }

  if (importedCount === 0) {
    throw new Error('No compatible keys could be restored from this backup.');
  }

  if (newestRecord) {
    await writeKeyRecord(newestRecord);
    for (const k of Array.from(derivedAesCache.keys())) {
      if (k.startsWith(`${uid}::`)) derivedAesCache.delete(k);
    }
  }

  return {
    importedCount,
    primaryPublicKey: newestRecord?.publicKeyJwkString ?? null,
  };
}

export async function computeSafetyNumber(jwkA: string, jwkB: string): Promise<string> {
  if (!jwkA || !jwkB || typeof window === 'undefined' || !window.crypto?.subtle) {
    return '00000 00000 00000 00000';
  }
  const combined = [jwkA, jwkB].sort().join('|');
  const digest = await window.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(combined),
  );
  const bytes = new Uint8Array(digest);
  const digits = Array.from(bytes.slice(0, 20))
    .map((b) => String(b % 100).padStart(2, '0'))
    .join('')
    .slice(0, 30);
  return digits.match(/.{1,5}/g)?.join(' ') ?? digits;
}
