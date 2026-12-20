import { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Sparkles, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export function EmailAuthPanel() {
  const {
    signInWithEmail,
    signUpWithEmail,
    sendEmailMagicLink,
    completeEmailMagicLink,
    needsMagicLinkEmailConfirm,
    resetEmailPassword,
    clearAuthError,
    isSigningIn,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup' | 'magic' | 'reset'>(
    needsMagicLinkEmailConfirm ? 'magic' : 'signin',
  );
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const switchMode = (next: 'signin' | 'signup' | 'magic' | 'reset') => {
    setMode(next);
    setLocalError(null);
    setInfoMessage(null);
    clearAuthError();
  };

  const handleSubmit = async () => {
    setLocalError(null);
    setInfoMessage(null);
    if (!email.trim() || !email.includes('@')) {
      setLocalError('Enter a valid email address.');
      return;
    }

    if (mode === 'magic') {
      try {
        if (needsMagicLinkEmailConfirm) {
          await completeEmailMagicLink(email);
        } else {
          await sendEmailMagicLink(email);
          setInfoMessage('Sign-in link sent! Check your email inbox to continue.');
        }
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Unable to send sign-in link.');
      }
      return;
    }

    if (mode === 'reset') {
      try {
        await resetEmailPassword(email);
        setInfoMessage('Password reset email sent. Check your inbox.');
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Unable to send reset email.');
      }
      return;
    }

    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup') {
      await signUpWithEmail(email, password, displayName);
    } else {
      await signInWithEmail(email, password);
    }
  };

  return (
    <div className="space-y-3">
      {/* Clean Sign In / Create Account Toggle */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs">
        <button
          type="button"
          onClick={() => switchMode('signin')}
          className={`min-h-[36px] py-1.5 px-3 rounded-lg font-medium cursor-pointer transition-colors whitespace-nowrap ${
            mode === 'signin' || mode === 'reset'
              ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => switchMode('signup')}
          className={`min-h-[36px] py-1.5 px-3 rounded-lg font-medium cursor-pointer transition-colors whitespace-nowrap ${
            mode === 'signup'
              ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Create Account
        </button>
      </div>

      {needsMagicLinkEmailConfirm && mode === 'magic' && (
        <p className="text-xs text-[var(--accent-text)] bg-[var(--accent-soft)] px-3 py-2 rounded-xl">
          Confirm the email address that received this sign-in link to finish signing in.
        </p>
      )}

      {mode === 'signup' && (
        <div className="relative">
          <User className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your display name"
            className="w-full h-11 pl-9 pr-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
        </div>
      )}

      <div className="relative">
        <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (mode === 'magic' || mode === 'reset')) void handleSubmit();
          }}
          placeholder="you@example.com"
          className="w-full h-11 pl-9 pr-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
      </div>

      {(mode === 'signin' || mode === 'signup') && (
        <div className="relative">
          <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSubmit();
            }}
            placeholder="Password (min 6 characters)"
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
      )}

      {localError && <p className="text-xs text-red-600 dark:text-red-400">{localError}</p>}
      {infoMessage && <p className="text-xs text-[var(--accent-text)]">{infoMessage}</p>}

      <button
        type="button"
        onClick={() => void handleSubmit()}
        disabled={isSigningIn}
        className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
      >
        {isSigningIn
          ? 'Please wait...'
          : mode === 'magic'
            ? needsMagicLinkEmailConfirm
              ? 'Confirm Email & Sign In'
              : 'Email Me a Sign-In Link'
            : mode === 'reset'
              ? 'Send Reset Email'
              : 'Continue'}
      </button>

      <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
        <button
          type="button"
          onClick={() => switchMode(mode === 'magic' ? 'signin' : 'magic')}
          className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          {mode === 'magic' ? 'Use password instead' : 'Email me a sign-in link'}
        </button>

        <button
          type="button"
          onClick={() => switchMode(mode === 'reset' ? 'signin' : 'reset')}
          className="font-medium text-[var(--accent-text)] hover:underline cursor-pointer whitespace-nowrap"
        >
          {mode === 'reset' ? 'Back to Sign In' : 'Forgot password?'}
        </button>
      </div>
    </div>
  );
}
