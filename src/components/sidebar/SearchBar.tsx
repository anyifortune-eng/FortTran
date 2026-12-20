import { Search, Sparkles, X } from 'lucide-react';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onOpenAi: (seedText?: string) => void;
  hasMatches: boolean;
}

export function SearchBar({ value, onChange, onOpenAi, hasMatches }: SearchBarProps) {
  return (
    <div className="relative flex items-center">
      <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && value.trim() && !hasMatches) {
            onOpenAi(value.trim());
            onChange('');
          }
        }}
        placeholder="Search chats or start a topic"
        aria-label="Search chats or start a topic"
        className="w-full h-10 pl-10 pr-16 rounded-xl bg-[var(--surface-subtle)] border border-transparent focus:border-[var(--accent)]/40 focus:bg-[var(--surface-elevated)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none transition-colors"
      />
      <div className="absolute right-1.5 flex items-center gap-0.5">
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Clear search"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onOpenAi(value.trim() || undefined);
            if (value.trim()) onChange('');
          }}
          title={value.trim() ? `Ask FortTran AI: "${value.trim()}"` : 'Open FortTran AI'}
          aria-label="Ask FortTran AI"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--accent-text)] hover:bg-[var(--accent-soft)] cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
