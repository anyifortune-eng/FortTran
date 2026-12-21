import { FolderPlus } from 'lucide-react';
import type { ChatFolder } from '../../lib/deviceStore';
import type { InboxFilter } from '../../types/chat';

interface FilterPillsProps {
  filter: InboxFilter;
  onChangeFilter: (filter: InboxFilter) => void;
  counts?: {
    unread: number;
    favorites: number;
    groups: number;
  };
  folders?: ChatFolder[];
  folderUnread?: Record<string, number>;
  onManageFolders?: () => void;
}

const FILTER_OPTIONS: { id: InboxFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'groups', label: 'Groups' },
];

export function FilterPills({
  filter,
  onChangeFilter,
  counts,
  folders = [],
  folderUnread = {},
  onManageFolders,
}: FilterPillsProps) {
  if (filter === 'archived' || filter === 'requests') return null;

  const tabs: { id: InboxFilter; label: string; badge: number }[] = [
    ...FILTER_OPTIONS.map((t) => ({
      ...t,
      badge:
        t.id === 'unread'
          ? counts?.unread ?? 0
          : t.id === 'favorites'
            ? counts?.favorites ?? 0
            : t.id === 'groups'
              ? counts?.groups ?? 0
              : 0,
    })),
    ...folders.map((f) => ({
      id: `folder:${f.id}` as InboxFilter,
      label: f.name,
      badge: folderUnread[f.id] ?? 0,
    })),
  ];

  return (
    <div
      className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] overflow-x-auto no-scrollbar"
      role="tablist"
      aria-label="Filter conversations"
    >
      {tabs.map((tab) => {
        const active = filter === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChangeFilter(tab.id)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              active
                ? 'bg-[var(--surface-elevated)] text-[var(--accent-text)] font-semibold shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="max-w-[110px] truncate">{tab.label}</span>
            {tab.badge > 0 && (
              <span
                className={`text-[10px] font-mono-tabular ${
                  active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {tab.badge > 99 ? '99+' : tab.badge}
              </span>
            )}
          </button>
        );
      })}
      {onManageFolders && (
        <button
          type="button"
          onClick={onManageFolders}
          aria-label="Create or edit chat folders"
          title="Chat folders"
          className="ml-auto px-2 py-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-text)] shrink-0 cursor-pointer"
        >
          <FolderPlus className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
