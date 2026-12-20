import type { InboxFilter } from '../../types/chat';

interface FilterPillsProps {
  filter: InboxFilter;
  onChangeFilter: (filter: InboxFilter) => void;
  counts?: {
    unread: number;
    favorites: number;
    groups: number;
  };
}

const FILTER_OPTIONS: { id: Exclude<InboxFilter, 'archived'>; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'groups', label: 'Groups' },
];

export function FilterPills({ filter, onChangeFilter, counts }: FilterPillsProps) {
  if (filter === 'archived') return null;

  return (
    <div
      className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
      role="tablist"
      aria-label="Filter conversations"
    >
      {FILTER_OPTIONS.map((tab) => {
        const active = filter === tab.id;
        const badgeCount =
          tab.id === 'unread'
            ? counts?.unread ?? 0
            : tab.id === 'favorites'
              ? counts?.favorites ?? 0
              : tab.id === 'groups'
                ? counts?.groups ?? 0
                : 0;

        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChangeFilter(tab.id)}
            className={`px-2 py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              active
                ? 'bg-[var(--surface-elevated)] text-[var(--accent-text)] font-semibold shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span>{tab.label}</span>
            {badgeCount > 0 && (
              <span
                className={`text-[10px] font-mono-tabular ${
                  active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {badgeCount > 99 ? '99+' : badgeCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
