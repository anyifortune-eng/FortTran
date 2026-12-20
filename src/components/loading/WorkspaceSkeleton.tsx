import { Lock, Search } from 'lucide-react';
import { FortTranLogo } from '../common/FortTranLogo';

interface WorkspaceSkeletonProps {
  brandName?: string;
}

const SKELETON_ROWS = [
  { titleW: 'w-32', subW: 'w-48', timeW: 'w-10' },
  { titleW: 'w-40', subW: 'w-40', timeW: 'w-12' },
  { titleW: 'w-28', subW: 'w-52', timeW: 'w-9' },
  { titleW: 'w-36', subW: 'w-44', timeW: 'w-11' },
  { titleW: 'w-24', subW: 'w-48', timeW: 'w-10' },
  { titleW: 'w-44', subW: 'w-36', timeW: 'w-12' },
  { titleW: 'w-32', subW: 'w-44', timeW: 'w-9' },
];

export function WorkspaceSkeleton({ brandName = 'FortTran' }: WorkspaceSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={`Syncing ${brandName} chats`}
      className="h-dvh w-screen overflow-hidden flex flex-col md:flex-row bg-[var(--bg-primary)] text-[var(--text-primary)] select-none"
    >
      {/* Desktop Navigation Rail Skeleton */}
      <aside
        aria-hidden="true"
        className="hidden md:flex flex-col items-center justify-between w-[62px] shrink-0 bg-[var(--surface-rail)] border-r border-[var(--border-hairline)] py-3"
      >
        <div className="flex flex-col items-center gap-2">
          <div className="w-10 h-10 mb-1.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] flex items-center justify-center">
            <FortTranLogo size={28} />
          </div>
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="w-11 h-11 rounded-xl skeleton-shimmer" />
          ))}
        </div>
        <div className="flex flex-col items-center gap-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="w-11 h-11 rounded-xl skeleton-shimmer" />
          ))}
          <div className="w-9 h-9 rounded-full skeleton-shimmer mt-1" />
        </div>
      </aside>

      {/* Left Sidebar Skeleton matching Sidebar geometry */}
      <div className="w-full md:w-[30%] md:min-w-[320px] md:max-w-[400px] flex-1 md:flex-none min-h-0 md:h-full shrink-0 flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)]">
        {/* Header */}
        <div className="h-[60px] px-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <FortTranLogo size={26} />
            <span className="font-display text-lg font-bold tracking-tight text-[var(--text-primary)]">
              {brandName}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-8 h-8 rounded-full skeleton-shimmer" />
            <div className="w-8 h-8 rounded-full skeleton-shimmer" />
          </div>
        </div>

        {/* Search & Filter Placeholder */}
        <div className="px-3.5 pb-3 space-y-2.5 border-b border-[var(--border-hairline)] shrink-0">
          <div className="h-9 px-3 rounded-xl bg-[var(--surface-subtle)] flex items-center gap-2 text-[var(--text-muted)]">
            <Search className="w-4 h-4 opacity-50 shrink-0" />
            <span className="text-xs opacity-60">Search or start new chat</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="h-7 w-12 rounded-full skeleton-shimmer" />
            <div className="h-7 w-16 rounded-full skeleton-shimmer" />
            <div className="h-7 w-20 rounded-full skeleton-shimmer" />
            <div className="h-7 w-16 rounded-full skeleton-shimmer" />
          </div>
        </div>

        {/* Subtle WhatsApp/Telegram-style top syncing strip */}
        <div className="px-4 py-2 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 flex items-center gap-2 shrink-0">
          <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse shrink-0" />
          <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
            Syncing chats...
          </span>
        </div>

        {/* Shimmer Chat Rows matching ChatListItem (min-h-[66px]) */}
        <div className="flex-1 overflow-hidden px-2 py-1.5 space-y-0.5">
          {SKELETON_ROWS.map((row, idx) => (
            <div
              key={idx}
              className="w-full min-h-[66px] px-3 py-2.5 rounded-xl flex items-center gap-3"
            >
              <div className="w-11 h-11 rounded-full skeleton-shimmer shrink-0" />
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className={`h-3.5 rounded-md skeleton-shimmer ${row.titleW}`} />
                  <div className={`h-2.5 rounded-md skeleton-shimmer shrink-0 ${row.timeW}`} />
                </div>
                <div className={`h-3 rounded-md skeleton-shimmer ${row.subW}`} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Mobile Bottom Nav Skeleton */}
      <div
        aria-hidden="true"
        className="md:hidden h-[60px] px-4 bg-[var(--surface-panel)] border-t border-[var(--border-hairline)] grid grid-cols-4 items-center gap-4 shrink-0"
      >
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="flex flex-col items-center gap-1">
            <div className="w-5 h-5 rounded-md skeleton-shimmer" />
            <div className="w-9 h-2.5 rounded-md skeleton-shimmer" />
          </div>
        ))}
      </div>

      {/* Desktop Right Chat Viewport Skeleton */}
      <div className="hidden md:flex flex-1 min-w-0 h-full chat-canvas-grid items-center justify-center p-8">
        <div className="max-w-xs w-full text-center flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-sm flex items-center justify-center">
            <FortTranLogo size={54} />
          </div>
          <div className="space-y-1">
            <p className="font-display text-base font-semibold text-[var(--text-primary)]">
              {brandName}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Loading recent conversations...
            </p>
          </div>
          <div className="w-32 h-[2.5px] rounded-full bg-[var(--surface-subtle)] overflow-hidden relative mt-1">
            <div className="h-full rounded-full launch-bar-sweep" />
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mt-2">
            <Lock className="w-3 h-3 shrink-0" />
            <span>End-to-end encrypted</span>
          </div>
        </div>
      </div>
    </div>
  );
}
