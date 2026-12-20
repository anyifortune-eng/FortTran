import { useState } from 'react';
import { Check, Megaphone, Pencil, Power, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatLastSeen } from '../../lib/formatTime';
import { BLUEPRINT_LIMITS } from '../../lib/validation';
import {
  adminDeleteAnnouncement,
  adminPublishAnnouncement,
  adminToggleAnnouncement,
  adminUpdateAnnouncement,
} from '../../services/adminAndReportService';
import type { SystemAnnouncement } from '../../types/chat';

interface BroadcastAnnouncementsProps {
  announcements: SystemAnnouncement[];
  onUpdated: () => Promise<void>;
}

export function BroadcastAnnouncements({
  announcements,
  onUpdated,
}: BroadcastAnnouncementsProps) {
  const { user, profile } = useAuth();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [severity, setSeverity] = useState<'info' | 'warning' | 'critical'>('info');
  const [publishing, setPublishing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editSeverity, setEditSeverity] = useState<'info' | 'warning' | 'critical'>('info');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handlePublish = async () => {
    if (!user || !profile || !title.trim() || !body.trim() || publishing) return;
    setPublishing(true);
    setFeedback(null);
    try {
      await adminPublishAnnouncement({
        adminUid: user.uid,
        adminEmail: user.email || profile.handle,
        title: title.trim(),
        body: body.trim(),
        severity,
      });
      setTitle('');
      setBody('');
      await onUpdated();
      setFeedback({ ok: true, text: 'Announcement published live to active users.' });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to publish announcement.',
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleToggle = async (item: SystemAnnouncement) => {
    if (!user || !profile || busyId) return;
    setBusyId(item.id);
    setFeedback(null);
    try {
      await adminToggleAnnouncement({
        adminUid: user.uid,
        adminEmail: user.email || profile.handle,
        announcementId: item.id,
        active: !item.active,
      });
      await onUpdated();
      setFeedback({
        ok: true,
        text: item.active ? 'Announcement paused.' : 'Announcement activated.',
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to update announcement status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleStartEdit = (ann: SystemAnnouncement) => {
    setEditingId(ann.id);
    setEditTitle(ann.title);
    setEditBody(ann.body);
    setEditSeverity(ann.severity);
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = async (announcementId: string) => {
    if (!user || !profile || !editTitle.trim() || !editBody.trim() || busyId) return;
    setBusyId(announcementId);
    setFeedback(null);
    try {
      await adminUpdateAnnouncement({
        adminUid: user.uid,
        adminEmail: user.email || profile.handle,
        announcementId,
        title: editTitle.trim(),
        body: editBody.trim(),
        severity: editSeverity,
      });
      setEditingId(null);
      await onUpdated();
      setFeedback({ ok: true, text: 'Announcement updated.' });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to update announcement.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (ann: SystemAnnouncement) => {
    if (!user || !profile || busyId) return;
    setBusyId(ann.id);
    setFeedback(null);
    try {
      await adminDeleteAnnouncement({
        adminUid: user.uid,
        adminEmail: user.email || profile.handle,
        announcementId: ann.id,
        title: ann.title,
      });
      setConfirmDeleteId(null);
      await onUpdated();
      setFeedback({ ok: true, text: 'Announcement removed.' });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to delete announcement.',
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
            aria-label="Dismiss feedback"
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] space-y-4 h-fit">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[var(--accent-text)]" />
            <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
              Broadcast System Announcement
            </h3>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Title
            </label>
            <input
              type="text"
              value={title}
              maxLength={BLUEPRINT_LIMITS.ANNOUNCEMENT_TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Scheduled maintenance tonight at 11 PM"
              className="w-full h-10 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Message
            </label>
            <textarea
              rows={4}
              value={body}
              maxLength={BLUEPRINT_LIMITS.ANNOUNCEMENT_BODY_MAX}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write the banner announcement shown to active users..."
              className="w-full p-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Severity
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['info', 'warning', 'critical'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSeverity(lvl)}
                  className={`h-9 rounded-xl text-xs font-semibold capitalize cursor-pointer ${
                    severity === lvl
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)]'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={!title.trim() || !body.trim() || publishing}
            onClick={() => void handlePublish()}
            className="w-full h-10 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
          >
            {publishing ? 'Publishing...' : 'Publish Live Banner'}
          </button>
        </div>

        <div className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
              Announcement History
            </h3>
            <span className="text-xs font-mono-tabular text-[var(--text-muted)]">
              {announcements.length}
            </span>
          </div>

          {announcements.length === 0 ? (
            <p className="p-6 text-xs text-[var(--text-muted)] text-center">
              No announcements published yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] max-h-[520px] overflow-y-auto chat-scroll">
              {announcements.map((ann) => (
                <div key={ann.id} className="p-4 space-y-2.5">
                  {editingId === ann.id ? (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={editTitle}
                        maxLength={BLUEPRINT_LIMITS.ANNOUNCEMENT_TITLE_MAX}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full h-9 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                      />
                      <textarea
                        rows={3}
                        value={editBody}
                        maxLength={BLUEPRINT_LIMITS.ANNOUNCEMENT_BODY_MAX}
                        onChange={(e) => setEditBody(e.target.value)}
                        className="w-full p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {(['info', 'warning', 'critical'] as const).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => setEditSeverity(lvl)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                                editSeverity === lvl
                                  ? 'bg-[var(--accent)] text-white'
                                  : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {lvl}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 py-1 rounded-lg text-xs text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyId === ann.id || !editTitle.trim() || !editBody.trim()}
                            onClick={() => void handleSaveEdit(ann.id)}
                            className="px-3 py-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Save
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                              ann.severity === 'critical'
                                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                                : ann.severity === 'warning'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            }`}
                          >
                            {ann.severity}
                          </span>
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {ann.title}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 whitespace-pre-wrap">
                          {ann.body}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] mt-1">
                          {ann.createdAt ? formatLastSeen(ann.createdAt) : 'just now'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === ann.id}
                          onClick={() => void handleToggle(ann)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                            ann.active
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                              : 'bg-[var(--surface-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          {ann.active ? 'Active' : 'Inactive'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(ann)}
                          aria-label={`Edit ${ann.title}`}
                          title="Edit announcement"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteId((cur) => (cur === ann.id ? null : ann.id))
                          }
                          aria-label={`Delete ${ann.title}`}
                          title="Delete announcement"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmDeleteId === ann.id && (
                    <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-between gap-2 text-xs">
                      <span className="text-red-700 dark:text-red-300 font-medium">
                        Delete this announcement permanently?
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded-lg bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ann.id}
                          onClick={() => void handleDelete(ann)}
                          className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
