import { useRef, useState, type ChangeEvent } from 'react';
import { Camera, Check, Copy, Link2, Phone, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { COUNTRY_CODES } from '../../data/themesAndWallpapers';
import { buildInviteUrl } from '../../lib/inviteUrl';
import { BLUEPRINT_LIMITS, normalizeHandle } from '../../lib/validation';
import { updateMyPhoneNumber, updateMyProfile } from '../../services/chatService';
import { ensureIdentityKeyPair, computeSafetyNumber } from '../../services/cryptoService';
import { compressAvatarFile, updateMyAvatar } from '../../services/userService';
import {
  DEFAULT_COUNTRY_CODE,
  formatPhoneDisplay,
  isValidE164Phone,
  normalizePhoneToE164,
  splitE164Phone,
} from '../../utils/phoneUtils';
import { Avatar } from '../Avatar';
import { KeyBackupModal } from '../modals/KeyBackupModal';

export function ProfileSettingsPanel() {
  const {
    profile,
    setProfile,
    phoneNumber,
    setPhoneNumber,
    user,
    isAdmin,
    systemConfig,
    identityKeyStatus,
  } = useAuth();
  const profileEditingLocked = systemConfig.allowUserProfileEditing === false && !isAdmin;
  const parsedPhone = splitE164Phone(phoneNumber);

  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [handle, setHandle] = useState(profile?.handle ?? '');
  const [about, setAbout] = useState(profile?.about ?? '');
  const [countryCode, setCountryCode] = useState(parsedPhone.countryCode || DEFAULT_COUNTRY_CODE);
  const [phoneInput, setPhoneInput] = useState(
    parsedPhone.nationalNumber.startsWith('+') ? '' : parsedPhone.nationalNumber,
  );
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [safetyPreview, setSafetyPreview] = useState<string | null>(null);
  const [showKeyBackupModal, setShowKeyBackupModal] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  if (!profile) return null;

  const previewE164 = normalizePhoneToE164(phoneInput, countryCode);
  const hasPhoneInput = Boolean(phoneInput.trim());
  const validPhonePreview = Boolean(previewE164 && isValidE164Phone(previewE164));

  const handleAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || profileEditingLocked) return;
    setFeedback(null);
    setUploadingAvatar(true);
    try {
      const dataUrl = await compressAvatarFile(file);
      const res = await updateMyAvatar(profile, dataUrl);
      if (res.ok) {
        setProfile(res.profile);
        setFeedback({ type: 'ok', text: 'Profile photo updated.' });
      } else {
        setFeedback({ type: 'err', text: res.error });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload avatar.',
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async () => {
    if (profileEditingLocked) {
      setFeedback({
        type: 'err',
        text: 'Profile editing is currently disabled by your workspace administrator.',
      });
      return;
    }
    setSaving(true);
    setFeedback(null);

    const profileRes = await updateMyProfile(profile, { displayName, handle, about });
    if (!profileRes.ok) {
      setSaving(false);
      setFeedback({ type: 'err', text: profileRes.error });
      return;
    }
    setProfile(profileRes.profile);
    setHandle(profileRes.profile.handle);

    const phoneRes = await updateMyPhoneNumber(
      profileRes.profile,
      phoneNumber,
      phoneInput,
      countryCode,
    );
    setSaving(false);

    if (!phoneRes.ok) {
      setFeedback({ type: 'err', text: phoneRes.error });
      return;
    }

    setPhoneNumber(phoneRes.phoneNumber);
    const nextSplit = splitE164Phone(phoneRes.phoneNumber);
    setCountryCode(nextSplit.countryCode);
    setPhoneInput(nextSplit.nationalNumber.startsWith('+') ? '' : nextSplit.nationalNumber);
    setFeedback({ type: 'ok', text: 'Profile and phone number saved.' });
  };

  const handleCopyInvite = async () => {
    const url = buildInviteUrl(profile.handle);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      if (typeof navigator.share === 'function') {
        await navigator
          .share({
            title: `Chat with ${profile.displayName} on FortTran`,
            url,
          })
          .catch(() => {});
      }
    }
  };

  const handleInspectKey = async () => {
    const rec = await ensureIdentityKeyPair(profile.uid);
    const jwk = rec?.publicKeyJwkString || profile.publicKey || '';
    const num = await computeSafetyNumber(jwk, jwk);
    setSafetyPreview(num);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <Avatar name={profile.displayName} photoURL={profile.photoURL} size="xl" />
          <button
            type="button"
            disabled={uploadingAvatar || profileEditingLocked}
            onClick={() => avatarInputRef.current?.click()}
            aria-label="Change profile photo"
            className="absolute -bottom-1 -right-1 w-9 h-9 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white border-2 border-[var(--surface-elevated)] flex items-center justify-center shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Camera className="w-4 h-4" />
          </button>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleAvatarChange(e)}
            className="hidden"
          />
        </div>

        <p className="text-xs text-[var(--text-muted)] mt-3">
          {user?.email || (phoneNumber ? formatPhoneDisplay(phoneNumber) : 'Verified account')}
        </p>

        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(profile.uid);
              setCopiedId(true);
              window.setTimeout(() => setCopiedId(false), 1600);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-[var(--text-secondary)] hover:underline cursor-pointer"
          >
            {copiedId ? (
              <Check className="w-3 h-3 text-[var(--accent-text)]" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            {copiedId ? 'Copied ID' : `ID: ${profile.uid.slice(0, 10)}...`}
          </button>

          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[11px] font-medium text-[var(--accent-text)] cursor-pointer"
          >
            {copiedInvite ? <Check className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
            {copiedInvite ? 'Invite Copied' : 'Share Invite Link'}
          </button>
        </div>
      </div>

      <div className="space-y-3.5">
        {profileEditingLocked && (
          <div className="px-3 py-2.5 rounded-xl bg-amber-500/12 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300">
            Profile editing is currently paused by your workspace administrator.
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Phone number
          </label>
          <div className="flex items-center gap-2">
            <select
              value={countryCode}
              disabled={profileEditingLocked}
              onChange={(e) => setCountryCode(e.target.value)}
              aria-label="Country dial code"
              className="h-10 px-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={c.code} value={c.code} className="bg-white dark:bg-[#161C2B]">
                  {c.flag} {c.code}
                </option>
              ))}
            </select>
            <div className="relative flex-1 min-w-0">
              <Phone className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="tel"
                value={phoneInput}
                disabled={profileEditingLocked}
                maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="0801 234 5678"
                className="w-full h-10 pl-8 pr-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>
          </div>
          {hasPhoneInput && (
            <p className="text-[11px] font-mono-tabular text-[var(--text-muted)] mt-1">
              {validPhonePreview
                ? `Normalized: ${formatPhoneDisplay(previewE164)}`
                : 'Enter 7–15 digits for a valid international E.164 number.'}
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Your name
          </label>
          <input
            type="text"
            value={displayName}
            disabled={profileEditingLocked}
            maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full h-10 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Handle
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[var(--text-muted)]">
              @
            </span>
            <input
              type="text"
              value={handle}
              disabled={profileEditingLocked}
              maxLength={BLUEPRINT_LIMITS.HANDLE_MAX}
              onChange={(e) => setHandle(normalizeHandle(e.target.value))}
              className="w-full h-10 pl-7 pr-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            About
          </label>
          <input
            type="text"
            value={about}
            disabled={profileEditingLocked}
            maxLength={BLUEPRINT_LIMITS.ABOUT_MAX}
            onChange={(e) => setAbout(e.target.value)}
            className="w-full h-10 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>

        {feedback && (
          <p
            className={`text-xs ${
              feedback.type === 'ok'
                ? 'text-[var(--accent-text)]'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {feedback.text}
          </p>
        )}

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || profileEditingLocked}
          className="w-full h-10 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium shadow-xs transition-colors cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </div>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--accent-text)]" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Device Keys &amp; Backup
            </span>
          </div>
          <span
            className={`text-[11px] font-medium ${
              identityKeyStatus === 'mismatch'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-[var(--accent-text)]'
            }`}
          >
            {identityKeyStatus === 'mismatch'
              ? 'New device key'
              : profile.publicKey
                ? 'Synced'
                : 'Initializing'}
          </span>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
          New messages sync smoothly across all your signed-in browsers. Export an encrypted backup to unlock older device-locked history anywhere.
        </p>
        {safetyPreview ? (
          <p className="font-mono-tabular text-xs text-[var(--text-primary)] bg-[var(--surface-elevated)] px-3 py-2 rounded-xl border border-[var(--border-hairline)]">
            {safetyPreview}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleInspectKey()}
              className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
            >
              View fingerprint
            </button>
            <button
              type="button"
              onClick={() => setShowKeyBackupModal(true)}
              className="text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)] hover:underline cursor-pointer"
            >
              Manage backups &amp; sync
            </button>
          </div>
        )}
      </div>

      {showKeyBackupModal && (
        <KeyBackupModal onClose={() => setShowKeyBackupModal(false)} />
      )}
    </div>
  );
}
