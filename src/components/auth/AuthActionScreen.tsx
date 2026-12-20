import { useEffect, useState } from 'react';
import {
  applyActionCode,
  checkActionCode,
  confirmPasswordReset,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
} from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
  ShieldAlert,
} from 'lucide-react';
import { auth } from '../../firebase';
import { FortTranLogo } from '../common/FortTranLogo';

interface AuthActionScreenProps {
  onDone: () => void;
}

type ActionKind = 'resetPassword' | 'verifyEmail' | 'recoverEmail' | 'unsupported';

export function AuthActionScreen({ onDone }: AuthActionScreenProps) {
  const params =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : new URLSearchParams();
  const modeParam = params.get('mode') || '';
  const oobCode = params.get('oobCode') || '';

  const actionKind: ActionKind =
    modeParam === 'resetPassword' ||
    modeParam === 'verifyEmail' ||
    modeParam === 'recoverEmail'
      ? modeParam
      : 'unsupported';

  const [checking, setChecking] = useState(true);
  const [targetEmail, setTargetEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completedMessage, setCompletedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recoveryResetSent, setRecoveryResetSent] = useState(false);

  useEffect(() => {
    let active = true;

    async function validateCode() {
      if (!oobCode || actionKind === 'unsupported') {
        if (active) {
          setError(
            'This email action link is missing a verification code or has already been used.',
          );
          setChecking(false);
        }
        return;
      }

      try {
        if (actionKind === 'resetPassword') {
          const email = await verifyPasswordResetCode(auth, oobCode);
          if (active) setTargetEmail(email);
        } else if (actionKind === 'verifyEmail') {
          await applyActionCode(auth, oobCode);
          if (active) {
            setCompletedMessage(
              'Your email address has been verified. You can now use all FortTran features.',
            );
          }
        } else if (actionKind === 'recoverEmail') {
          const info = await checkActionCode(auth, oobCode);
          const restoredEmail = info.data.email || '';
          await applyActionCode(auth, oobCode);
          if (active) {
            setTargetEmail(restoredEmail);
            setCompletedMessage(
              restoredEmail
                ? `Your account email (${restoredEmail}) has been restored.`
                : 'Your previous account email has been restored.',
            );
          }
        }
      } catch {
        if (active) {
          setError(
            'This link has expired or already been used. Please request a fresh link from FortTran.',
          );
        }
      } finally {
        if (active) setChecking(false);
      }
    }

    void validateCode();
    return () => {
      active = false;
    };
  }, [actionKind, oobCode]);

  const handlePasswordSubmit = async () => {
    setError(null);
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setCompletedMessage(
        'Your password has been updated. Sign in with your new password to continue.',
      );
    } catch {
      setError('Could not update password because this link expired. Request a new reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendRecoveryReset = async () => {
    if (!targetEmail) return;
    setError(null);
    try {
      await sendPasswordResetEmail(auth, targetEmail, {
        url: `${window.location.origin}/auth/action`,
      });
      setRecoveryResetSent(true);
    } catch {
      setError('Could not send a password reset email right now.');
    }
  };

  return (
    <div className="min-h-dvh w-full ambient-canvas text-[var(--text-primary)] flex items-center justify-center p-4 sm:p-8">
      <main className="w-full max-w-md rounded-3xl bg-[var(--surface-panel)] backdrop-blur-2xl border border-[var(--border-hairline)] shadow-[0_24px_60px_-18px_rgba(15,23,42,0.16)] p-7 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <FortTranLogo size={36} />
          <div>
            <p className="font-display font-bold text-lg text-[var(--text-primary)] leading-tight">
              FortTran
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {actionKind === 'resetPassword'
                ? 'Password Reset'
                : actionKind === 'verifyEmail'
                  ? 'Email Verification'
                  : actionKind === 'recoverEmail'
                    ? 'Email Recovery'
                    : 'Account Security'}
            </p>
          </div>
        </div>

        {checking ? (
          <div className="py-10 flex flex-col items-center gap-3 text-xs text-[var(--text-muted)]">
            <div className="w-7 h-7 rounded-full border-2 border-[var(--accent)]/25 border-t-[var(--accent)] animate-spin" />
            <span>Verifying your secure link...</span>
          </div>
        ) : completedMessage ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-3">
              {actionKind === 'verifyEmail' ? (
                <MailCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              )}
              <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                {completedMessage}
              </p>
            </div>

            {actionKind === 'recoverEmail' && targetEmail && !recoveryResetSent && (
              <button
                type="button"
                onClick={() => void handleSendRecoveryReset()}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
              >
                Also send a password reset email to {targetEmail}
              </button>
            )}

            {recoveryResetSent && (
              <p className="text-xs text-[var(--accent-text)]">
                Password reset email sent to {targetEmail}.
              </p>
            )}

            <button
              type="button"
              onClick={onDone}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              Continue to FortTran
            </button>
          </div>
        ) : error && (!oobCode || actionKind !== 'resetPassword' || !targetEmail) ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/25 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <p className="text-sm text-[var(--text-primary)] leading-relaxed">{error}</p>
            </div>
            <button
              type="button"
              onClick={onDone}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Sign In
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <h1 className="font-display font-bold text-xl text-[var(--text-primary)]">
                Set a new password
              </h1>
              {targetEmail && (
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Account: <strong className="font-semibold">{targetEmail}</strong>
                </p>
              )}
            </div>

            <div className="space-y-3">
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 6 characters)"
                  className="w-full h-11 pl-9 pr-11 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div className="relative">
                <KeyRound className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handlePasswordSubmit();
                  }}
                  placeholder="Confirm new password"
                  className="w-full h-11 pl-9 pr-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
            </div>

            {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

            <button
              type="button"
              onClick={() => void handlePasswordSubmit()}
              disabled={submitting}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              {submitting ? 'Updating password...' : 'Save New Password'}
            </button>

            <button
              type="button"
              onClick={onDone}
              className="w-full text-center text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Cancel and return to Sign In
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
