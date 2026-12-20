import {
  CheckCheck,
  KeyRound,
  MessageSquareQuote,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';

interface WhatsNewModalProps {
  onClose: () => void;
}

const UPDATES = [
  {
    icon: MessageSquareQuote,
    title: 'Quick Replies (/shortcuts)',
    description:
      'Save your favorite replies inside Settings → Chats and type "/" in any chat to insert them instantly.',
  },
  {
    icon: Volume2,
    title: 'Voice Note Auto-Play & Speed Memory',
    description:
      'Consecutive voice notes now play one after another automatically, and your chosen speed (1x, 1.5x, or 2x) stays remembered.',
  },
  {
    icon: WifiOff,
    title: 'Low-Data Media Mode',
    description:
      'Turn off automatic media loading in Settings → Chats so photos and voice notes only download when you tap them.',
  },
  {
    icon: CheckCheck,
    title: 'Mark All as Read & Default Tab',
    description:
      'Clear unread badges across your inbox in one tap from the sidebar menu, and choose which filter tab opens first.',
  },
  {
    icon: SlidersHorizontal,
    title: 'Compact Density, Spell Check & Unknown Senders',
    description:
      'Tighten message spacing for desktop viewing, toggle composer spell check, and mute alerts from unsaved contacts.',
  },
  {
    icon: KeyRound,
    title: 'Portable Device Keys & Encrypted Backups',
    description:
      'Export and restore password-protected encryption key backups so older chats stay readable across browsers and devices.',
  },
];

export function WhatsNewModal({ onClose }: WhatsNewModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md max-h-[88vh] rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl flex flex-col overflow-hidden">
        <header className="px-5 py-4 bg-[var(--accent)] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base leading-tight">
                What&apos;s New in FortTran
              </h2>
              <p className="text-[11px] text-white/80">Latest messaging updates &amp; controls</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close updates"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto chat-scroll p-4 space-y-2.5">
          {UPDATES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-start gap-3"
              >
                <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0 mt-0.5">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <footer className="px-5 py-3 border-t border-[var(--border-hairline)] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer"
          >
            Got it
          </button>
        </footer>
      </div>
    </div>
  );
}
