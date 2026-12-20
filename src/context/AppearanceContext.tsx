import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  THEME_PALETTES,
  type AppThemeId,
  type WallpaperPatternId,
} from '../data/themesAndWallpapers';
import { safeGetStorage, safeSetStorage } from '../lib/safeStorage';
import { updateThemePreference } from '../services/chatService';
import { useAuth } from './AuthContext';

export interface WallpaperConfig {
  color: string; // '' = theme default
  pattern: WallpaperPatternId;
  customImageUrl: string; // dataUrl or ''
  doodleOpacity: number; // 0.05 .. 0.45
  brightness: number; // 0.5 .. 1.25
}

export interface LocalStatusUpdate {
  id: string;
  authorName: string;
  authorPhotoURL: string;
  text: string;
  bgColor: string;
  imageUrl?: string;
  createdAt: number;
}

const DEFAULT_WALLPAPER: WallpaperConfig = {
  color: '',
  pattern: 'doodle',
  customImageUrl: '',
  doodleOpacity: 0.14,
  brightness: 1,
};

interface AppearanceState {
  themeId: AppThemeId;
  globalWallpaper: WallpaperConfig;
  chatWallpapers: Record<string, WallpaperConfig>;
  favorites: string[];
  clearedAt: Record<string, number>;
  myStatuses: LocalStatusUpdate[];
}

interface AppearanceContextValue {
  themeId: AppThemeId;
  isDarkTheme: boolean;
  setThemeId: (id: AppThemeId) => void;
  toggleLightDark: () => void;
  globalWallpaper: WallpaperConfig;
  getEffectiveWallpaper: (chatId: string | null) => WallpaperConfig;
  hasCustomWallpaperForChat: (chatId: string | null) => boolean;
  updateWallpaper: (
    updates: Partial<WallpaperConfig>,
    targetChatId?: string | null,
  ) => void;
  resetWallpaper: (targetChatId?: string | null) => void;
  favorites: string[];
  isFavoriteChat: (chatId: string) => boolean;
  toggleFavoriteChat: (chatId: string) => void;
  getClearedAt: (chatId: string) => number;
  clearChatHistoryLocally: (chatId: string) => void;
  myStatuses: LocalStatusUpdate[];
  addStatusUpdate: (status: Omit<LocalStatusUpdate, 'id' | 'createdAt'>) => void;
  deleteStatusUpdate: (statusId: string) => void;
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

const STORAGE_KEY_PREFIX = 'fortran_appearance_v2_';

function loadInitialState(uid: string | null): AppearanceState {
  const legacyTheme = safeGetStorage('fortran_theme');
  const defaultTheme: AppThemeId = legacyTheme === 'dark' ? 'dark' : 'light';

  const key = `${STORAGE_KEY_PREFIX}${uid ?? 'guest'}`;
  const raw = safeGetStorage(key);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<AppearanceState>;
      const validTheme = THEME_PALETTES.some((t) => t.id === parsed.themeId)
        ? (parsed.themeId as AppThemeId)
        : defaultTheme;
      return {
        themeId: validTheme,
        globalWallpaper: {
          ...DEFAULT_WALLPAPER,
          ...(parsed.globalWallpaper ?? {}),
        },
        chatWallpapers: parsed.chatWallpapers ?? {},
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
        clearedAt: parsed.clearedAt ?? {},
        myStatuses: Array.isArray(parsed.myStatuses) ? parsed.myStatuses : [],
      };
    } catch {
      // fall through
    }
  }

  return {
    themeId: defaultTheme,
    globalWallpaper: DEFAULT_WALLPAPER,
    chatWallpapers: {},
    favorites: [],
    clearedAt: {},
    myStatuses: [],
  };
}

function applyThemeAttributes(themeId: AppThemeId) {
  const root = document.documentElement;
  const palette = THEME_PALETTES.find((t) => t.id === themeId) ?? THEME_PALETTES[0];
  root.setAttribute('data-theme', themeId);
  if (palette.isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  safeSetStorage('fortran_theme', palette.isDark ? 'dark' : 'light');
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { user, theme: authTheme } = useAuth();
  const uid = user?.uid ?? null;

  const [state, setState] = useState<AppearanceState>(() => loadInitialState(uid));

  useEffect(() => {
    setState(loadInitialState(uid));
  }, [uid]);

  // Keep synced when AuthContext receives a stored light/dark preference on first login
  useEffect(() => {
    setState((prev) => {
      const currentPalette = THEME_PALETTES.find((t) => t.id === prev.themeId);
      if (authTheme === 'dark' && currentPalette && !currentPalette.isDark) {
        return { ...prev, themeId: 'dark' };
      }
      return prev;
    });
  }, [authTheme]);

  useEffect(() => {
    applyThemeAttributes(state.themeId);
    const key = `${STORAGE_KEY_PREFIX}${uid ?? 'guest'}`;
    try {
      safeSetStorage(key, JSON.stringify(state));
    } catch {
      // Strip oversized custom wallpaper images if quota is tight
      const lean: AppearanceState = {
        ...state,
        globalWallpaper: {
          ...state.globalWallpaper,
          customImageUrl:
            state.globalWallpaper.customImageUrl.length < 350_000
              ? state.globalWallpaper.customImageUrl
              : '',
        },
        chatWallpapers: {},
      };
      safeSetStorage(key, JSON.stringify(lean));
    }
  }, [state, uid]);

  const setThemeId = useCallback(
    (id: AppThemeId) => {
      setState((prev) => ({ ...prev, themeId: id }));
      const palette = THEME_PALETTES.find((t) => t.id === id);
      if (uid && palette) {
        void updateThemePreference(uid, palette.isDark ? 'dark' : 'light');
      }
    },
    [uid],
  );

  const isDarkTheme = useMemo(() => {
    const palette = THEME_PALETTES.find((t) => t.id === state.themeId);
    return Boolean(palette?.isDark);
  }, [state.themeId]);

  const toggleLightDark = useCallback(() => {
    setThemeId(isDarkTheme ? 'light' : 'dark');
  }, [isDarkTheme, setThemeId]);

  const getEffectiveWallpaper = useCallback(
    (chatId: string | null): WallpaperConfig => {
      if (chatId && state.chatWallpapers[chatId]) {
        return { ...DEFAULT_WALLPAPER, ...state.chatWallpapers[chatId] };
      }
      return { ...DEFAULT_WALLPAPER, ...state.globalWallpaper };
    },
    [state.chatWallpapers, state.globalWallpaper],
  );

  const hasCustomWallpaperForChat = useCallback(
    (chatId: string | null) => Boolean(chatId && state.chatWallpapers[chatId]),
    [state.chatWallpapers],
  );

  const updateWallpaper = useCallback(
    (updates: Partial<WallpaperConfig>, targetChatId?: string | null) => {
      setState((prev) => {
        if (targetChatId) {
          const base = prev.chatWallpapers[targetChatId] ?? prev.globalWallpaper;
          return {
            ...prev,
            chatWallpapers: {
              ...prev.chatWallpapers,
              [targetChatId]: { ...base, ...updates },
            },
          };
        }
        return {
          ...prev,
          globalWallpaper: { ...prev.globalWallpaper, ...updates },
        };
      });
    },
    [],
  );

  const resetWallpaper = useCallback((targetChatId?: string | null) => {
    setState((prev) => {
      if (targetChatId) {
        const nextMap = { ...prev.chatWallpapers };
        delete nextMap[targetChatId];
        return { ...prev, chatWallpapers: nextMap };
      }
      return { ...prev, globalWallpaper: DEFAULT_WALLPAPER };
    });
  }, []);

  const isFavoriteChat = useCallback(
    (chatId: string) => state.favorites.includes(chatId),
    [state.favorites],
  );

  const toggleFavoriteChat = useCallback((chatId: string) => {
    setState((prev) => {
      const exists = prev.favorites.includes(chatId);
      return {
        ...prev,
        favorites: exists
          ? prev.favorites.filter((id) => id !== chatId)
          : [...prev.favorites, chatId],
      };
    });
  }, []);

  const getClearedAt = useCallback(
    (chatId: string) => state.clearedAt[chatId] ?? 0,
    [state.clearedAt],
  );

  const clearChatHistoryLocally = useCallback((chatId: string) => {
    setState((prev) => ({
      ...prev,
      clearedAt: {
        ...prev.clearedAt,
        [chatId]: Date.now(),
      },
    }));
  }, []);

  const addStatusUpdate = useCallback(
    (status: Omit<LocalStatusUpdate, 'id' | 'createdAt'>) => {
      const nextItem: LocalStatusUpdate = {
        ...status,
        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
      };
      setState((prev) => ({
        ...prev,
        myStatuses: [nextItem, ...prev.myStatuses].slice(0, 12),
      }));
    },
    [],
  );

  const deleteStatusUpdate = useCallback((statusId: string) => {
    setState((prev) => ({
      ...prev,
      myStatuses: prev.myStatuses.filter((s) => s.id !== statusId),
    }));
  }, []);

  return (
    <AppearanceContext.Provider
      value={{
        themeId: state.themeId,
        isDarkTheme,
        setThemeId,
        toggleLightDark,
        globalWallpaper: state.globalWallpaper,
        getEffectiveWallpaper,
        hasCustomWallpaperForChat,
        updateWallpaper,
        resetWallpaper,
        favorites: state.favorites,
        isFavoriteChat,
        toggleFavoriteChat,
        getClearedAt,
        clearChatHistoryLocally,
        myStatuses: state.myStatuses,
        addStatusUpdate,
        deleteStatusUpdate,
      }}
    >
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance(): AppearanceContextValue {
  const ctx = useContext(AppearanceContext);
  if (!ctx) {
    throw new Error('useAppearance must be used inside AppearanceProvider');
  }
  return ctx;
}
