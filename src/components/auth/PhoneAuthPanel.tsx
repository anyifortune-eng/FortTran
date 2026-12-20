import { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Phone, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { COUNTRY_CODES } from '../../data/themesAndWallpapers';
import { DEFAULT_COUNTRY_CODE, isValidE164Phone, normalizePhoneToE164 } from '../../utils/phoneUtils';

const RECAPTCHA_CONTAINER_ID = 'forttran-recaptcha-container';

export function PhoneAuthPanel() {
  const { sendPhoneOtp, confirmPhoneOtp, resetPhoneOtp, clearAuthError, isSigningIn } = useAuth();

  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [localPhone, setLocalPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [sentToE164, setSentToE164] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    return () => {
      resetPhoneOtp();
    };
  }, [resetPhoneOtp]);

  const handleSendOtp = async () => {
    setLocalError(null);
    clearAuthError();
    const e164 = normalizePhoneToE164(localPhone, countryCode);
    if (!isValidE164Phone(e164)) {
      setLocalError('Enter a valid phone number (e.g. 801 234 5678).');
      return;
    }

    try {
      await sendPhoneOtp(e164, RECAPTCHA_CONTAINER_ID);
      setSentToE164(e164);
      setStep('otp');
      setOtpCode('');
      setResendCooldown(45);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not send SMS verification code.');
    }
  };

  const handleVerifyOtp = async () => {
    setLocalError(null);
    clearAuthError();
    const cleaned = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length < 6) {
      setLocalError('Enter the 6-digit verification code sent by SMS.');
      return;
    }

    try {
      await confirmPhoneOtp(cleaned, displayName);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Incorrect verification code.');
    }
  };

  return (
    <div className="space-y-3">
      {/* Invisible reCAPTCHA mount node for Firebase Phone Auth */}
      <div id={RECAPTCHA_CONTAINER_ID} />

      {step === 'phone' ? (
        <>
          <div className="relative">
            <User className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name (for new accounts)"
              className="w-full h-11 pl-9 pr-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>

          <div className="flex gap-2">
            <select
              aria-label="Country dialing code"
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="h-11 px-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] shrink-0 max-w-[118px]"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={`${c.code}-${c.label}`} value={c.code}>
                  {c.flag} {c.code}
                </option>
              ))}
            </select>

            <div className="relative flex-1">
              <Phone className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="tel"
                inputMode="tel"
                value={localPhone}
                onChange={(e) => setLocalPhone(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSendOtp();
                }}
                placeholder="801 234 5678"
                className="w-full h-11 pl-9 pr-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>
          </div>

          {localError && <p className="text-xs text-red-600 dark:text-red-400">{localError}</p>}

          <button
            type="button"
            onClick={() => void handleSendOtp()}
            disabled={isSigningIn}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSigningIn ? 'Sending SMS...' : 'Send Verification Code'}
          </button>

          <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[var(--accent-text)]" />
            We will text a 6-digit one-time code to verify your number.
          </p>
        </>
      ) : (
        <>
          <div className="px-3 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/20 flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-primary)] truncate">
              Code sent to <strong className="font-semibold">{sentToE164}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                resetPhoneOtp();
                setStep('phone');
                setLocalError(null);
              }}
              className="inline-flex items-center gap-1 font-medium text-[var(--accent-text)] hover:underline cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3 h-3" />
              Change
            </button>
          </div>

          <div className="relative">
            <KeyRound className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleVerifyOtp();
              }}
              placeholder="Enter 6-digit SMS code"
              className="w-full h-11 pl-9 pr-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm tracking-[0.22em] font-semibold text-[var(--text-primary)] placeholder:tracking-normal placeholder:font-normal placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>

          {localError && <p className="text-xs text-red-600 dark:text-red-400">{localError}</p>}

          <button
            type="button"
            onClick={() => void handleVerifyOtp()}
            disabled={isSigningIn}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSigningIn ? 'Verifying...' : 'Verify & Sign In'}
          </button>

          <div className="flex items-center justify-between text-xs pt-0.5">
            <button
              type="button"
              disabled={resendCooldown > 0 || isSigningIn}
              onClick={() => void handleSendOtp()}
              className="font-medium text-[var(--accent-text)] hover:underline disabled:opacity-50 cursor-pointer"
            >
              {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend SMS code'}
            </button>
            <span className="text-[11px] text-[var(--text-muted)]">SMS rates may apply</span>
          </div>
        </>
      )}
    </div>
  );
}
