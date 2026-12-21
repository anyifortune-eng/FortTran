import { useEffect, useState } from 'react';
import {
  Filter,
  MessageSquareQuote,
  Palette,
  Plus,
  Trash2,
  Type,
} from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext';
import { useAuth } from '../../context/AuthContext';
import { THEME_PALETTES } from '../../data/themesAndWallpapers';
import {
  loadQuickReplies,
  normalizeShortcut,
  saveQuickReplies,
  type QuickReplyItem,
} from '../../lib/quickReplies';
import type { ChatFontSize } from '../../types/chat';
import { updateDeviceState, type DataSaverMode } from '../../lib/deviceStore';
import { useDataSaver } from '../../lib/network';

const DATA_SAVER_OPTIONS: { value: DataSaverMode; label: string; hint: string }[] = [
  { value: 'auto', label: 'Auto', hint: 'Turns on by itself on mobile data, slow networks or when your phone’s data saver is on' },
  { value: 'on', label: 'Always on', hint: 'Smallest photos, media loads only when you tap it' },
  { value: 'off', label: 'Off', hint: 'Full quality everywhere' },
];

function DataSaverCard() {
  const { active, mode, network } = useDataSaver();
  const current = DATA_SAVER_OPTIONS.find((o) => o.value === mode) ?? DATA_SAVER_OPTIONS[0];
  const networkLabel = !network.online
    ? 'Offline: messages will send when you reconnect'
    : network.saveData
      ? 'Your phone’s data saver is on'
      : network.type === 'cellular'
        ? 'On mobile data'
        : network.effectiveType
          ? `Network speed: ${network.effectiveType.toUpperCase()}`
          : 'Network type unknown';
  return (
    <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-[var(--text-primary)]">Data saver</p>
        <span
          className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${
            active
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]'
          }`}
        >
          {active ? 'Saving data now' : 'Not active'}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)]">
        {DATA_SAVER_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => updateDeviceState((prev) => ({ ...prev, dataSaverMode: opt.value }))}
            className={`px-2 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              mode === opt.value
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-[var(--text-muted)]">{current.hint}</p>
      <p className="text-[11px] text-[var(--text-muted)]">{networkLabel}</p>
    </div>
  );
}

interface ChatPreferencesPanelProps {
  onOpenAppearance: () => void;
}

const FONT_OPTIONS: { value: ChatFontSize; label: string; sample: string }[] = [
  { value: 'small', label: 'Small', sample: '13.5px' },
  { value: 'medium', label: 'Medium', sample: '14.5px' },
  { value: 'large', label: 'Large', sample: '16px' },
];

const DEFAULT_FILTER_OPTIONS: {
  value: 'all' | 'unread' | 'favorites' | 'groups';
  label: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'favorites', label: 'Favorites' },
  { value: 'groups', label: 'Groups' },
];

function SettingSwitch({
  checked,
  label,
  disabled = false,
  onToggle,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-[var(--accent)]' : 'bg-black/20 dark:bg-white/20'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function ChatPreferencesPanel({ onOpenAppearance }: ChatPreferencesPanelProps) {
  const { profile, settings, systemConfig, updateSettings } = useAuth();
  const { themeId, isDarkTheme, toggleLightDark } = useAppearance();
  const uid = profile?.uid ?? null;
  const maxQuickReplies = Math.max(5, Math.min(50, systemConfig.maxQuickReplies || 15));
  const quickRepliesEnabled = systemConfig.allowQuickReplies !== false;
  const voiceAutoPlayAllowedByAdmin = systemConfig.allowVoiceNoteAutoPlay !== false;

  const [quickReplies, setQuickReplies] = useState<QuickReplyItem[]>(() => loadQuickReplies(uid));
  const [newShortcut, setNewShortcut] = useState('');
  const [newReplyText, setNewReplyText] = useState('');
  const [qrError, setQrError] = useState<string | null>(null);

  useEffect(() => {
    setQuickReplies(loadQuickReplies(uid));
  }, [uid]);

  const activeThemeName =
    THEME_PALETTES.find((t) => t.id === themeId)?.name ?? 'Porcelain & Sapphire';

  const handleAddQuickReply = () => {
    if (!uid) return;
    setQrError(null);
    const shortcut = normalizeShortcut(newShortcut);
    const text = newReplyText.trim();
    if (!shortcut) {
      setQrError('Enter a short keyword (letters or numbers).');
      return;
    }
    if (!text) {
      setQrError('Enter the reply message text.');
      return;
    }
    if (
      quickReplies.length >= maxQuickReplies &&
      !quickReplies.some((item) => item.shortcut === shortcut)
    ) {
      setQrError(`Limit reached (max ${maxQuickReplies} quick replies).`);
      return;
    }
    const existingIdx = quickReplies.findIndex((item) => item.shortcut === shortcut);
    const next: QuickReplyItem[] =
      existingIdx >= 0
        ? quickReplies.map((item, idx) =>
            idx === existingIdx ? { ...item, text: text.slice(0, 500) } : item,
          )
        : [
            ...quickReplies,
            {
              id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              shortcut,
              text: text.slice(0, 500),
            },
          ];
    setQuickReplies(next);
    saveQuickReplies(uid, next);
    setNewShortcut('');
    setNewReplyText('');
  };

  const handleDeleteQuickReply = (id: string) => {
    if (!uid) return;
    const next = quickReplies.filter((item) => item.id !== id);
    setQuickReplies(next);
    saveQuickReplies(uid, next);
  };

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onOpenAppearance}
        className="w-full p-3.5 rounded-2xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
            <Palette className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--text-primary)]">Theme &amp; Wallpaper</p>
            <p className="text-xs text-[var(--text-muted)] truncate">{activeThemeName}</p>
          </div>
        </div>
        <span className="text-xs font-medium text-[var(--accent-text)] shrink-0">Customize</span>
      </button>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[var(--text-primary)]">Dark mode</p>
          <p className="text-xs text-[var(--text-muted)]">Quickly switch light or dark theme</p>
        </div>
        <SettingSwitch checked={isDarkTheme} label="Toggle dark mode" onToggle={toggleLightDark} />
      </div>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--text-primary)]">Enter is send</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {settings.enterToSend
              ? 'Press Enter to send (Shift+Enter for new line).'
              : 'Press Enter for new line (Ctrl/Cmd+Enter to send).'}
          </p>
        </div>
        <SettingSwitch
          checked={settings.enterToSend}
          label="Toggle Enter to send"
          onToggle={() => void updateSettings({ enterToSend: !settings.enterToSend })}
        />
      </div>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--text-primary)]">Compact chat density</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Tighter message spacing to fit more of each conversation on screen
          </p>
        </div>
        <SettingSwitch
          checked={settings.compactMessageDensity}
          label="Toggle compact chat density"
          onToggle={() =>
            void updateSettings({ compactMessageDensity: !settings.compactMessageDensity })
          }
        />
      </div>

      <DataSaverCard />

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--text-primary)]">Auto-load media</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Turn off to save data — photos and voice notes load when tapped
          </p>
        </div>
        <SettingSwitch
          checked={settings.autoDownloadMedia}
          label="Toggle automatic media loading"
          onToggle={() => void updateSettings({ autoDownloadMedia: !settings.autoDownloadMedia })}
        />
      </div>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--text-primary)]">Auto-play voice notes</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {voiceAutoPlayAllowedByAdmin
              ? 'Play consecutive voice notes one after another automatically'
              : 'Disabled by workspace administrator policy'}
          </p>
        </div>
        <SettingSwitch
          checked={voiceAutoPlayAllowedByAdmin && settings.autoPlayVoiceNotes}
          disabled={!voiceAutoPlayAllowedByAdmin}
          label="Toggle voice note auto-play"
          onToggle={() =>
            void updateSettings({ autoPlayVoiceNotes: !settings.autoPlayVoiceNotes })
          }
        />
      </div>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--text-primary)]">Spell check</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Underline misspelled words as you type messages
          </p>
        </div>
        <SettingSwitch
          checked={settings.spellingAutoCheck}
          label="Toggle spell check"
          onToggle={() => void updateSettings({ spellingAutoCheck: !settings.spellingAutoCheck })}
        />
      </div>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
        <div className="flex items-center gap-2">
          <Type className="w-4 h-4 text-[var(--accent-text)]" />
          <span className="text-sm font-medium text-[var(--text-primary)]">Chat font size</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {FONT_OPTIONS.map((opt) => {
            const active = settings.fontSize === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => void updateSettings({ fontSize: opt.value })}
                className={`py-2 px-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : 'bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <div>{opt.label}</div>
                <div className="text-[10px] opacity-80">{opt.sample}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-[var(--accent-text)]" />
          <span className="text-sm font-medium text-[var(--text-primary)]">Default inbox tab</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {DEFAULT_FILTER_OPTIONS.map((opt) => {
            const active = settings.defaultChatFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => void updateSettings({ defaultChatFilter: opt.value })}
                className={`py-1.5 px-1.5 rounded-xl text-[11px] font-medium transition-colors cursor-pointer ${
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

      <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquareQuote className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <span className="text-sm font-medium text-[var(--text-primary)] truncate">
              Quick replies
            </span>
          </div>
          <span className="text-[10.5px] font-mono-tabular text-[var(--text-muted)] shrink-0">
            {quickReplies.length}/{maxQuickReplies}
          </span>
        </div>

        {!quickRepliesEnabled ? (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            Quick replies are currently disabled by workspace policy.
          </p>
        ) : (
          <>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Type <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">/</span> in any message box to insert a saved reply instantly.
            </p>

            <div className="space-y-1.5 max-h-40 overflow-y-auto chat-scroll">
              {quickReplies.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-1">No saved snippets yet.</p>
              ) : (
                quickReplies.map((item) => (
                  <div
                    key={item.id}
                    className="px-2.5 py-2 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono-tabular font-semibold text-[var(--accent-text)]">
                        /{item.shortcut}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2 break-words">
                        {item.text}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuickReply(item.id)}
                      aria-label={`Delete /${item.shortcut}`}
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2 pt-1 border-t border-[var(--border-hairline)]">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-mono-tabular font-semibold text-[var(--text-muted)]">
                  /
                </span>
                <input
                  type="text"
                  value={newShortcut}
                  onChange={(e) => setNewShortcut(e.target.value)}
                  maxLength={20}
                  placeholder="shortcut (e.g. eta)"
                  className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
              <textarea
                rows={2}
                value={newReplyText}
                onChange={(e) => setNewReplyText(e.target.value)}
                maxLength={500}
                placeholder="Saved reply message..."
                className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
              />
              {qrError && <p className="text-[11px] text-red-600 dark:text-red-400">{qrError}</p>}
              <button
                type="button"
                onClick={handleAddQuickReply}
                className="w-full py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Save quick reply
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
