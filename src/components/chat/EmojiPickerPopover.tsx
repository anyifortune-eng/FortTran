import { useMemo, useState } from 'react';
import { Clock, Search, X } from 'lucide-react';
import {
  applySkinTone,
  EMOJI_CATEGORIES,
  EMOJI_DATABASE,
  SKIN_TONES,
  type EmojiCategoryId,
} from '../../data/emojis';
import { safeGetStorage, safeSetStorage } from '../../lib/safeStorage';

const RECENTS_KEY = 'fortran_emoji_recents_v1';
const SKIN_TONE_KEY = 'fortran_emoji_skin_tone_v1';

function loadRecents(): string[] {
  const raw = safeGetStorage(RECENTS_KEY);
  if (!raw) return ['❤️', '😂', '👍', '🔥', '🙌', '✨'];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string').slice(0, 16);
    }
  } catch {
    // ignore
  }
  return ['❤️', '😂', '👍', '🔥', '🙌', '✨'];
}

function recordRecent(emoji: string) {
  const prev = loadRecents().filter((e) => e !== emoji);
  const next = [emoji, ...prev].slice(0, 16);
  safeSetStorage(RECENTS_KEY, JSON.stringify(next));
}

interface EmojiPickerPopoverProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
  compact?: boolean;
}

export function EmojiPickerPopover({
  onSelect,
  onClose,
  compact = false,
}: EmojiPickerPopoverProps) {
  const [query, setQuery] = useState('');
  const [activeCat, setActiveCat] = useState<'recents' | EmojiCategoryId>('smileys');
  const [skinTone, setSkinTone] = useState<number>(() => {
    const raw = Number(safeGetStorage(SKIN_TONE_KEY));
    return Number.isInteger(raw) && raw >= 0 && raw < SKIN_TONES.length ? raw : 0;
  });
  const [recents, setRecents] = useState<string[]>(() => loadRecents());

  const filteredItems = useMemo(() => {
    const q = query.trim().replace(/^:/, '').toLowerCase();
    if (q) {
      return EMOJI_DATABASE.filter(
        (e) => e.shortcode.includes(q) || e.name.includes(q),
      ).map((e) => ({
        key: e.shortcode,
        title: `:${e.shortcode}:`,
        rendered: applySkinTone(e, skinTone),
      }));
    }
    if (activeCat === 'recents') {
      return recents.map((char, idx) => ({
        key: `rec_${idx}_${char}`,
        title: 'Recent',
        rendered: char,
      }));
    }
    return EMOJI_DATABASE.filter((e) => e.category === activeCat).map((e) => ({
      key: e.shortcode,
      title: `:${e.shortcode}:`,
      rendered: applySkinTone(e, skinTone),
    }));
  }, [query, activeCat, skinTone, recents]);

  const handlePick = (rendered: string) => {
    recordRecent(rendered);
    setRecents(loadRecents());
    onSelect(rendered);
  };

  const handleSetTone = (idx: number) => {
    setSkinTone(idx);
    safeSetStorage(SKIN_TONE_KEY, String(idx));
  };

  return (
    <div
      className={`${
        compact ? 'w-72' : 'w-80 sm:w-[340px]'
      } rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden flex flex-col`}
    >
      {/* Top Search & Skin Tone Bar */}
      <div className="p-2.5 border-b border-[var(--border-hairline)] space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search emojis or :shortcode:"
              autoFocus
              className="w-full h-8 pl-8 pr-2.5 rounded-xl bg-[var(--surface-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close emoji picker"
            className="w-8 h-8 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 6 Skin Tone Swatches */}
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[10.5px] font-medium text-[var(--text-muted)]">Skin tone</span>
          <div className="flex items-center gap-1.5">
            {SKIN_TONES.map((tone) => (
              <button
                key={tone.id}
                type="button"
                title={tone.label}
                aria-label={`Skin tone: ${tone.label}`}
                onClick={() => handleSetTone(tone.id)}
                className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                  skinTone === tone.id
                    ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--surface-elevated)] scale-110'
                    : 'hover:scale-110'
                }`}
                style={{ backgroundColor: tone.swatch }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Category Tabs */}
      {!query.trim() && (
        <div className="px-2 py-1.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-0.5 bg-[var(--surface-subtle)]/50">
          <button
            type="button"
            title="Recently used"
            aria-label="Recently used emojis"
            onClick={() => setActiveCat('recents')}
            className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm cursor-pointer transition-colors ${
              activeCat === 'recents'
                ? 'bg-[var(--surface-elevated)] text-[var(--accent-text)] shadow-xs'
                : 'text-[var(--text-muted)] hover:bg-[var(--surface-subtle)]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
          </button>
          {EMOJI_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              title={cat.label}
              aria-label={cat.label}
              onClick={() => setActiveCat(cat.id)}
              className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm cursor-pointer transition-colors ${
                activeCat === cat.id
                  ? 'bg-[var(--surface-elevated)] shadow-xs'
                  : 'opacity-70 hover:opacity-100 hover:bg-[var(--surface-subtle)]'
              }`}
            >
              {cat.icon}
            </button>
          ))}
        </div>
      )}

      {/* Emoji Grid */}
      <div className={`${compact ? 'h-48' : 'h-60'} overflow-y-auto chat-scroll p-2`}>
        {filteredItems.length === 0 ? (
          <p className="text-center py-8 text-xs text-[var(--text-muted)]">
            No emojis matched &ldquo;{query}&rdquo;
          </p>
        ) : (
          <div className="grid grid-cols-8 gap-1">
            {filteredItems.map((item) => (
              <button
                key={item.key}
                type="button"
                title={item.title}
                onClick={() => handlePick(item.rendered)}
                className="w-8 h-8 rounded-lg text-lg flex items-center justify-center hover:bg-[var(--surface-subtle)] hover:scale-110 transition-transform cursor-pointer"
              >
                {item.rendered}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
