export type AppThemeId = 'light' | 'dark' | 'midnight' | 'amoled' | 'forest';

export type WallpaperPatternId = 'none' | 'doodle' | 'geometric' | 'waves' | 'dots';

export interface ThemePalette {
  id: AppThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  previewBg: string;
  previewSidebar: string;
  previewSent: string;
  previewRecv: string;
  previewAccent: string;
}

export interface SolidWallpaperPreset {
  id: string;
  name: string;
  color: string;
  isDark: boolean;
}

export interface PatternWallpaperPreset {
  id: WallpaperPatternId;
  name: string;
  description: string;
}

export const THEME_PALETTES: ThemePalette[] = [
  {
    id: 'light',
    name: 'Warm Alabaster',
    subtitle: 'Stone parchment & terracotta',
    isDark: false,
    previewBg: '#FAF9F5',
    previewSidebar: '#F3F1EC',
    previewSent: '#E8E3D9',
    previewRecv: '#FFFFFF',
    previewAccent: '#D97757',
  },
  {
    id: 'dark',
    name: 'Warm Espresso',
    subtitle: 'Charcoal espresso & bronze',
    isDark: true,
    previewBg: '#191817',
    previewSidebar: '#22201E',
    previewSent: '#3A302A',
    previewRecv: '#2B2926',
    previewAccent: '#E08A6B',
  },
  {
    id: 'midnight',
    name: 'Midnight Blue',
    subtitle: 'Deep ocean navy',
    isDark: true,
    previewBg: '#071020',
    previewSidebar: '#0A1526',
    previewSent: '#1D4ED8',
    previewRecv: '#11223B',
    previewAccent: '#2563EB',
  },
  {
    id: 'amoled',
    name: 'AMOLED Black',
    subtitle: 'Pure pitch OLED',
    isDark: true,
    previewBg: '#000000',
    previewSidebar: '#070709',
    previewSent: '#1E40AF',
    previewRecv: '#14161D',
    previewAccent: '#3B82F6',
  },
  {
    id: 'forest',
    name: 'Emerald Forest',
    subtitle: 'Botanical deep tone',
    isDark: true,
    previewBg: '#081613',
    previewSidebar: '#0B1D18',
    previewSent: '#065F46',
    previewRecv: '#122B24',
    previewAccent: '#059669',
  },
];

// 10 solid pastel & dark colors
export const SOLID_WALLPAPERS: SolidWallpaperPreset[] = [
  { id: 'theme-default', name: 'Theme Match', color: '', isDark: false },
  { id: 'warm-sand', name: 'Warm Sand', color: '#EFEAE2', isDark: false },
  { id: 'sky-mist', name: 'Sky Mist', color: '#E8F0FE', isDark: false },
  { id: 'lavender-cloud', name: 'Lavender Cloud', color: '#EEEAF8', isDark: false },
  { id: 'blush-linen', name: 'Blush Linen', color: '#F6EBEB', isDark: false },
  { id: 'mint-frost', name: 'Soft Frost', color: '#E7F3F0', isDark: false },
  { id: 'deep-slate', name: 'Slate Dusk', color: '#131A26', isDark: true },
  { id: 'navy-ink', name: 'Navy Ink', color: '#0A1628', isDark: true },
  { id: 'plum-night', name: 'Plum Night', color: '#181124', isDark: true },
  { id: 'charcoal-pitch', name: 'Pitch Black', color: '#08090C', isDark: true },
];

// 4 subtle SVG doodle & architectural patterns (+ None)
export const PATTERN_WALLPAPERS: PatternWallpaperPreset[] = [
  { id: 'doodle', name: 'Classic Chat Icons', description: 'Crisp messaging icons' },
  { id: 'geometric', name: 'Geometric Tiles', description: 'Minimal diagonal lattice' },
  { id: 'waves', name: 'Calm Waves', description: 'Gentle flowing lines' },
  { id: 'dots', name: 'Micro Grid', description: 'Clean architectural dots' },
  { id: 'none', name: 'Solid Only', description: 'Zero background pattern' },
];

export function buildWallpaperSvgDataUrl(
  pattern: WallpaperPatternId,
  strokeHex: string,
): string | null {
  const encodedColor = encodeURIComponent(strokeHex);

  if (pattern === 'none') return null;

  if (pattern === 'dots') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><circle cx='12' cy='12' r='1.3' fill='${encodedColor}'/></svg>`;
    return `url("data:image/svg+xml,${svg}")`;
  }

  if (pattern === 'waves') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='80' height='40' viewBox='0 0 80 40'><path d='M0 20 Q 20 8 40 20 T 80 20' fill='none' stroke='${encodedColor}' stroke-width='1.2'/><path d='M0 36 Q 20 24 40 36 T 80 36' fill='none' stroke='${encodedColor}' stroke-width='1'/></svg>`;
    return `url("data:image/svg+xml,${svg}")`;
  }

  if (pattern === 'geometric') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48' viewBox='0 0 48 48'><path d='M24 4 L44 24 L24 44 L4 24 Z' fill='none' stroke='${encodedColor}' stroke-width='1'/><circle cx='24' cy='24' r='2.5' fill='none' stroke='${encodedColor}' stroke-width='1'/></svg>`;
    return `url("data:image/svg+xml,${svg}")`;
  }

  // Classic chat icons doodle pattern
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120' fill='none' stroke='${encodedColor}' stroke-width='1.35' stroke-linecap='round' stroke-linejoin='round'><path d='M16 18h18a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H24l-6 5v-5h-2a4 4 0 0 1-4-4V22a4 4 0 0 1 4-4z'/><circle cx='86' cy='24' r='7'/><path d='M86 14v2m0 16v2m-10-10h2m16 0h2'/><path d='M72 74c3-5 11-5 14 0s-7 13-7 13-10-8-7-13z'/><path d='M22 86l5-11 11-5-5 11-11 5z'/><path d='M52 50c0-3 2.5-5.5 5.5-5.5S63 47 63 50v6a5.5 5.5 0 0 1-11 0v-6z'/><path d='M48 56a9.5 9.5 0 0 0 19 0M57.5 65.5v4'/></svg>`;
  return `url("data:image/svg+xml,${svg}")`;
}

export const COUNTRY_CODES = [
  { code: '+234', label: 'Nigeria (+234)', flag: 'NG' },
  { code: '+1', label: 'US / Canada (+1)', flag: 'US' },
  { code: '+44', label: 'United Kingdom (+44)', flag: 'GB' },
  { code: '+233', label: 'Ghana (+233)', flag: 'GH' },
  { code: '+254', label: 'Kenya (+254)', flag: 'KE' },
  { code: '+27', label: 'South Africa (+27)', flag: 'ZA' },
  { code: '+91', label: 'India (+91)', flag: 'IN' },
  { code: '+49', label: 'Germany (+49)', flag: 'DE' },
  { code: '+33', label: 'France (+33)', flag: 'FR' },
  { code: '+61', label: 'Australia (+61)', flag: 'AU' },
  { code: '+81', label: 'Japan (+81)', flag: 'JP' },
  { code: '+55', label: 'Brazil (+55)', flag: 'BR' },
  { code: '+971', label: 'UAE (+971)', flag: 'AE' },
  { code: '+65', label: 'Singapore (+65)', flag: 'SG' },
];

export const EMOJI_PALETTE = [
  '😀', '😂', '🥹', '😍', '🤩', '😎', '🤔', '🙌',
  '👍', '👏', '❤️', '🔥', '✨', '🎉', '🙏', '👀',
  '💯', '✅', '🚀', '☕', '📌', '📝', '👋', '🤝',
  '🥳', '😅', '🤗', '🫶', '⚡', '🌍', '🎵', '📸',
];

export const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '🙏', '👍'];
