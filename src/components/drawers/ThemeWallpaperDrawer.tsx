import { useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  ImagePlus,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext';
import {
  buildWallpaperSvgDataUrl,
  PATTERN_WALLPAPERS,
  SOLID_WALLPAPERS,
  THEME_PALETTES,
} from '../../data/themesAndWallpapers';
import { compressImageFile } from '../../lib/media';

interface ThemeWallpaperDrawerProps {
  targetChatId: string | null;
  targetChatTitle?: string | null;
  onClose: () => void;
}

export function ThemeWallpaperDrawer({
  targetChatId,
  targetChatTitle,
  onClose,
}: ThemeWallpaperDrawerProps) {
  const {
    themeId,
    isDarkTheme,
    setThemeId,
    getEffectiveWallpaper,
    hasCustomWallpaperForChat,
    updateWallpaper,
    resetWallpaper,
  } = useAppearance();

  const [scope, setScope] = useState<'chat' | 'global'>(targetChatId ? 'chat' : 'global');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const effectiveTargetId = scope === 'chat' && targetChatId ? targetChatId : null;
  const wallpaper = getEffectiveWallpaper(effectiveTargetId);
  const patternSvg = buildWallpaperSvgDataUrl(
    wallpaper.pattern,
    isDarkTheme ? '#E2E8F0' : '#0F172A',
  );
  const chatHasOverride = hasCustomWallpaperForChat(targetChatId);

  const handleUploadImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const compressed = await compressImageFile(file);
      updateWallpaper({ customImageUrl: compressed.dataUrl }, effectiveTargetId);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to load wallpaper image.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex justify-end">
      <div className="flex-1" onClick={onClose} />
      <aside
        aria-label="Themes and chat wallpapers"
        className="w-full max-w-md h-full bg-[var(--surface-elevated)] border-l border-[var(--border-hairline)] shadow-2xl flex flex-col"
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleUploadImage(e)}
          className="hidden"
        />

        <header className="h-[60px] px-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Palette className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <h2 className="font-display font-semibold text-base text-[var(--text-primary)] truncate">
              Themes &amp; Wallpapers
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close themes and wallpapers"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto chat-scroll p-5 space-y-6">
          {/* Live Chat Wallpaper Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                Live Preview
              </p>
              {targetChatId && scope === 'chat' && (
                <span className="text-[11px] text-[var(--accent-text)] font-medium truncate max-w-[200px]">
                  {targetChatTitle || 'Selected chat'}
                </span>
              )}
            </div>
            <div
              className="relative h-36 rounded-2xl border border-[var(--border-hairline)] overflow-hidden p-3.5 flex flex-col justify-between"
              style={{
                backgroundColor: wallpaper.color || 'var(--chat-wallpaper-base)',
              }}
            >
              {wallpaper.customImageUrl && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-cover bg-center"
                  style={{
                    backgroundImage: `url(${wallpaper.customImageUrl})`,
                    filter: `brightness(${wallpaper.brightness})`,
                  }}
                />
              )}
              {!wallpaper.customImageUrl && wallpaper.brightness !== 1 && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{
                    backgroundColor:
                      wallpaper.brightness < 1
                        ? `rgba(0, 0, 0, ${Math.min(0.65, (1 - wallpaper.brightness) * 1.1)})`
                        : `rgba(255, 255, 255, ${Math.min(0.45, (wallpaper.brightness - 1) * 1.2)})`,
                  }}
                />
              )}
              {patternSvg && !wallpaper.customImageUrl && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{
                    backgroundImage: patternSvg,
                    backgroundRepeat: 'repeat',
                    opacity: wallpaper.doodleOpacity,
                  }}
                />
              )}

              <div className="relative z-10 self-start max-w-[78%] px-3 py-2 rounded-2xl rounded-tl-sm bg-[var(--bubble-received)] text-[var(--text-primary)] shadow-xs text-xs">
                Hey! How does this wallpaper look?
              </div>
              <div className="relative z-10 self-end max-w-[78%] px-3 py-2 rounded-2xl rounded-tr-sm bg-[var(--bubble-sent)] text-[var(--bubble-sent-text)] shadow-xs text-xs flex items-center gap-1.5">
                <span>Super clean and easy to read!</span>
                <Check className="w-3.5 h-3.5 opacity-80 shrink-0" />
              </div>
            </div>
          </div>

          {/* 5 Preset App Themes */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              App Theme
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {THEME_PALETTES.map((palette) => {
                const selected = themeId === palette.id;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    onClick={() => setThemeId(palette.id)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--surface-selected)] ring-1 ring-[var(--accent)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:border-[var(--accent)]/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-9 h-9 rounded-lg border border-black/10 dark:border-white/10 overflow-hidden grid grid-cols-2 shrink-0"
                        style={{ backgroundColor: palette.previewBg }}
                      >
                        <div style={{ backgroundColor: palette.previewSidebar }} />
                        <div className="flex flex-col justify-between p-1">
                          <span
                            className="h-1.5 w-3 rounded-full self-start"
                            style={{ backgroundColor: palette.previewRecv }}
                          />
                          <span
                            className="h-1.5 w-3 rounded-full self-end"
                            style={{ backgroundColor: palette.previewSent }}
                          />
                        </div>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {palette.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {palette.subtitle}
                        </p>
                      </div>
                    </div>
                    {selected && <Check className="w-4 h-4 text-[var(--accent-text)] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scope selector when a chat is currently open */}
          {targetChatId && (
            <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
              <p className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                Wallpaper Applies To
              </p>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--surface-subtle)]">
                <button
                  type="button"
                  onClick={() => setScope('chat')}
                  className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer truncate ${
                    scope === 'chat'
                      ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  This chat only
                </button>
                <button
                  type="button"
                  onClick={() => setScope('global')}
                  className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    scope === 'global'
                      ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  All chats (Default)
                </button>
              </div>
              {scope === 'chat' && chatHasOverride && (
                <p className="text-[11px] text-[var(--accent-text)]">
                  Custom wallpaper active for {targetChatTitle || 'this chat'}.
                </p>
              )}
            </div>
          )}

          {/* Solid Wallpaper Colors */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              Solid Background Colors
            </p>
            <div className="grid grid-cols-5 gap-2.5">
              {SOLID_WALLPAPERS.map((preset) => {
                const selected =
                  !wallpaper.customImageUrl && wallpaper.color === preset.color;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.name}
                    aria-label={preset.name}
                    onClick={() =>
                      updateWallpaper(
                        { color: preset.color, customImageUrl: '' },
                        effectiveTargetId,
                      )
                    }
                    className={`h-11 rounded-xl border flex items-center justify-center transition-transform hover:scale-105 cursor-pointer ${
                      selected
                        ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]'
                        : 'border-[var(--border-hairline)]'
                    }`}
                    style={{
                      backgroundColor: preset.color || 'var(--chat-wallpaper-base)',
                    }}
                  >
                    {selected ? (
                      <Check
                        className={`w-4 h-4 ${
                          preset.isDark || (preset.color === '' && isDarkTheme)
                            ? 'text-white'
                            : 'text-[var(--accent)]'
                        }`}
                      />
                    ) : preset.id === 'theme-default' ? (
                      <Sparkles className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Patterns */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              Background Pattern
            </p>
            <div className="grid grid-cols-2 gap-2">
              {PATTERN_WALLPAPERS.map((pat) => {
                const selected = !wallpaper.customImageUrl && wallpaper.pattern === pat.id;
                return (
                  <button
                    key={pat.id}
                    type="button"
                    onClick={() =>
                      updateWallpaper({ pattern: pat.id, customImageUrl: '' }, effectiveTargetId)
                    }
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--surface-selected)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:border-[var(--accent)]/40'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--text-primary)]">{pat.name}</p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {pat.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Image Upload */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              Custom Photo Wallpaper
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex-1 h-10 px-3 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] flex items-center justify-center gap-2 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4 text-[var(--accent-text)]" />
                Choose Photo from Device
              </button>
              {wallpaper.customImageUrl && (
                <button
                  type="button"
                  onClick={() => updateWallpaper({ customImageUrl: '' }, effectiveTargetId)}
                  aria-label="Remove custom wallpaper image"
                  className="h-10 px-3 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Remove
                </button>
              )}
            </div>
            {uploadError && <p className="text-xs text-red-500">{uploadError}</p>}
          </div>

          {/* Sliders */}
          <div className="space-y-4 pt-2 border-t border-[var(--border-hairline)]">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-[var(--text-secondary)]">
                  Wallpaper brightness
                </span>
                <span className="font-mono-tabular text-[var(--text-muted)]">
                  {Math.round(wallpaper.brightness * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.55}
                max={1.2}
                step={0.05}
                value={wallpaper.brightness}
                onChange={(e) =>
                  updateWallpaper(
                    { brightness: parseFloat(e.target.value) },
                    effectiveTargetId,
                  )
                }
                className="w-full accent-[var(--accent)] cursor-pointer"
              />
            </div>

            {!wallpaper.customImageUrl && wallpaper.pattern !== 'none' && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Pattern visibility
                  </span>
                  <span className="font-mono-tabular text-[var(--text-muted)]">
                    {Math.round(wallpaper.doodleOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.04}
                  max={0.45}
                  step={0.02}
                  value={wallpaper.doodleOpacity}
                  onChange={(e) =>
                    updateWallpaper(
                      { doodleOpacity: parseFloat(e.target.value) },
                      effectiveTargetId,
                    )
                  }
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* Reset */}
          <button
            type="button"
            onClick={() => resetWallpaper(effectiveTargetId)}
            className="w-full h-10 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/5 dark:hover:bg-white/10 text-xs font-medium text-[var(--text-secondary)] flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {effectiveTargetId ? 'Use global wallpaper for this chat' : 'Reset to default wallpaper'}
          </button>
        </div>
      </aside>
    </div>
  );
}
