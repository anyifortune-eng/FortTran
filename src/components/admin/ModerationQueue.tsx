import { useState } from 'react';
import { AlertTriangle, Ban, Check, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatLastSeen } from '../../lib/formatTime';
import { adminResolveReport } from '../../services/adminAndReportService';
import type { AbuseReport } from '../../types/chat';

interface ModerationQueueProps {
  reports: AbuseReport[];
  onUpdated: () => Promise<void>;
}

export function ModerationQueue({ reports, onUpdated }: ModerationQueueProps) {
  const { user, profile } = useAuth();
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const visibleReports =
    filter === 'open' ? reports.filter((r) => r.status === 'open') : reports;

  const handleResolve = async (
    report: AbuseReport,
    resolution: 'dismissed' | 'warned' | 'banned',
  ) => {
    if (!user || !profile || busyId) return;
    setBusyId(report.id);
    setFeedback(null);
    try {
      await adminResolveReport({
        adminUid: user.uid,
        adminEmail: user.email || profile.handle,
        reportId: report.id,
        targetUid: report.reportedUid,
        resolution,
        notes: notesById[report.id] || `Resolved as ${resolution}`,
      });
      await onUpdated();
      setFeedback({ ok: true, text: `Report resolved (${resolution}).` });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to resolve report.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2 border ${
            feedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold opacity-75 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setFilter('open')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
            filter === 'open'
              ? 'bg-[var(--accent)] text-white'
              : 'bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)]'
          }`}
        >
          Open ({reports.filter((r) => r.status === 'open').length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
            filter === 'all'
              ? 'bg-[var(--accent)] text-white'
              : 'bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)]'
          }`}
        >
          All Reports ({reports.length})
        </button>
      </div>

      {visibleReports.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-center text-xs text-[var(--text-muted)]">
          No {filter === 'open' ? 'open ' : ''}abuse reports in the queue.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleReports.map((rep) => (
            <div
              key={rep.id}
              className="p-4 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-500/15 text-red-600 dark:text-red-400 uppercase">
                      {rep.reason.replace('_', ' ')}
                    </span>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      Reported: {rep.reportedName}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">
                      by {rep.reporterName}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono-tabular text-[var(--text-muted)] mt-1">
                    Target UID: {rep.reportedUid} · Chat: {rep.chatId} ·{' '}
                    {rep.createdAt ? formatLastSeen(rep.createdAt) : 'just now'}
                  </p>
                </div>

                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                    rep.status === 'open'
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                      : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {rep.status}
                </span>
              </div>

              {rep.details && (
                <p className="text-xs text-[var(--text-primary)] bg-[var(--surface-subtle)] p-3 rounded-xl">
                  {rep.details}
                </p>
              )}

              {rep.evidence && rep.evidence.length > 0 && (
                <div className="p-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-1.5">
                  <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Submitted Evidence ({rep.evidence.length} messages)
                  </p>
                  {rep.evidence.map((ev) => (
                    <div key={ev.messageId} className="text-xs text-[var(--text-primary)]">
                      <span className="font-semibold text-[var(--accent-text)]">
                        {ev.senderName}:
                      </span>{' '}
                      <span>{ev.text}</span>{' '}
                      <span className="text-[10px] font-mono-tabular text-[var(--text-muted)]">
                        ({ev.sentAt})
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {rep.status === 'open' ? (
                <div className="space-y-2 pt-1">
                  <input
                    type="text"
                    value={notesById[rep.id] ?? ''}
                    onChange={(e) =>
                      setNotesById((prev) => ({ ...prev, [rep.id]: e.target.value }))
                    }
                    placeholder="Moderation resolution notes (logged to audit trail)..."
                    className="w-full h-9 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === rep.id}
                      onClick={() => void handleResolve(rep, 'dismissed')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] text-xs font-medium text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rep.id}
                      onClick={() => void handleResolve(rep, 'warned')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-xs font-semibold text-amber-700 dark:text-amber-300 cursor-pointer disabled:opacity-50"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Warn User (+1)
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rep.id}
                      onClick={() => void handleResolve(rep, 'banned')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Suspend &amp; Ban
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>
                    Reviewed by {rep.reviewedBy || 'Admin'}
                    {rep.resolutionNotes ? ` · "${rep.resolutionNotes}"` : ''}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
