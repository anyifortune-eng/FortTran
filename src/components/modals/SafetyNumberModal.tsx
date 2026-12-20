import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Lock, RefreshCw, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { computeSafetyNumber } from '../../services/cryptoService';

interface SafetyNumberModalProps {
  peerName: string;
  myPublicKey: string;
  peerPublicKey: string;
  onManageBackups?: () => void;
  onClose: () => void;
}

export function SafetyNumberModal({
  peerName,
  myPublicKey,
  peerPublicKey,
  onManageBackups,
  onClose,
}: SafetyNumberModalProps) {
  const { identityKeyStatus, syncThisDeviceKey } = useAuth();
  const [safetyNumber, setSafetyNumber] = useState<string>('Generating...');
  const [copied, setCopied] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const hasBothKeys = Boolean(myPublicKey && peerPublicKey);

  useEffect(() => {
    let active = true;
    if (!hasBothKeys) {
      setSafetyNumber('Waiting for peer device key...');
      return;
    }
    void computeSafetyNumber(myPublicKey, peerPublicKey).then((val) => {
      if (active) setSafetyNumber(val);
    });
    return () => {
      active = false;
    };
  }, [hasBothKeys, myPublicKey, peerPublicKey]);

  const handleCopy = async () => {
    if (!hasBothKeys) return;
    try {
      await navigator.clipboard.writeText(safetyNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncThisDeviceKey();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden">
        <header className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--accent-text)]" />
            <h3 className="font-display font-semibold text-base text-[var(--text-primary)]">
              Verify Security Code
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security code modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/20">
            <ShieldCheck className="w-5 h-5 text-[var(--accent-text)] shrink-0 mt-0.5" />
            <p className="text-xs text-[var(--text-primary)] leading-relaxed">
              Your chat with <strong>{peerName}</strong> is restricted to chat members and stays synced seamlessly across your signed-in browsers and devices.
            </p>
          </div>

          {identityKeyStatus === 'mismatch' && (
            <div className="p-3 rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-start justify-between gap-2.5 text-xs">
              <div className="flex items-start gap-2 min-w-0">
                <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <p className="text-amber-800 dark:text-amber-300 leading-snug">
                  This browser uses a newer key than your saved profile. Sync it so your safety code matches this device.
                </p>
              </div>
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleSync()}
                className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                Sync
              </button>
            </div>
          )}

          <div className="p-4 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-center space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              30-Digit Safety Number
            </p>
            <p className="font-mono-tabular text-sm sm:text-base font-semibold tracking-wider text-[var(--text-primary)] leading-relaxed break-words">
              {safetyNumber}
            </p>
          </div>

          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Compare this number with {peerName} in person or on a call to confirm your account identity keys.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {onManageBackups ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onManageBackups();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                Key backups
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              {hasBothKeys && (
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] text-xs font-medium text-[var(--accent-text)] cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy Code'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
