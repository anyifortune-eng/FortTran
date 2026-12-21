import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { Ban, Check, Clock, Eye, KeyRound, Lock, Shield } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../firebase';
import { safeGetStorage, safeSetStorage } from '../../lib/safeStorage';
import type { PrivacyLevel, PublicProfile, UserSettings } from '../../types/chat';
import { updateDeviceState, useDeviceState } from '../../lib/deviceStore';

function MessageRequestsToggle() {
  const { messageRequestsEnabled } = useDeviceState();
  return (
    <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-[var(--text-primary)]">Message requests</p>
        <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-snug">
          Chats from people not in your contacts go to a separate Requests list. No read receipts and
          no media until you accept. Helps stop spam and scams.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={messageRequestsEnabled}
        aria-label="Toggle message requests"
        onClick={() =>
          updateDeviceState((prev) => ({
            ...prev,
            messageRequestsEnabled: !prev.messageRequestsEnabled,
          }))
        }
        className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${
          messageRequestsEnabled ? 'bg-[var(--accent)]' : 'bg-black/20 dark:bg-white/20'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
            messageRequestsEnabled ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

const PRIVACY_OPTIONS: { value: PrivacyLevel; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'contacts', label: 'My Contacts' },
  { value: 'nobody', label: 'Nobody' },
];

const TIMER_OPTIONS: { value: UserSettings['disappearingTimerSec']; label: string }[] = [
  { value: 0, label: 'Off' },
  { value: 86400, label: '24 hours' },
  { value: 604800, label: '7 days' },
  { value: 7776000, label: '90 days' },
];

interface PrivacySettingsPanelProps {
  onLockNow?: () => void;
}

export function PrivacySettingsPanel({ onLockNow }: PrivacySettingsPanelProps) {
  const { profile, settings, updateSettings, systemConfig } = useAuth();
  const [savingField, setSavingField] = useState<string | null>(null);
  const [blockedProfiles, setBlockedProfiles] = useState<Record<string, PublicProfile>>({});
  const pinStorageKey = profile ? `fortran_app_lock_pin_${profile.uid}` : '';
  const [savedPin, setSavedPin] = useState<string>(() =>
    pinStorageKey ? safeGetStorage(pinStorageKey) ?? '' : '',
  );
  const [pinDraft, setPinDraft] = useState('');
  const [pinMessage, setPinMessage] = useState<string | null>(null);

  useEffect(() => {
    if (settings.blockedUids.length === 0) return;
    let cancelled = false;
    void Promise.all(
      settings.blockedUids.map(async (uid) => {
        if (blockedProfiles[uid]) return [uid, blockedProfiles[uid]] as const;
        try {
          const snap = await getDoc(doc(db, 'publicProfiles', uid));
          if (snap.exists()) return [uid, snap.data() as PublicProfile] as const;
        } catch {
          // ignore
        }
        return null;
      }),
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, PublicProfile> = {};
      entries.forEach((entry) => {
        if (entry) next[entry[0]] = entry[1];
      });
      if (Object.keys(next).length > 0) {
        setBlockedProfiles((prev) => ({ ...prev, ...next }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [settings.blockedUids, blockedProfiles]);

  const applySetting = async (field: string, patch: Partial<UserSettings>) => {
    setSavingField(field);
    try {
      await updateSettings(patch);
    } finally {
      setSavingField(null);
    }
  };

  const handleUnblock = async (targetUid: string) => {
    await applySetting(`unblock_${targetUid}`, {
      blockedUids: settings.blockedUids.filter((id) => id !== targetUid),
    });
  };

  const renderSelectRow = (
    title: string,
    fieldKey: 'privacyLastSeen' | 'privacyPhoto' | 'privacyAbout' | 'privacyStatus',
    value: PrivacyLevel,
  ) => (
    <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-[var(--text-primary)]">{title}</span>
        {savingField === fieldKey && (
          <span className="text-[11px] text-[var(--accent-text)]">Saving...</span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {PRIVACY_OPTIONS.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => void applySetting(fieldKey, { [fieldKey]: opt.value })}
              className={`h-8 px-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--accent)] text-white shadow-xs'
                  : 'bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] px-1">
        <Eye className="w-3.5 h-3.5 text-[var(--accent-text)]" />
        <span>Who can see my personal info</span>
      </div>

      {renderSelectRow('Last seen & online', 'privacyLastSeen', settings.privacyLastSeen)}
      {renderSelectRow('Profile photo', 'privacyPhoto', settings.privacyPhoto)}
      {renderSelectRow('About status', 'privacyAbout', settings.privacyAbout)}
      {renderSelectRow('Status updates', 'privacyStatus', settings.privacyStatus)}

      <MessageRequestsToggle />

      {/* Read Receipts Toggle */}
      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--text-primary)]">Read receipts</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-snug">
            {systemConfig.showReadReceiptsGlobal === false
              ? 'Blue read checkmarks are currently turned off workspace-wide by an administrator.'
              : "If turned off, you won't send or see blue read checkmarks in direct chats."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          disabled={systemConfig.showReadReceiptsGlobal === false}
          aria-checked={systemConfig.showReadReceiptsGlobal !== false && settings.readReceipts}
          aria-label="Toggle read receipts"
          onClick={() =>
            void applySetting('readReceipts', { readReceipts: !settings.readReceipts })
          }
          className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            systemConfig.showReadReceiptsGlobal !== false && settings.readReceipts
              ? 'bg-[var(--accent)]'
              : 'bg-black/20 dark:bg-white/20'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
              systemConfig.showReadReceiptsGlobal !== false && settings.readReceipts
                ? 'translate-x-5'
                : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Default Disappearing Messages */}
      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[var(--accent-text)]" />
          <span className="text-sm font-medium text-[var(--text-primary)]">
            Default message timer
          </span>
        </div>
        {!systemConfig.allowDisappearingMessages ? (
          <p className="text-xs text-[var(--text-muted)]">
            Disappearing messages are disabled by your workspace administrator.
          </p>
        ) : (
          <div className="grid grid-cols-4 gap-1.5">
            {TIMER_OPTIONS.map((opt) => {
              const active = settings.disappearingTimerSec === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    void applySetting('timer', { disappearingTimerSec: opt.value })
                  }
                  className={`h-8 px-1.5 rounded-xl text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-white shadow-xs'
                      : 'bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Screen Lock & PIN */}
      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[var(--accent-text)]" />
            <span className="text-sm font-medium text-[var(--text-primary)]">
              Screen lock &amp; PIN
            </span>
          </div>
          <span className="text-[11px] font-medium text-[var(--text-muted)]">
            {savedPin ? `${savedPin.length}-digit PIN set` : 'Shield only'}
          </span>
        </div>

        <p className="text-xs text-[var(--text-muted)] leading-snug">
          Lock FortTran anytime with <span className="font-mono-tabular font-semibold">Alt + L</span>. Set an optional 4–6 digit PIN to protect conversations on shared devices.
        </p>

        <div className="flex items-center gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinDraft}
            onChange={(e) => {
              setPinMessage(null);
              setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6));
            }}
            placeholder={savedPin ? 'New 4–6 digit PIN' : 'Set 4–6 digit PIN'}
            className="flex-1 h-9 px-3 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
          <button
            type="button"
            disabled={pinDraft.length < 4 || !pinStorageKey}
            onClick={() => {
              if (!pinStorageKey || pinDraft.length < 4) return;
              safeSetStorage(pinStorageKey, pinDraft);
              setSavedPin(pinDraft);
              setPinDraft('');
              setPinMessage('PIN saved on this device.');
            }}
            className="h-9 px-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            Save PIN
          </button>
          {savedPin && (
            <button
              type="button"
              onClick={() => {
                if (!pinStorageKey) return;
                safeSetStorage(pinStorageKey, '');
                setSavedPin('');
                setPinDraft('');
                setPinMessage('PIN removed.');
              }}
              className="h-9 px-2.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-red-600 dark:text-red-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Remove
            </button>
          )}
        </div>

        {pinMessage && (
          <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
            <Check className="w-3.5 h-3.5" />
            {pinMessage}
          </p>
        )}

        {onLockNow && (
          <button
            type="button"
            onClick={onLockNow}
            className="w-full h-9 rounded-xl bg-[var(--surface-elevated)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--accent-text)] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock screen now
          </button>
        )}
      </div>

      {/* Blocked Contacts Manager */}
      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ban className="w-4 h-4 text-red-500" />
            <span className="text-sm font-medium text-[var(--text-primary)]">
              Blocked contacts
            </span>
          </div>
          <span className="text-xs font-mono-tabular text-[var(--text-muted)]">
            {settings.blockedUids.length}
          </span>
        </div>

        {settings.blockedUids.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" />
            No blocked contacts. You can block someone anytime from their Contact Info drawer.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {settings.blockedUids.map((uid) => {
              const p = blockedProfiles[uid];
              return (
                <div key={uid} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {p ? p.displayName : `User ${uid.slice(0, 10)}...`}
                    </p>
                    {p && (
                      <p className="text-[11px] text-[var(--text-muted)] truncate">@{p.handle}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleUnblock(uid)}
                    className="px-2.5 py-1 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)] cursor-pointer shrink-0"
                  >
                    Unblock
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
