import { useState } from 'react';
import { Bell, PhoneCall, Sparkles, Volume2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  playCallRing,
  playMessagePing,
  playStartupChime,
  setSoundEnabled,
  unlockAudioPlayback,
} from '../../lib/sound';
import { registerFcmPushToken } from '../../services/fcmService';

export function NotificationSettingsPanel() {
  const { settings, updateSettings } = useAuth();
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);

  const browserPermission =
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';

  const handleToggleSounds = async () => {
    const next = !settings.notificationSounds;
    setSoundEnabled(next);
    await updateSettings({ notificationSounds: next });
    if (next) {
      playMessagePing('incoming');
    }
  };

  const handleTogglePush = async () => {
    setPushFeedback(null);
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushFeedback('Browser desktop notifications are not supported on this device.');
      return;
    }

    if (!settings.pushEnabled) {
      if (Notification.permission === 'denied') {
        setPushFeedback('Notifications are blocked in your browser site settings.');
        return;
      }
      const res = await registerFcmPushToken();
      if (!res.ok) {
        setPushFeedback(res.message);
        return;
      }
      await updateSettings({ pushEnabled: true });
      setPushFeedback(res.message);
    } else {
      await updateSettings({ pushEnabled: false });
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[var(--text-primary)]">Message chimes &amp; tones</p>
          <p className="text-xs text-[var(--text-muted)]">
            Play subtle studio chimes for startup, messages, and voice/video calls
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.notificationSounds}
          aria-label="Toggle message chimes"
          onClick={() => void handleToggleSounds()}
          className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${
            settings.notificationSounds ? 'bg-[var(--accent)]' : 'bg-black/20 dark:bg-white/20'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
              settings.notificationSounds ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => {
            setSoundEnabled(true);
            void unlockAudioPlayback().then(() => playMessagePing('incoming'));
          }}
          className="px-2.5 py-2.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--accent-text)] flex flex-col items-center justify-center gap-1 cursor-pointer text-center"
        >
          <Volume2 className="w-4 h-4" />
          <span>Message ping</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setSoundEnabled(true);
            void unlockAudioPlayback().then(() => playStartupChime());
          }}
          className="px-2.5 py-2.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--accent-text)] flex flex-col items-center justify-center gap-1 cursor-pointer text-center"
        >
          <Sparkles className="w-4 h-4" />
          <span>Startup chime</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setSoundEnabled(true);
            void unlockAudioPlayback().then(() => playCallRing());
          }}
          className="px-2.5 py-2.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--accent-text)] flex flex-col items-center justify-center gap-1 cursor-pointer text-center"
        >
          <PhoneCall className="w-4 h-4" />
          <span>Call ring</span>
        </button>
      </div>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[var(--text-primary)]">Message previews</p>
          <p className="text-xs text-[var(--text-muted)]">
            Show message text inside desktop notifications
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.notificationPreviews}
          aria-label="Toggle message previews"
          onClick={() =>
            void updateSettings({ notificationPreviews: !settings.notificationPreviews })
          }
          className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${
            settings.notificationPreviews ? 'bg-[var(--accent)]' : 'bg-black/20 dark:bg-white/20'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
              settings.notificationPreviews ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[var(--text-primary)]">Mute unknown senders</p>
          <p className="text-xs text-[var(--text-muted)]">
            Silence chimes &amp; desktop alerts from people not in your contacts
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.muteUnknownNotifs}
          aria-label="Toggle mute unknown senders"
          onClick={() =>
            void updateSettings({ muteUnknownNotifs: !settings.muteUnknownNotifs })
          }
          className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${
            settings.muteUnknownNotifs ? 'bg-[var(--accent)]' : 'bg-black/20 dark:bg-white/20'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
              settings.muteUnknownNotifs ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-[var(--accent-text)]" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Desktop alerts
              </p>
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Browser status: <span className="capitalize font-medium">{browserPermission}</span>
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.pushEnabled}
            aria-label="Toggle desktop alerts"
            onClick={() => void handleTogglePush()}
            className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${
              settings.pushEnabled ? 'bg-[var(--accent)]' : 'bg-black/20 dark:bg-white/20'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                settings.pushEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
        {pushFeedback && (
          <p className="text-xs text-[var(--accent-text)]">{pushFeedback}</p>
        )}
      </div>
    </div>
  );
}
