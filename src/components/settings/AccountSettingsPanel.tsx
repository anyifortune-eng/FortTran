import { useState } from 'react';
import { Download, KeyRound, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { exportAccountMetadataJson } from '../../services/userService';
import { formatPhoneDisplay } from '../../utils/phoneUtils';
import { PWAInstallButton } from '../PWAInstallControl';

export function AccountSettingsPanel() {
  const { user, profile, phoneNumber, settings, accountStatus, signOutUser } = useAuth();
  const [exported, setExported] = useState(false);

  if (!profile || !user) return null;

  const providerIds = user.providerData.map((p) => p.providerId);
  const authLabel = user.isAnonymous
    ? 'Guest session'
    : providerIds.includes('google.com')
      ? 'Google Account'
      : 'Email & Password';

  const handleExport = () => {
    exportAccountMetadataJson({
      uid: user.uid,
      email: user.email ?? '',
      phoneNumber,
      profile,
      settings,
    });
    setExported(true);
    window.setTimeout(() => setExported(false), 2000);
  };

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <ShieldCheck className="w-4 h-4 text-[var(--accent-text)]" />
          Account Overview
        </div>
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)]">Sign-in method</span>
            <span className="font-medium text-[var(--text-primary)]">{authLabel}</span>
          </div>
          {user.email && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">Email</span>
              <span className="font-mono-tabular text-[var(--text-primary)] truncate max-w-[190px]">
                {user.email}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)]">Phone</span>
            <span className="font-mono-tabular text-[var(--text-primary)]">
              {phoneNumber ? formatPhoneDisplay(phoneNumber) : 'Not linked'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)]">Status</span>
            <span
              className={`font-semibold capitalize ${
                accountStatus === 'active'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {accountStatus}
            </span>
          </div>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <KeyRound className="w-4 h-4 text-[var(--accent-text)]" />
          Security &amp; Encryption
        </div>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Direct messages use browser Web Crypto ECDH P-256 key exchange with AES-GCM 256-bit encryption. Open any contact info sheet to verify your 30-digit safety number.
        </p>
      </div>

      <button
        type="button"
        onClick={handleExport}
        className="w-full px-4 py-3 rounded-2xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] flex items-center justify-between text-left transition-colors cursor-pointer"
      >
        <div>
          <p className="text-sm font-medium text-[var(--text-primary)]">Request account info</p>
          <p className="text-xs text-[var(--text-muted)]">
            {exported ? 'Downloaded JSON report!' : 'Export your FortTran profile & settings (.json)'}
          </p>
        </div>
        <Download className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
      </button>

      <div className="pt-1">
        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mb-2 px-1">
          <Smartphone className="w-3.5 h-3.5" />
          <span>App Installation</span>
        </div>
        <PWAInstallButton />
      </div>

      <button
        type="button"
        onClick={() => void signOutUser()}
        className="w-full px-4 py-3 rounded-2xl bg-red-500/10 hover:bg-red-500/15 text-sm font-semibold text-red-600 dark:text-red-400 flex items-center justify-center gap-2 cursor-pointer"
      >
        <LogOut className="w-4 h-4" />
        Sign out of FortTran
      </button>
    </div>
  );
}
