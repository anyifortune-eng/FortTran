import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  RotateCcw,
  Search,
  ShieldBan,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ADMIN_EMAILS,
  SECONDARY_ADMIN_EMAILS,
  isPrimaryAdmin as checkIsPrimaryAdmin,
  isSecondaryAdminEmail,
} from '../../config/adminWhitelist';
import { useAuth } from '../../context/AuthContext';
import { formatLastSeen, isUserTrulyOnline } from '../../lib/formatTime';
import {
  adminDeleteUserAccountData,
  adminResetUserWarnings,
  adminRestoreSecondaryAdmin,
  adminRevokeSecondaryAdmin,
  adminSetUserStatus,
  adminSetUserVerified,
  fetchRevokedAdminEmails,
  type AdminUserRecord,
} from '../../services/adminAndReportService';
import type { AccountStatus } from '../../types/chat';
import { Avatar } from '../Avatar';

interface UserManagementTableProps {
  users: AdminUserRecord[];
  onUpdated: () => Promise<void>;
}

export function UserManagementTable({ users, onUpdated }: UserManagementTableProps) {
  const { user, profile, isPrimaryAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [revokedAdminEmails, setRevokedAdminEmails] = useState<Set<string>>(new Set());
  const [managingAdminEmail, setManagingAdminEmail] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    | { kind: 'status'; record: AdminUserRecord; nextStatus: AccountStatus }
    | { kind: 'delete'; record: AdminUserRecord }
    | { kind: 'revoke_admin'; email: string }
    | { kind: 'restore_admin'; email: string }
    | null
  >(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [togglingVerifyUid, setTogglingVerifyUid] = useState<string | null>(null);
  const [clearingWarnUid, setClearingWarnUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadRevokedAdmins = useCallback(async () => {
    if (!isPrimaryAdmin) {
      setRevokedAdminEmails(new Set());
      return;
    }
    const revoked = await fetchRevokedAdminEmails();
    setRevokedAdminEmails(revoked);
  }, [isPrimaryAdmin]);

  useEffect(() => {
    void loadRevokedAdmins();
  }, [loadRevokedAdmins]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const pub = u.publicProfile;
      const priv = u.privateUser;
      return (
        pub.displayName.toLowerCase().includes(q) ||
        pub.handle.toLowerCase().includes(q) ||
        pub.uid.toLowerCase().includes(q) ||
        (priv?.email ?? '').toLowerCase().includes(q) ||
        (priv?.phoneNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [users, search]);

  const handleToggleVerified = async (rec: AdminUserRecord) => {
    if (!user || !profile || togglingVerifyUid) return;
    setTogglingVerifyUid(rec.publicProfile.uid);
    setFeedback(null);
    try {
      await adminSetUserVerified({
        adminUid: user.uid,
        adminEmail: user.email || profile.handle,
        targetUid: rec.publicProfile.uid,
        isVerified: !rec.publicProfile.isVerified,
      });
      await onUpdated();
      setFeedback({
        ok: true,
        text: `${rec.publicProfile.displayName} ${rec.publicProfile.isVerified ? 'unverified' : 'verified'}.`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to update verification badge.',
      });
    } finally {
      setTogglingVerifyUid(null);
    }
  };

  const handleClearWarnings = async (rec: AdminUserRecord) => {
    if (!user || !profile || clearingWarnUid) return;
    setClearingWarnUid(rec.publicProfile.uid);
    setFeedback(null);
    try {
      await adminResetUserWarnings({
        adminUid: user.uid,
        adminEmail: user.email || profile.handle,
        targetUid: rec.publicProfile.uid,
      });
      await onUpdated();
      setFeedback({
        ok: true,
        text: `Cleared warnings for ${rec.publicProfile.displayName}.`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to reset user warnings.',
      });
    } finally {
      setClearingWarnUid(null);
    }
  };

  const confirmModalAction = async () => {
    if (!pendingAction || !user || !profile || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      if (pendingAction.kind === 'revoke_admin') {
        setManagingAdminEmail(pendingAction.email);
        await adminRevokeSecondaryAdmin({
          primaryAdminUid: user.uid,
          primaryAdminEmail: user.email || profile.handle,
          targetEmail: pendingAction.email,
        });
        await loadRevokedAdmins();
        setFeedback({
          ok: true,
          text: `Removed admin access for ${pendingAction.email}. They will immediately lose access to the Admin Portal.`,
        });
      } else if (pendingAction.kind === 'restore_admin') {
        setManagingAdminEmail(pendingAction.email);
        await adminRestoreSecondaryAdmin({
          primaryAdminUid: user.uid,
          primaryAdminEmail: user.email || profile.handle,
          targetEmail: pendingAction.email,
        });
        await loadRevokedAdmins();
        setFeedback({
          ok: true,
          text: `Restored admin access for ${pendingAction.email}.`,
        });
      } else if (pendingAction.kind === 'status') {
        await adminSetUserStatus({
          adminUid: user.uid,
          adminEmail: user.email || profile.handle,
          adminPhone: user.phoneNumber,
          targetUid: pendingAction.record.publicProfile.uid,
          targetEmail: pendingAction.record.privateUser?.email,
          targetPhone: pendingAction.record.privateUser?.phoneNumber,
          status: pendingAction.nextStatus,
          reason: reason.trim() || `Manual ${pendingAction.nextStatus} action`,
        });
        setFeedback({
          ok: true,
          text: `${pendingAction.record.publicProfile.displayName} is now ${pendingAction.nextStatus}.`,
        });
      } else {
        await adminDeleteUserAccountData({
          adminUid: user.uid,
          adminEmail: user.email || profile.handle,
          adminPhone: user.phoneNumber,
          targetUid: pendingAction.record.publicProfile.uid,
          targetDisplayName: pendingAction.record.publicProfile.displayName,
          targetEmail: pendingAction.record.privateUser?.email,
          targetPhone: pendingAction.record.privateUser?.phoneNumber,
        });
        setFeedback({
          ok: true,
          text: `Removed profile data for ${pendingAction.record.publicProfile.displayName}.`,
        });
      }
      setPendingAction(null);
      setReason('');
      await onUpdated();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to complete account action.',
      });
    } finally {
      setSubmitting(false);
      setManagingAdminEmail(null);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2 border ${
            feedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <section className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] p-4 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
                Administrator Access
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                {isPrimaryAdmin
                  ? 'Second admins have full admin access. Only you as Primary Admin can remove or restore them.'
                  : 'You have full Second Admin access. Only a Primary Admin can manage administrator privileges.'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {ADMIN_EMAILS.map((email) => (
            <div
              key={email}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{email}</p>
                <p className="text-[10px] text-[var(--text-muted)]">Protected owner access</p>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-text)] text-[10px] font-semibold shrink-0">
                Primary Admin
              </span>
            </div>
          ))}

          {SECONDARY_ADMIN_EMAILS.map((email) => {
            const isRevoked = revokedAdminEmails.has(email.toLowerCase());
            const busy = managingAdminEmail === email;
            return (
              <div
                key={email}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{email}</p>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    {isRevoked
                      ? 'Admin access removed'
                      : 'Full admin access (verified email required)'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                      isRevoked
                        ? 'bg-red-500/15 text-red-700 dark:text-red-400'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {isRevoked ? 'Removed' : 'Active'}
                  </span>
                  {isPrimaryAdmin &&
                    (isRevoked ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingAction({ kind: 'restore_admin', email })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <UserCheck className="w-3 h-3" />
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingAction({ kind: 'revoke_admin', email })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <ShieldOff className="w-3 h-3" />
                        Remove
                      </button>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="relative flex items-center max-w-md">
        <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, @handle, email, phone, or UID..."
          className="w-full h-10 pl-10 pr-3 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
      </div>

      <div className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)] bg-[var(--surface-subtle)]">
              <th className="py-3 px-4 font-semibold">User</th>
              <th className="py-3 px-4 font-semibold">Contact</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold">Warnings</th>
              <th className="py-3 px-4 font-semibold">Last Seen</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {filtered.map((rec) => {
              const pub = rec.publicProfile;
              const priv = rec.privateUser;
              const status: AccountStatus =
                pub.accountStatus === 'suspended' || priv?.accountStatus === 'suspended'
                  ? 'suspended'
                  : 'active';
              const isSelf = pub.uid === user?.uid;
              const rowEmail = (priv?.email || '').trim().toLowerCase();
              const rowIsPrimaryAdmin = checkIsPrimaryAdmin(rowEmail, priv?.phoneNumber);
              const rowIsSecondaryAdmin = isSecondaryAdminEmail(rowEmail);
              const rowSecondaryRevoked =
                rowIsSecondaryAdmin && revokedAdminEmails.has(rowEmail);
              const rowProtectedFromCaller = rowIsPrimaryAdmin && !isPrimaryAdmin;
              const isVerifying = togglingVerifyUid === pub.uid;
              const warnings = pub.warningCount ?? 0;

              return (
                <tr key={pub.uid} className="hover:bg-[var(--surface-subtle)]/60">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5 min-w-[180px]">
                      <Avatar name={pub.displayName} photoURL={pub.photoURL} size="sm" />
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5 flex-wrap">
                          <span className="truncate">{pub.displayName}</span>
                          {pub.isVerified && (
                            <BadgeCheck
                              className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0"
                              aria-label="Verified"
                            />
                          )}
                          {rowIsPrimaryAdmin && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] text-[9px] font-semibold shrink-0">
                              Primary Admin
                            </span>
                          )}
                          {!rowIsPrimaryAdmin && rowIsSecondaryAdmin && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-semibold shrink-0 ${
                                rowSecondaryRevoked
                                  ? 'bg-red-500/15 text-red-700 dark:text-red-400'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {rowSecondaryRevoked ? 'Admin Removed' : 'Second Admin'}
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          @{pub.handle}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-[var(--text-secondary)]">
                    <div>{priv?.email || 'No email'}</div>
                    {priv?.phoneNumber && (
                      <div className="text-[11px] text-[var(--text-muted)]">{priv.phoneNumber}</div>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                        status === 'active'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'bg-red-500/15 text-red-700 dark:text-red-400'
                      }`}
                    >
                      {status}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-[var(--text-primary)]">
                    <div className="inline-flex items-center gap-1.5">
                      <span>{warnings}</span>
                      {warnings > 0 && (
                        <button
                          type="button"
                          disabled={clearingWarnUid === pub.uid}
                          onClick={() => void handleClearWarnings(rec)}
                          title="Reset warnings to 0"
                          className="px-1.5 py-0.5 rounded-md bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 text-[10px] font-sans font-medium text-[var(--accent-text)] inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          Clear
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-[var(--text-muted)]">
                    {isUserTrulyOnline(pub) ? 'online' : formatLastSeen(pub.lastSeen)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={isVerifying}
                        onClick={() => void handleToggleVerified(rec)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-50 ${
                          pub.isVerified
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] hover:opacity-80'
                            : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <BadgeCheck className="w-3.5 h-3.5" />
                        {pub.isVerified ? 'Verified' : 'Verify'}
                      </button>

                      {isSelf ? (
                        <span className="text-[11px] text-[var(--text-muted)] px-2">Current Admin</span>
                      ) : rowProtectedFromCaller ? (
                        <span className="text-[11px] text-[var(--text-muted)] px-2">Protected</span>
                      ) : (
                        <>
                          {status === 'active' ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingAction({ kind: 'status', record: rec, nextStatus: 'suspended' })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 font-medium cursor-pointer"
                            >
                              <ShieldBan className="w-3.5 h-3.5" />
                              Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingAction({ kind: 'status', record: rec, nextStatus: 'active' })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-medium cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Restore
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setPendingAction({ kind: 'delete', record: rec })}
                            title="Remove user profile"
                            aria-label={`Remove ${pub.displayName}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pendingAction && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-display font-semibold text-base text-[var(--text-primary)]">
                {pendingAction.kind === 'revoke_admin'
                  ? 'Remove Second Admin Access'
                  : pendingAction.kind === 'restore_admin'
                    ? 'Restore Second Admin Access'
                    : pendingAction.kind === 'delete'
                      ? 'Remove User Profile Data'
                      : pendingAction.nextStatus === 'suspended'
                        ? 'Suspend User Account'
                        : 'Restore User Account'}
              </h4>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                aria-label="Cancel action"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {pendingAction.kind === 'revoke_admin' || pendingAction.kind === 'restore_admin' ? (
              <>
                <p className="text-xs text-[var(--text-secondary)]">
                  Target: <strong>{pendingAction.email}</strong>
                </p>
                <p
                  className={`text-xs leading-relaxed ${
                    pendingAction.kind === 'revoke_admin'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {pendingAction.kind === 'revoke_admin'
                    ? 'This immediately revokes their Admin Portal access, moderation powers, and Admin AI Assistant access while keeping their regular FortTran account intact. You can restore them anytime.'
                    : 'This immediately restores full second administrator access for this verified email account. Only you as Primary Admin can remove them again.'}
                </p>
              </>
            ) : (
              <>
                <p className="text-xs text-[var(--text-secondary)]">
                  Target: <strong>{pendingAction.record.publicProfile.displayName}</strong> (@
                  {pendingAction.record.publicProfile.handle})
                </p>
                {pendingAction.kind === 'delete' ? (
                  <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed">
                    This deletes their public directory profile and private user record immediately and logs the removal in the immutable admin audit trail.
                  </p>
                ) : (
                  <textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Enter audit reason for this status change..."
                    className="w-full p-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
                  />
                )}
              </>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void confirmModalAction()}
                className={`px-4 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  pendingAction.kind === 'delete' ||
                  pendingAction.kind === 'revoke_admin' ||
                  (pendingAction.kind === 'status' && pendingAction.nextStatus === 'suspended')
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {submitting ? 'Applying...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
