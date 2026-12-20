import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMessageTime } from '../../lib/formatTime';
import { stripLegacyPlaceholder } from '../../lib/legacyPlaceholder';
import { BLUEPRINT_LIMITS } from '../../lib/validation';
import { submitAbuseReport } from '../../services/adminAndReportService';
import { decryptDirectText } from '../../services/cryptoService';
import type { ChatMessage, EvidenceSnippet, ReportReason } from '../../types/chat';

interface ReportModalProps {
  reportedUid: string;
  reportedName: string;
  chatId: string;
  focusMessageId?: string;
  recentMessages: ChatMessage[];
  sharedAesKey: CryptoKey | null;
  alreadyBlocked: boolean;
  onBlockUser: () => Promise<void>;
  onClose: () => void;
}

const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'spam', label: 'Spam or unsolicited messages' },
  { value: 'harassment', label: 'Harassment, threats, or bullying' },
  { value: 'scam_fraud', label: 'Scam, phishing, or fraud' },
  { value: 'impersonation', label: 'Impersonation or fake identity' },
  { value: 'inappropriate_content', label: 'Inappropriate or abusive content' },
  { value: 'other', label: 'Other safety concern' },
];

export function ReportModal({
  reportedUid,
  reportedName,
  chatId,
  focusMessageId,
  recentMessages,
  sharedAesKey,
  alreadyBlocked,
  onBlockUser,
  onClose,
}: ReportModalProps) {
  const { profile } = useAuth();
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(!alreadyBlocked);
  const [evidence, setEvidence] = useState<EvidenceSnippet[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const candidates = recentMessages
      .filter((m) => !m.isDeleted && m.type !== 'system' && m.type !== 'call')
      .slice(-5);

    void Promise.all(
      candidates.map(async (m) => {
        let preview = stripLegacyPlaceholder(m.text);
        if (!preview && m.isEncrypted && m.ciphertext && m.iv && sharedAesKey) {
          const plain = await decryptDirectText(m.ciphertext, m.iv, sharedAesKey);
          preview = stripLegacyPlaceholder(plain);
        }
        if (!preview) {
          if (m.type === 'poll') {
            preview = `[Poll] ${m.pollQuestion}`;
          } else if (m.type === 'image') {
            preview = '[Photo]';
          } else if (m.type === 'audio') {
            preview = '[Voice note]';
          }
        }
        return {
          messageId: m.id,
          senderName: m.senderName,
          text: preview || '[Attachment]',
          sentAt: formatMessageTime(m.createdAt) || new Date().toISOString(),
        };
      }),
    ).then((items) => {
      if (!cancelled) setEvidence(items);
    });

    return () => {
      cancelled = true;
    };
  }, [recentMessages, sharedAesKey]);

  if (!profile) return null;

  const handleSubmit = async () => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await submitAbuseReport({
        reporterUid: profile.uid,
        reporterName: profile.displayName,
        reportedUid,
        reportedName,
        chatId,
        messageId: focusMessageId,
        reason,
        details,
        evidence,
      });
      if (alsoBlock && !alreadyBlocked) {
        await onBlockUser();
      }
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]">
        <header className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
            <AlertTriangle className="w-4 h-4" />
            <h3 className="font-display font-semibold text-base text-[var(--text-primary)]">
              Report {reportedName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {submitted ? (
          <div className="p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-display font-semibold text-base text-[var(--text-primary)]">
                Report submitted
              </h4>
              <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                Thank you for helping keep FortTran safe. Our moderation team will review your report
                {alsoBlock && !alreadyBlocked ? ' and the user has been blocked.' : '.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-10 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto chat-scroll p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
                Reason for reporting
              </label>
              <div className="space-y-1.5">
                {REPORT_REASONS.map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                      reason === opt.value
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--text-primary)] font-medium'
                        : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="report_reason"
                      value={opt.value}
                      checked={reason === opt.value}
                      onChange={() => setReason(opt.value)}
                      className="accent-[var(--accent)]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Additional details (optional)
              </label>
              <textarea
                rows={3}
                value={details}
                maxLength={BLUEPRINT_LIMITS.REPORT_DETAILS_MAX}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Describe what happened..."
                className="w-full p-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
              />
            </div>

            {evidence.length > 0 && (
              <div className="p-3 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                  <Lock className="w-3 h-3 text-[var(--accent-text)]" />
                  <span>Last {evidence.length} decrypted messages included for review</span>
                </div>
                <div className="space-y-1 max-h-28 overflow-y-auto chat-scroll">
                  {evidence.map((ev) => (
                    <p key={ev.messageId} className="text-[11px] text-[var(--text-muted)] truncate">
                      <span className="font-medium text-[var(--text-primary)]">{ev.senderName}:</span>{' '}
                      {ev.text}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {!alreadyBlocked && (
              <label className="flex items-center gap-2.5 text-xs text-[var(--text-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={alsoBlock}
                  onChange={(e) => setAlsoBlock(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4 rounded"
                />
                <span>Also block {reportedName} from messaging or calling me</span>
              </label>
            )}

            {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
