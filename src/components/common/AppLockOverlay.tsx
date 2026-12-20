import { useEffect, useState, type FormEvent } from 'react';
import { Delete, Lock, LogOut, ShieldCheck, Unlock } from 'lucide-react';
import { Avatar } from '../Avatar';
import { FortTranLogo } from './FortTranLogo';

interface AppLockOverlayProps {
  displayName: string;
  handle: string;
  photoURL: string;
  hasPin: boolean;
  onVerifyPin: (pin: string) => boolean;
  onUnlock: () => void;
  onSignOut: () => void;
}

export function AppLockOverlay({
  displayName,
  handle,
  photoURL,
  hasPin,
  onVerifyPin,
  onUnlock,
  onSignOut,
}: AppLockOverlayProps) {
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!hasPin && e.key === 'Enter') {
        e.preventDefault();
        onUnlock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasPin, onUnlock]);

  const submitPin = (candidate: string) => {
    if (!candidate.trim()) {
      setError('Enter your pass-code to unlock FortTran.');
      return;
    }
    if (onVerifyPin(candidate.trim())) {
      setError(null);
      setPinInput('');
      onUnlock();
    } else {
      setError('Incorrect PIN. Try again.');
      setPinInput('');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!hasPin) {
      onUnlock();
      return;
    }
    submitPin(pinInput);
  };

  const pressDigit = (digit: string) => {
    setError(null);
    setPinInput((prev) => {
      if (prev.length >= 6) return prev;
      const next = prev + digit;
      if (next.length >= 4 && onVerifyPin(next)) {
        window.setTimeout(() => {
          setPinInput('');
          onUnlock();
        }, 60);
      }
      return next;
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="FortTran Privacy Lock Screen"
      className="fixed inset-0 z-[120] bg-[var(--bg-primary)]/95 backdrop-blur-2xl flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl p-6 sm:p-7 text-center space-y-5">
        <div className="flex flex-col items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-text)]">
            <FortTranLogo size={22} />
            <span>FortTran Privacy Lock</span>
          </div>

          <div className="relative mt-1">
            <Avatar name={displayName} photoURL={photoURL} size="xl" />
            <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[var(--accent)] text-white flex items-center justify-center ring-2 ring-[var(--surface-elevated)]">
              <Lock className="w-3.5 h-3.5" />
            </span>
          </div>

          <div>
            <h2 className="font-display font-bold text-lg text-[var(--text-primary)]">
              {displayName}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">@{handle}</p>
          </div>
        </div>

        {hasPin ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="app-lock-pin" className="block text-xs text-[var(--text-secondary)]">
                Enter your 4–6 digit screen lock PIN
              </label>
              <input
                id="app-lock-pin"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoFocus
                maxLength={6}
                value={pinInput}
                onChange={(e) => {
                  const clean = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setError(null);
                  setPinInput(clean);
                }}
                placeholder="••••"
                className="w-full h-11 px-4 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-center font-mono-tabular text-lg tracking-[0.45em] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
              {error && <p className="text-xs text-red-500 font-medium">{error}</p>}
            </div>

            <div className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => pressDigit(digit)}
                  className="h-11 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 font-mono-tabular text-base font-semibold text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPinInput('');
                  setError(null);
                }}
                className="h-11 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => pressDigit('0')}
                className="h-11 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 font-mono-tabular text-base font-semibold text-[var(--text-primary)] cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => setPinInput((p) => p.slice(0, -1))}
                aria-label="Backspace PIN"
                className="h-11 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
              >
                <Delete className="w-4 h-4" />
              </button>
            </div>

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Unlock className="w-4 h-4" />
              Unlock Workspace
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Your conversations are hidden while the privacy shield is active.
            </p>
            <button
              type="button"
              onClick={onUnlock}
              className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              Unlock FortTran
            </button>
          </div>
        )}

        <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span>Shortcut: Alt + L</span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400 font-medium hover:underline cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
