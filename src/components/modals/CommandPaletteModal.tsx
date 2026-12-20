import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  MessageSquarePlus,
  Moon,
  Palette,
  Search,
  Sparkles,
  Star,
  Sun,
  UsersRound,
  X,
} from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext';
import type { InboxItem } from '../../types/chat';
import { Avatar } from '../Avatar';

interface CommandPaletteModalProps {
  items: InboxItem[];
  focusMode: boolean;
  onClose: () => void;
  onSelectChat: (chatId: string) => void;
  onOpenAi: () => void;
  onOpenNewChat: () => void;
  onOpenNewGroup: () => void;
  onOpenStarred: () => void;
  onOpenAppearance: () => void;
  onToggleFocusMode: () => void;
}

interface PaletteEntry {
  id: string;
  label: string;
  sublabel: string;
  kind: 'ai' | 'action' | 'chat';
  chat?: InboxItem;
  run: () => void;
}

export function CommandPaletteModal({
  items,
  focusMode,
  onClose,
  onSelectChat,
  onOpenAi,
  onOpenNewChat,
  onOpenNewGroup,
  onOpenStarred,
  onOpenAppearance,
  onToggleFocusMode,
}: CommandPaletteModalProps) {
  const { isDarkTheme, toggleLightDark } = useAppearance();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();

    const quickActions: PaletteEntry[] = [
      {
        id: 'ai',
        label: 'Open FortTran AI',
        sublabel: 'Assistant · Chat, create images, transcribe voice',
        kind: 'ai',
        run: () => {
          onOpenAi();
          onClose();
        },
      },
      {
        id: 'new_chat',
        label: 'New Chat',
        sublabel: 'Find someone by phone number or @handle',
        kind: 'action',
        run: () => {
          onOpenNewChat();
          onClose();
        },
      },
      {
        id: 'new_group',
        label: 'New Group Room',
        sublabel: 'Create a group with live polls',
        kind: 'action',
        run: () => {
          onOpenNewGroup();
          onClose();
        },
      },
      {
        id: 'appearance',
        label: 'Themes & Chat Wallpapers',
        sublabel: 'Pick theme palettes, solid colors, patterns, or custom photo',
        kind: 'action',
        run: () => {
          onClose();
          onOpenAppearance();
        },
      },
      {
        id: 'focus',
        label: focusMode ? 'Exit Focus Mode' : 'Enter Focus Mode',
        sublabel: 'Collapse sidebar for distraction-free messaging',
        kind: 'action',
        run: () => {
          onToggleFocusMode();
          onClose();
        },
      },
      {
        id: 'starred',
        label: 'Starred Messages',
        sublabel: 'View saved highlights in current chat',
        kind: 'action',
        run: () => {
          onOpenStarred();
          onClose();
        },
      },
      {
        id: 'theme',
        label: isDarkTheme ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        sublabel: 'Quick appearance toggle',
        kind: 'action',
        run: () => {
          toggleLightDark();
          onClose();
        },
      },
    ];

    const chatEntries: PaletteEntry[] = items
      .filter((item) => !item.isArchived)
      .map((item) => ({
        id: `chat_${item.chatId}`,
        label: item.title,
        sublabel: item.lastMessageText || 'Open conversation',
        kind: 'chat',
        chat: item,
        run: () => {
          onSelectChat(item.chatId);
          onClose();
        },
      }));

    const combined = [...quickActions, ...chatEntries];
    if (!q) return combined.slice(0, 10);

    return combined
      .filter(
        (entry) =>
          entry.label.toLowerCase().includes(q) ||
          entry.sublabel.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [
    items,
    query,
    focusMode,
    isDarkTheme,
    onOpenAi,
    onOpenNewChat,
    onOpenNewGroup,
    onOpenAppearance,
    onOpenStarred,
    onToggleFocusMode,
    toggleLightDark,
    onSelectChat,
    onClose,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-start justify-center pt-[12vh] p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Quick command palette"
        className="w-full max-w-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center gap-3">
          <Search className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((i) => (entries.length ? (i + 1) % entries.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((i) =>
                  entries.length ? (i - 1 + entries.length) % entries.length : 0,
                );
              } else if (e.key === 'Enter' && entries[selectedIndex]) {
                e.preventDefault();
                entries[selectedIndex].run();
              }
            }}
            placeholder="Jump to a chat, wallpaper, FortTran AI, or action..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <span className="hidden sm:inline text-[11px] font-mono-tabular px-2 py-0.5 rounded-md bg-[var(--surface-subtle)] text-[var(--text-muted)]">
            ESC
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick switcher"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[52vh] overflow-y-auto chat-scroll p-2 space-y-0.5">
          {entries.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              No matching chats or commands.
            </p>
          ) : (
            entries.map((entry, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={entry.run}
                  className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    active ? 'bg-[var(--surface-selected)]' : 'hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {entry.kind === 'chat' && entry.chat ? (
                    <Avatar
                      name={entry.chat.title}
                      photoURL={entry.chat.photoURL}
                      type={entry.chat.type}
                      size="sm"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
                      {entry.id === 'ai' ? (
                        <Sparkles className="w-4 h-4" />
                      ) : entry.id === 'new_chat' ? (
                        <MessageSquarePlus className="w-4 h-4" />
                      ) : entry.id === 'new_group' ? (
                        <UsersRound className="w-4 h-4" />
                      ) : entry.id === 'appearance' ? (
                        <Palette className="w-4 h-4" />
                      ) : entry.id === 'focus' ? (
                        <Maximize2 className="w-4 h-4" />
                      ) : entry.id === 'starred' ? (
                        <Star className="w-4 h-4" />
                      ) : isDarkTheme ? (
                        <Sun className="w-4 h-4" />
                      ) : (
                        <Moon className="w-4 h-4" />
                      )}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {entry.label}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {entry.sublabel}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
