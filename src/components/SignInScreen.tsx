import { useMemo, useState } from 'react';
import { ExternalLink, Lock, Mail, Smartphone, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { capturePendingInviteFromUrl } from '../lib/inviteUrl';
import { EmailAuthPanel } from './auth/EmailAuthPanel';
import { PhoneAuthPanel } from './auth/PhoneAuthPanel';
import { FortTranLogo } from './common/FortTranLogo';
import { PWAInstallButton } from './PWAInstallControl';

function GoogleLogoSvg() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

export function SignInScreen() {
  const {
    signInWithGoogle,
    signInWithGoogleRedirect,
    signInAsGuest,
    authError,
    authSuggestedFallback,
    clearAuthError,
    popupBlocked,
    isSigningIn,
    systemConfig,
  } = useAuth();

  const [authTab, setAuthTab] = useState<'email' | 'phone'>('email');
  const invitedTarget = capturePendingInviteFromUrl();
  const { inIframe, fullTabUrl } = useMemo(() => {
    if (typeof window === 'undefined') return { inIframe: false, fullTabUrl: '/' };
    let embedded = false;
    try {
      embedded = window.self !== window.top;
    } catch {
      embedded = true;
    }
    return { inIframe: embedded, fullTabUrl: window.location.href };
  }, []);

  return (
    <div className="min-h-dvh w-full ambient-canvas text-[var(--text-primary)] flex items-center justify-center p-4 sm:p-6 lg:p-8">
      <main className="w-full max-w-md rounded-3xl bg-[var(--surface-panel)] backdrop-blur-2xl border border-[var(--border-hairline)] shadow-[0_24px_60px_-18px_rgba(15,23,42,0.16)] overflow-hidden p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-end">
          <PWAInstallButton compact />
        </div>

        {invitedTarget && (
          <div className="px-4 py-3 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/20 flex items-center gap-2.5 text-xs text-[var(--text-primary)]">
            <span>
              Direct invite to chat with{' '}
              <strong className="font-semibold">
                {invitedTarget.startsWith('@') ? invitedTarget : `@${invitedTarget}`}
              </strong>{' '}
              — sign in below to jump right in.
            </span>
          </div>
        )}

        <div className="flex flex-col items-center text-center">
          <div className="mb-3.5 shadow-xs">
            <FortTranLogo size={52} />
          </div>
          <h1
            className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] mb-1"
            style={{ textWrap: 'balance' }}
          >
            Welcome to {systemConfig.platformName || 'FortTran'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            {systemConfig.companyTagline || 'Sign in instantly with Google, Phone OTP, or Email'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void signInWithGoogle()}
          disabled={isSigningIn}
          className="w-full min-h-[46px] inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-xl bg-[var(--surface-elevated)] hover:bg-black/[0.02] dark:hover:bg-white/[0.06] disabled:opacity-60 text-[var(--text-primary)] text-sm font-semibold border border-[var(--border-hairline)] shadow-xs transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <GoogleLogoSvg />
          <span>{isSigningIn ? 'Signing in...' : 'Continue with Google'}</span>
        </button>

        {inIframe && !popupBlocked && (
          <div className="flex justify-center">
            <a
              href={fullTabUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--accent-text)] transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Open in full browser tab if popups are blocked</span>
            </a>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200 space-y-2.5"
          >
            <p className="leading-relaxed font-medium">{authError}</p>
            {popupBlocked ? (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={fullTabUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in Full Tab
                </a>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  disabled={isSigningIn}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--surface-elevated)] hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text-primary)] border border-[var(--border-hairline)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <GoogleLogoSvg />
                  Try Popup Again
                </button>
                {!inIframe && (
                  <button
                    type="button"
                    onClick={() => void signInWithGoogleRedirect()}
                    disabled={isSigningIn}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--surface-elevated)] hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text-primary)] border border-[var(--border-hairline)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Use Redirect Sign-In
                  </button>
                )}
              </div>
            ) : (
              authSuggestedFallback === 'google' && (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  disabled={isSigningIn}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <GoogleLogoSvg />
                  Continue with Google now
                </button>
              )
            )}
          </div>
        )}

        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-[var(--border-hairline)]" />
          <span className="text-xs font-medium text-[var(--text-muted)]">or continue with</span>
          <div className="h-px flex-1 bg-[var(--border-hairline)]" />
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs">
          <button
            type="button"
            onClick={() => {
              setAuthTab('email');
              clearAuthError();
            }}
            className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg font-medium cursor-pointer transition-colors whitespace-nowrap ${
              authTab === 'email'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            Email
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthTab('phone');
              clearAuthError();
            }}
            className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg font-medium cursor-pointer transition-colors whitespace-nowrap ${
              authTab === 'phone'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            Phone OTP
          </button>
        </div>

        {authTab === 'email' ? <EmailAuthPanel /> : <PhoneAuthPanel />}

        <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          {systemConfig.allowGuestAccess ? (
            <button
              type="button"
              onClick={() => void signInAsGuest()}
              disabled={isSigningIn}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
            >
              <UserRound className="w-3.5 h-3.5" />
              Continue as Guest
            </button>
          ) : (
            <span className="text-[11px] text-[var(--text-muted)] truncate">
              {systemConfig.supportEmail ? `Support: ${systemConfig.supportEmail}` : 'Workspace sign-in required'}
            </span>
          )}
          <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1 whitespace-nowrap">
            <Lock className="w-3 h-3" />
            Private cloud-synced messaging
          </span>
        </div>
      </main>
    </div>
  );
}
