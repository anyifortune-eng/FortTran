import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Download,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  exportEncryptedKeyBackup,
  getExportableKeyCount,
  importEncryptedKeyBackup,
  rotateToPortableIdentityKey,
  type EncryptedKeyBackupPayload,
} from '../../services/cryptoService';

interface KeyBackupModalProps {
  unreadableCount?: number;
  ownUnreadableCount?: number;
  onCleanupOwn?: () => Promise<void>;
  onHideAllLegacy?: () => void;
  onRetryDecrypt?: () => void;
  onClose: () => void;
}

export function KeyBackupModal({
  unreadableCount = 0,
  ownUnreadableCount = 0,
  onCleanupOwn,
  onHideAllLegacy,
  onRetryDecrypt,
  onClose,
}: KeyBackupModalProps) {
  const { user, identityKeyStatus, syncThisDeviceKey, refreshIdentityKeyStatus } = useAuth();
  const [keyStats, setKeyStats] = useState<{ total: number; exportable: number }>({
    total: 0,
    exportable: 0,
  });
  const [passphrase, setPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void getExportableKeyCount(user.uid).then((stats) => {
      if (active) setKeyStats(stats);
    });
    return () => {
      active = false;
    };
  }, [user]);

  const handleSyncDevice = async () => {
    setBusy('sync');
    setFeedback(null);
    try {
      const ok = await syncThisDeviceKey();
      if (ok) {
        onRetryDecrypt?.();
        setFeedback({ type: 'ok', text: 'This browser key is now synced with your profile.' });
      } else {
        setFeedback({ type: 'err', text: 'Unable to sync device key right now.' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Could not update your profile device key.' });
    } finally {
      setBusy(null);
    }
  };

  const handleUpgradePortable = async () => {
    if (!user) return;
    setBusy('rotate');
    setFeedback(null);
    try {
      const next = await rotateToPortableIdentityKey(user.uid);
      if (next) {
        await syncThisDeviceKey(next.publicKeyJwkString);
        const stats = await getExportableKeyCount(user.uid);
        setKeyStats(stats);
        setFeedback({
          type: 'ok',
          text: 'Portable key created and synced. You can now export an encrypted backup.',
        });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Unable to create a portable key.' });
    } finally {
      setBusy(null);
    }
  };

  const handleExport = async () => {
    if (!user) return;
    setBusy('export');
    setFeedback(null);
    try {
      const payload = await exportEncryptedKeyBackup(user.uid, passphrase);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `forttran-key-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setPassphrase('');
      setFeedback({
        type: 'ok',
        text: `Encrypted backup downloaded (${payload.keyCount} ${payload.keyCount === 1 ? 'key' : 'keys'}). Store it safely.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to export backup.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    if (!restorePassphrase) {
      setFeedback({
        type: 'err',
        text: 'Enter your backup passphrase first, then choose the backup file.',
      });
      return;
    }
    setBusy('import');
    setFeedback(null);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as EncryptedKeyBackupPayload;
      const result = await importEncryptedKeyBackup(user.uid, parsed, restorePassphrase);
      if (result.primaryPublicKey) {
        await syncThisDeviceKey(result.primaryPublicKey);
      } else {
        refreshIdentityKeyStatus();
      }
      const stats = await getExportableKeyCount(user.uid);
      setKeyStats(stats);
      setRestorePassphrase('');
      onRetryDecrypt?.();
      setFeedback({
        type: 'ok',
        text: `Restored ${result.importedCount} ${result.importedCount === 1 ? 'key' : 'keys'}. Any matching earlier messages will unlock automatically.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not restore key backup.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleCleanupOwn = async () => {
    if (!onCleanupOwn) return;
    setBusy('cleanup');
    setFeedback(null);
    try {
      await onCleanupOwn();
      setFeedback({ type: 'ok', text: 'Your unreadable earlier placeholders were cleared.' });
    } catch {
      setFeedback({ type: 'err', text: 'Could not clear earlier placeholders.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden">
        <header className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4.5 h-4.5 text-[var(--accent-text)]" />
            <h3 className="font-display font-semibold text-base text-[var(--text-primary)]">
              Message History &amp; Device Keys
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close device key dialog"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-4 overflow-y-auto chat-scroll text-xs">
          {/* Honest explanation */}
          <div className="p-3.5 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/20 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[var(--accent-text)] shrink-0 mt-0.5" />
            <div className="space-y-1 text-[var(--text-primary)] leading-relaxed">
              {unreadableCount > 0 ? (
                <p>
                  <strong>
                    {unreadableCount} earlier{' '}
                    {unreadableCount === 1 ? 'message was' : 'messages were'}
                  </strong>{' '}
                  encrypted inside an older browser session whose local key isn&apos;t in this browser.
                </p>
              ) : (
                <p>
                  <strong>Your new messages stay synced</strong> across every browser and device you sign into.
                </p>
              )}
              <p className="text-[var(--text-secondary)]">
                New messages sent now are never trapped on a single browser, so you won&apos;t hit this lock again.
              </p>
            </div>
          </div>

          {/* Device key sync status */}
          <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              {identityKeyStatus === 'mismatch' ? (
                <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="font-semibold text-[var(--text-primary)]">
                  {identityKeyStatus === 'mismatch'
                    ? 'Different browser key detected'
                    : 'This browser key is synced'}
                </p>
                <p className="text-[var(--text-muted)] mt-0.5 leading-snug">
                  {identityKeyStatus === 'mismatch'
                    ? 'This browser generated a new key after switching devices or clearing site data.'
                    : `${keyStats.total} local ${keyStats.total === 1 ? 'key' : 'keys'} ready · ${keyStats.exportable} portable`}
                </p>
              </div>
            </div>
            {identityKeyStatus === 'mismatch' && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleSyncDevice()}
                className="px-3 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy === 'sync' ? 'animate-spin' : ''}`} />
                Sync key
              </button>
            )}
          </div>

          {/* Encrypted Backup & Restore */}
          <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-3">
            <div>
              <p className="font-semibold text-[var(--text-primary)]">
                Restore from a key backup
              </p>
              <p className="text-[var(--text-muted)] mt-0.5">
                If you saved a FortTran key backup on your older browser, restore it here to unlock matching messages.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={restorePassphrase}
                onChange={(e) => setRestorePassphrase(e.target.value)}
                placeholder="Backup passphrase"
                className="flex-1 h-9 px-3 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-3.5 rounded-xl bg-[var(--surface-elevated)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {busy === 'import' ? 'Restoring...' : 'Import backup'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleFileSelected(e)}
                className="hidden"
              />
            </div>

            <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2">
              <p className="font-semibold text-[var(--text-primary)]">
                Save an encrypted backup for future devices
              </p>
              {keyStats.exportable === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[var(--text-muted)] flex-1 min-w-0">
                    Your current key was created with an older non-exportable setting. Create a portable key to enable backups (your older key stays archived here).
                  </p>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleUpgradePortable()}
                    className="h-8 px-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold shrink-0 cursor-pointer"
                  >
                    {busy === 'rotate' ? 'Creating...' : 'Enable backup key'}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="Create passphrase (6+ chars)"
                    className="flex-1 h-9 px-3 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                  <button
                    type="button"
                    disabled={busy !== null || passphrase.length < 6}
                    onClick={() => void handleExport()}
                    className="h-9 px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {busy === 'export' ? 'Saving...' : 'Export backup'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Cleanup actions for unreadable legacy placeholders */}
          {unreadableCount > 0 && (
            <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
              <p className="font-semibold text-[var(--text-primary)]">
                Clean up this chat
              </p>
              <p className="text-[var(--text-muted)] leading-relaxed">
                Don&apos;t have the older browser handy? Hide these unreadable placeholders from view so your chat stays clean.
              </p>
              <div className="flex flex-wrap gap-2">
                {onHideAllLegacy && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => {
                      onHideAllLegacy();
                      onClose();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[var(--surface-elevated)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] font-semibold text-[var(--text-primary)] cursor-pointer"
                  >
                    Hide from view ({unreadableCount})
                  </button>
                )}
                {ownUnreadableCount > 0 && onCleanupOwn && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleCleanupOwn()}
                    className="px-3.5 py-2 rounded-xl bg-red-500/12 hover:bg-red-500/20 border border-red-500/25 font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {busy === 'cleanup'
                      ? 'Removing...'
                      : `Remove my ${ownUnreadableCount} old ${ownUnreadableCount === 1 ? 'stub' : 'stubs'}`}
                  </button>
                )}
              </div>
            </div>
          )}

          {feedback && (
            <p
              className={`px-3 py-2 rounded-xl border ${
                feedback.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                  : 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>

        <footer className="px-5 py-3 border-t border-[var(--border-hairline)] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer"
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
