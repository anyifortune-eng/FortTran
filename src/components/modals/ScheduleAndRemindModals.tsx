import { useMemo, useState } from 'react';
import { BellRing, CalendarClock, X } from 'lucide-react';

function toLocalInputValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}`;
}

function quickTimes(): { label: string; ms: number }[] {
  const now = new Date();
  const inOneHour = Date.now() + 60 * 60 * 1000;
  const tonight = new Date(now);
  tonight.setHours(20, 0, 0, 0);
  const tomorrowMorning = new Date(now);
  tomorrowMorning.setDate(now.getDate() + 1);
  tomorrowMorning.setHours(8, 0, 0, 0);
  const out = [{ label: 'In 1 hour', ms: inOneHour }];
  if (tonight.getTime() > Date.now() + 10 * 60 * 1000) {
    out.push({ label: 'Tonight 8 PM', ms: tonight.getTime() });
  }
  out.push({ label: 'Tomorrow 8 AM', ms: tomorrowMorning.getTime() });
  return out;
}

function Shell({
  title,
  icon,
  onClose,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={title}
        className="w-full max-w-sm rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display font-semibold text-base text-[var(--text-primary)] flex items-center gap-2">
            {icon}
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function TimePicker({ value, onChange }: { value: number; onChange: (ms: number) => void }) {
  const presets = useMemo(() => quickTimes(), []);
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onChange(p.ms)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer ${
              Math.abs(value - p.ms) < 60_000
                ? 'bg-[var(--accent)] text-white border-transparent'
                : 'bg-[var(--surface-subtle)] text-[var(--text-primary)] border-[var(--border-hairline)]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <input
        type="datetime-local"
        value={toLocalInputValue(value)}
        min={toLocalInputValue(Date.now() + 60_000)}
        onChange={(e) => {
          const ms = new Date(e.target.value).getTime();
          if (!Number.isNaN(ms)) onChange(ms);
        }}
        className="w-full px-3 py-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
      />
    </div>
  );
}

export function ScheduleMessageModal({
  initialText,
  onClose,
  onSchedule,
}: {
  initialText: string;
  onClose: () => void;
  onSchedule: (text: string, sendAtMs: number) => void;
}) {
  const [text, setText] = useState(initialText);
  const [when, setWhen] = useState(() => quickTimes()[0].ms);
  const valid = text.trim().length > 0 && when > Date.now() + 30_000;
  return (
    <Shell
      title="Schedule message"
      icon={<CalendarClock className="w-4 h-4 text-[var(--accent-text)]" />}
      onClose={onClose}
    >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={4000}
        placeholder="Type the message to send later"
        className="w-full px-3 py-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] resize-none"
      />
      <TimePicker value={when} onChange={setWhen} />
      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
        It sends from this device at that time. If FortTran is closed then, it sends the moment you
        open it again.
      </p>
      <button
        type="button"
        disabled={!valid}
        onClick={() => onSchedule(text.trim(), when)}
        className="w-full py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Schedule
      </button>
    </Shell>
  );
}

export function RemindMeModal({
  preview,
  onClose,
  onSet,
}: {
  preview: string;
  onClose: () => void;
  onSet: (remindAtMs: number) => void;
}) {
  const [when, setWhen] = useState(() => quickTimes()[0].ms);
  return (
    <Shell
      title="Remind me"
      icon={<BellRing className="w-4 h-4 text-[var(--accent-text)]" />}
      onClose={onClose}
    >
      <p className="text-xs text-[var(--text-secondary)] line-clamp-3 px-3 py-2 rounded-xl bg-[var(--surface-subtle)] border-l-2 border-[var(--accent)]">
        {preview || 'Message'}
      </p>
      <TimePicker value={when} onChange={setWhen} />
      <button
        type="button"
        disabled={when <= Date.now() + 30_000}
        onClick={() => onSet(when)}
        className="w-full py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
      >
        Set reminder
      </button>
    </Shell>
  );
}
