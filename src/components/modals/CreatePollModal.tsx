import { useState } from 'react';
import { X } from 'lucide-react';
import { BLUEPRINT_LIMITS } from '../../lib/validation';

interface CreatePollModalProps {
  maxOptions?: number;
  onClose: () => void;
  onCreatePoll: (question: string, options: string[]) => void;
}

export function CreatePollModal({
  maxOptions = 6,
  onClose,
  onCreatePoll,
}: CreatePollModalProps) {
  const effectiveMax = Math.max(2, Math.min(BLUEPRINT_LIMITS.POLL_OPTIONS_MAX, maxOptions));
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);

  const validOptions = options.map((o) => o.trim()).filter(Boolean);
  const canSend = Boolean(question.trim() && validOptions.length >= 2);

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[var(--surface-elevated)] border border-[var(--border-hairline)] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <h3 className="font-display font-semibold text-base text-[var(--text-primary)]">
            Create Poll
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close poll modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Question
            </label>
            <input
              type="text"
              value={question}
              maxLength={BLUEPRINT_LIMITS.POLL_QUESTION_MAX}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question..."
              className="w-full h-10 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Options (2–{effectiveMax})
            </label>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={opt}
                  maxLength={BLUEPRINT_LIMITS.POLL_OPTION_MAX}
                  onChange={(e) => {
                    const next = [...options];
                    next[idx] = e.target.value;
                    setOptions(next);
                  }}
                  placeholder={`Option ${idx + 1}`}
                  className="flex-1 h-10 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={`Remove option ${idx + 1}`}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            {options.length < effectiveMax && (
              <button
                type="button"
                onClick={() => setOptions((prev) => [...prev, ''])}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer pt-1"
              >
                + Add option
              </button>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[var(--surface-subtle)] border-t border-[var(--border-hairline)] flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (!canSend) return;
              onCreatePoll(question.trim(), validOptions);
            }}
            disabled={!canSend}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
          >
            Send Poll
          </button>
        </div>
      </div>
    </div>
  );
}
