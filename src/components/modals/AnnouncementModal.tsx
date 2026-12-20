import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Megaphone, ShieldAlert, X } from 'lucide-react';
import { formatLastSeen } from '../../lib/formatTime';
import type { SystemAnnouncement } from '../../types/chat';

interface AnnouncementModalProps {
  announcements: SystemAnnouncement[];
  initialIndex?: number;
  requireConfirm?: boolean;
  onMarkRead: (announcement: SystemAnnouncement) => void;
  onClose: () => void;
}

export function AnnouncementModal({
  announcements,
  initialIndex = 0,
  requireConfirm = false,
  onMarkRead,
  onClose,
}: AnnouncementModalProps) {
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(0, initialIndex), Math.max(0, announcements.length - 1)),
  );

  if (announcements.length === 0) return null;

  const safeIdx = Math.min(index, announcements.length - 1);
  const current = announcements[safeIdx];
  const hasMore = safeIdx < announcements.length - 1;

  const tone =
    current.severity === 'critical'
      ? {
          badge: 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30',
          iconWrap: 'bg-red-500/15 text-red-600 dark:text-red-400',
          label: 'Critical Announcement',
          Icon: ShieldAlert,
        }
      : current.severity === 'warning'
        ? {
            badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
            iconWrap: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
            label: 'Important Notice',
            Icon: AlertTriangle,
          }
        : {
            badge: 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent)]/25',
            iconWrap: 'bg-[var(--accent-soft)] text-[var(--accent-text)]',
            label: 'Announcement',
            Icon: Megaphone,
          };

  const ToneIcon = tone.Icon;

  const handleConfirmCurrent = () => {
    onMarkRead(current);
    if (hasMore) {
      setIndex((prev) => Math.min(announcements.length - 1, prev + 1));
    } else {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="announcement-modal-title"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]">
        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${tone.iconWrap}`}>
              <ToneIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${tone.badge}`}>
                  {tone.label}
                </span>
                {announcements.length > 1 && (
                  <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                    {safeIdx + 1} of {announcements.length}
                  </span>
                )}
              </div>
              <h2
                id="announcement-modal-title"
                className="font-display font-bold text-lg sm:text-xl text-[var(--text-primary)] leading-snug break-words"
              >
                {current.title}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                Posted {formatLastSeen(current.updatedAt || current.createdAt)}
              </p>
            </div>
          </div>

          {!requireConfirm && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close announcement"
              className="w-8 h-8 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] flex items-center justify-center text-[var(--text-secondary)] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Scrollable Full Announcement Body */}
        <div className="px-6 py-5 overflow-y-auto chat-scroll flex-1">
          <p className="text-sm sm:text-[15px] text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap break-words">
            {current.body}
          </p>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--border-hairline)] bg-[var(--surface-panel)] flex items-center justify-between gap-3 shrink-0">
          {announcements.length > 1 ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeIdx === 0}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                aria-label="Previous announcement"
                className="w-9 h-9 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] disabled:opacity-40 flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!hasMore}
                onClick={() => setIndex((i) => Math.min(announcements.length - 1, i + 1))}
                aria-label="Next announcement"
                className="w-9 h-9 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] disabled:opacity-40 flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">
              Official FortTran update
            </span>
          )}

          <button
            type="button"
            onClick={handleConfirmCurrent}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold shadow-sm cursor-pointer transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            {hasMore ? 'Mark read & next' : 'I have read this'}
          </button>
        </div>
      </div>
    </div>
  );
}
