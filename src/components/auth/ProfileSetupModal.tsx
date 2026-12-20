import { useRef, useState, type ChangeEvent } from 'react';
import { Camera, Phone, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { COUNTRY_CODES } from '../../data/themesAndWallpapers';
import { BLUEPRINT_LIMITS } from '../../lib/validation';
import { updateMyPhoneNumber, updateMyProfile } from '../../services/chatService';
import { compressAvatarFile, updateMyAvatar } from '../../services/userService';
import {
  DEFAULT_COUNTRY_CODE,
  formatPhoneDisplay,
  isValidE164Phone,
  normalizePhoneToE164,
} from '../../utils/phoneUtils';
import { Avatar } from '../Avatar';

interface ProfileSetupModalProps {
  onDismiss: () => void;
}

export function ProfileSetupModal({ onDismiss }: ProfileSetupModalProps) {
  const { profile, setProfile, phoneNumber, setPhoneNumber } = useAuth();
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [phoneInput, setPhoneInput] = useState('');
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [about, setAbout] = useState(profile?.about ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  if (!profile) return null;

  const previewE164 = normalizePhoneToE164(phoneInput, countryCode);
  const validPhone = Boolean(previewE164 && isValidE164Phone(previewE164));

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await compressAvatarFile(file);
      const res = await updateMyAvatar(profile, dataUrl);
      if (res.ok) {
        setProfile(res.profile);
      } else {
        setError(res.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload avatar.');
    }
  };

  const handleSave = async () => {
    setError(null);
    if (phoneInput.trim() && !validPhone) {
      setError('Enter a valid phone number (7–15 digits) so friends can find you.');
      return;
    }

    setSaving(true);
    try {
      let current = profile;
      if (
        displayName.trim() !== profile.displayName ||
        about.trim() !== profile.about
      ) {
        const res = await updateMyProfile(current, {
          displayName: displayName.trim() || current.displayName,
          handle: current.handle,
          about: about.trim(),
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        current = res.profile;
        setProfile(current);
      }

      if (phoneInput.trim()) {
        const phoneRes = await updateMyPhoneNumber(
          current,
          phoneNumber,
          phoneInput,
          countryCode,
        );
        if (!phoneRes.ok) {
          setError(phoneRes.error);
          return;
        }
        setPhoneNumber(phoneRes.phoneNumber);
      }

      onDismiss();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden">
        <header className="px-5 py-4 bg-[var(--accent)] text-white flex items-center justify-between">
          <div>
            <h2 className="font-display font-semibold text-base">Complete Your Profile</h2>
            <p className="text-xs text-white/80">Add your display name and phone number so friends can find you</p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Skip profile setup"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-4">
          <div className="flex flex-col items-center">
            <div className="relative">
              <Avatar name={profile.displayName} photoURL={profile.photoURL} size="xl" />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                aria-label="Upload profile photo"
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[var(--accent)] text-white border-2 border-[var(--surface-elevated)] flex items-center justify-center shadow-sm cursor-pointer"
              >
                <Camera className="w-4 h-4" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleAvatarUpload(e)}
                className="hidden"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Phone number
            </label>
            <div className="flex items-center gap-2">
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                aria-label="Country dial code"
                className="h-10 px-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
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
                  maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="0801 234 5678"
                  className="w-full h-10 pl-8 pr-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
            </div>
            {phoneInput.trim() && (
              <p className="text-[11px] font-mono-tabular text-[var(--text-muted)] mt-1">
                Saved privately as <span className="text-[var(--text-primary)]">{formatPhoneDisplay(previewE164)}</span> (SHA-256 indexed)
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Display name
            </label>
            <input
              type="text"
              value={displayName}
              maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              About status
            </label>
            <input
              type="text"
              value={about}
              maxLength={BLUEPRINT_LIMITS.ABOUT_MAX}
              onChange={(e) => setAbout(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

          <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
            <span>Your raw phone number is never shown in public search directories.</span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onDismiss}
              className="px-4 py-2 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Skip for now
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save & Start'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
