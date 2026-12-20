# Security Specification: ForTran Messaging App

## 1. Data Invariants
1. **Master Source of Truth**: Access to `/chats/{chatId}`, `/chats/{chatId}/messages/{messageId}`, and `/chats/{chatId}/members/{memberUid}` is strictly derived from the existence of `/chats/{chatId}/members/{request.auth.uid}`.
2. **PII Isolation**: User email addresses, raw E.164 phone numbers, and private settings reside exclusively in `/privateUsers/{uid}`, readable only by `uid == request.auth.uid` or verified `isAdmin()` (for compliance export & account management). Public profiles (`/publicProfiles/{uid}`), `/handles/{handleId}`, and `/phoneIndex/{phoneHash}` never expose raw phone numbers or emails and forbid standard user listing (`allow list: if isAdmin()` on profiles, `allow list: if false` on index lookups).
3. **Authorship & E2EE Integrity**: Every message's `senderId` must equal `request.auth.uid` on creation and is immutable forever. Client-side ECDH P-256 public keys (`publicKey`) live on `/publicProfiles/{uid}` while non-extractable private keys never leave the user's IndexedDB. Encrypted messages carry `isEncrypted: true`, `ciphertext`, and `iv`.
4. **Per-User Map Isolation**: Message `reactions`, `starredBy`, and `pollVotes` maps enforce `diff().affectedKeys().hasOnly([request.auth.uid])`, guaranteeing a member can only mutate their own reaction, star flag, or poll vote.
5. **Temporal Integrity**: All `createdAt`, `updatedAt`, `joinedAt`, `lastSeen`, and `typingUpdatedAt` fields must equal `request.time`.
6. **Account Suspension Enforcement**: Users marked `accountStatus == 'suspended'` cannot create or update messages, profiles, handles, contacts, or calls.
7. **Admin Governance & Immutable Audit Trail**: Only whitelisted super-admins (`anyifortune6@gmail.com`, `anyifortune33@gmail.com`, `+2348122064660`, `+2348053991185`) or UIDs registered in `/admins/{uid}` may read/resolve `/reports/{reportId}`, toggle user `accountStatus` or `isVerified` badges, remove user profile records, update `/system_config/global` feature kill-switches/maintenance mode or `/system_config/ai_knowledge` instructions, publish `/announcements`, or append to `/admin_audit_logs/{logId}` (`allow update, delete: if false`).
8. **Granular Forttran AI Permissions & Immutable AI Audit Trail**: Every `/aiPermissions/{permId}` document is strictly scoped to `userId == request.auth.uid` and `approvedBy == request.auth.uid`, supports only `read | draft | send`, enforces one-way state transition `allowed -> used` (never re-enabling expired/used/denied permissions), forbids deletion, and pairs with append-only `/aiAuditLogs/{logId}` (`allow update, delete: if false`).

## 2. Adversarial Scenarios Covered
1. **Identity Spoofing on Message** -> `PERMISSION_DENIED` (`incoming().senderId == request.auth.uid`).
2. **Self-Unban / Role / Verification Escalation** -> `PERMISSION_DENIED` (users cannot touch `accountStatus`, `warningCount`, or `isVerified` on `publicProfiles` or `privateUsers`).
3. **Unverified Email Write** -> `PERMISSION_DENIED` (`isVerifiedUser()`).
4. **Cross-User PII Read** -> `PERMISSION_DENIED` (`uid == request.auth.uid || isAdmin()`).
5. **User Directory Scraping** -> `PERMISSION_DENIED` (`allow list: if isAdmin()` / `allow list: if false`).
6. **Non-Member Message Injection** -> `PERMISSION_DENIED` (`isChatMember(chatId)`).
7. **Unauthorized Report Snooping** -> `PERMISSION_DENIED` (`/reports/{reportId}` read restricted to `isAdmin()`).
8. **Unauthorized Global Config Mutation** -> `PERMISSION_DENIED` (`/system_config/global` and `/system_config/ai_knowledge` writes strictly restricted to `isAdmin()`, listing disabled).
9. **Audit Log Tampering** -> `PERMISSION_DENIED` (`/admin_audit_logs` and `/aiAuditLogs` forbid update and delete).
10. **Resource Poisoning** -> `PERMISSION_DENIED` (`ciphertext <= 12000`, `text <= 4000`, `photoURL <= 65000`).
11. **Timestamp Spoofing** -> `PERMISSION_DENIED` (`createdAt == request.time`).
12. **AI Permission Spoofing / Cross-User Grant** -> `PERMISSION_DENIED` (`incoming().userId == request.auth.uid && incoming().approvedBy == request.auth.uid`).
13. **Used / Denied AI Permission Replay** -> `PERMISSION_DENIED` (`existing().status == 'allowed' && incoming().status == 'used'` one-way transition only).
14. **AI Audit Log Mutation or Forgery** -> `PERMISSION_DENIED` (`/aiAuditLogs/{logId}` requires `userId == request.auth.uid` on create and forbids update/delete).
15. **Level-4 Never-Allow Action Execution** -> Rejected before model/action execution (`403` in `/api/forttran-action`) and logged as `blocked`.
16. **Unauthorized Status Feed Scraping / Spoofing** -> `PERMISSION_DENIED` (`/statuses/{statusId}` requires `authorUid == request.auth.uid` on create/delete, enforces `authorUid in viewerUids`, and limits reads strictly to `authorUid` or `request.auth.uid in viewerUids`).
