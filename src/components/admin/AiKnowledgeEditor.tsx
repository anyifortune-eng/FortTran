import { useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, Bot, Check, RotateCcw, Save, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  FORTTRAN_BRAND_INFO,
  FORTTRAN_CHANGELOG,
  FORTTRAN_CONTROLS_GUIDE,
} from '../../data/forttranKnowledge';
import { formatLastSeen } from '../../lib/formatTime';
import { adminUpdateAiKnowledge } from '../../services/adminAndReportService';

interface AiKnowledgeEditorProps {
  onUpdated?: () => Promise<void>;
}

const MAX_KNOWLEDGE_CHARS = 4000;

export function AiKnowledgeEditor({ onUpdated }: AiKnowledgeEditorProps) {
  const { user, profile, phoneNumber, aiKnowledge } = useAuth();
  const [content, setContent] = useState(aiKnowledge.content);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setContent(aiKnowledge.content);
  }, [aiKnowledge.content]);

  const handleSave = async () => {
    if (!user || !profile || saving) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      await adminUpdateAiKnowledge({
        adminUid: user.uid,
        adminEmail: user.email || phoneNumber || profile.handle,
        content: content.trim(),
      });
      setSavedNotice(true);
      if (onUpdated) {
        await onUpdated();
      }
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save AI knowledge instructions.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDraft = () => {
    setContent(aiKnowledge.content);
    setError(null);
    setSavedNotice(false);
  };

  const remaining = MAX_KNOWLEDGE_CHARS - content.length;

  return (
    <div className="space-y-6">
      {/* Canonical Origin & Built-In Knowledge Summary */}
      <div className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
              Built-In FortTran Canonical Knowledge
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Always injected into FortTran AI responses alongside your live instructions below.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)]">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">Founder &amp; Creator</p>
            <p className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
              {FORTTRAN_BRAND_INFO.founderName}
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {FORTTRAN_BRAND_INFO.founderEmail}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)]">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">First Build Date</p>
            <p className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
              {FORTTRAN_BRAND_INFO.firstBuildDate}
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {FORTTRAN_BRAND_INFO.appName} / {FORTTRAN_BRAND_INFO.alternateSpelling}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)]">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">Latest Release</p>
            <p className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
              {FORTTRAN_CHANGELOG[FORTTRAN_CHANGELOG.length - 1].version}
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {FORTTRAN_CHANGELOG[FORTTRAN_CHANGELOG.length - 1].date}
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/50 border border-[var(--border-hairline)] space-y-2">
          <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            App Controls &amp; Feature Reference Loaded into AI
          </p>
          <ul className="space-y-1 text-xs text-[var(--text-secondary)] list-disc list-inside">
            {FORTTRAN_CONTROLS_GUIDE.map((item) => (
              <li key={item} className="leading-relaxed">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Live Editable Supplementary Instructions */}
      <div className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
                Live Custom AI Instructions &amp; Release Notes
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Stored in Firestore and synced immediately to all FortTran AI prompts without redeploying code.
              </p>
            </div>
          </div>

          <span
            className={`text-[11px] font-mono-tabular px-2.5 py-1 rounded-lg border shrink-0 ${
              remaining < 200
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)]'
            }`}
          >
            {content.length} / {MAX_KNOWLEDGE_CHARS}
          </span>
        </div>

        <textarea
          rows={8}
          maxLength={MAX_KNOWLEDGE_CHARS}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Add live announcements, support instructions, FAQs, tone guidelines, or new feature notes for FortTran AI..."
          className="w-full p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-hairline)] text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-y leading-relaxed"
        />

        {error && (
          <div className="px-4 py-3 rounded-xl bg-red-500/15 border border-red-500/25 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[var(--text-muted)]">
            {aiKnowledge.updatedBy
              ? `Last updated by ${aiKnowledge.updatedBy}${aiKnowledge.updatedAt ? ` · ${formatLastSeen(aiKnowledge.updatedAt)}` : ''}`
              : 'No live custom instructions published yet (using built-in FortTran knowledge)'}
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDraft}
              disabled={saving || content === aiKnowledge.content}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] disabled:opacity-50 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Revert
            </button>

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-semibold shadow-sm cursor-pointer"
            >
              {savedNotice ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {saving ? 'Saving...' : savedNotice ? 'Synced to AI' : 'Publish AI Knowledge'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
