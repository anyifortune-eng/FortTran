import { useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { FortTranLogo } from '../common/FortTranLogo';
import { safeGetStorage, safeSetStorage } from '../../lib/safeStorage';

const FIRST_VISIT_AD_KEY = 'fortran_first_visit_ad_shown_v1';

export function FirstVisitAdModal({ suppress = false }: { suppress?: boolean }) {
  const { systemConfig } = useAuth();
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === 'undefined') return true;
    return Boolean(safeGetStorage(FIRST_VISIT_AD_KEY));
  });

  if (dismissed || suppress || !systemConfig.showWelcomeAdModal) return null;

  const brand = systemConfig.platformName || 'FortTran';

  const handleDismiss = () => {
    safeSetStorage(FIRST_VISIT_AD_KEY, '1');
    setDismissed(true);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <div className="w-full max-w-md rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden p-6 text-center space-y-5 relative">
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Close welcome notice"
          className="absolute right-4 top-4 w-8 h-8 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex justify-center">
          <FortTranLogo size={44} variant="ai" />
        </div>

        <div className="space-y-2">
          <span className="inline-block px-3 py-1 rounded-full bg-[var(--accent-soft)] text-[11px] font-semibold text-[var(--accent-text)]">
            Sponsored Welcome Offer
          </span>
          <h2 className="font-display font-bold text-xl text-[var(--text-primary)]">
            Welcome to {brand}!
          </h2>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Discover lightning-fast encrypted messaging, HD voice &amp; video calls, and multimodal AI. Powered by {brand} Cloud.
          </p>
        </div>

        {/* Sponsor Banner Slot */}
        <div className="p-4 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-left space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Sponsored Partner
            </span>
            <span className="text-[10px] text-[var(--accent-text)] font-medium">Ad</span>
          </div>
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            {brand} High-Speed Encrypted Cloud Network
          </p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Experience ultra-low latency peer connections, HD media pipelines, and global end-to-end sync.
          </p>
          <button
            type="button"
            onClick={handleDismiss}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] hover:underline pt-1 cursor-pointer"
          >
            Claim free trial
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          className="w-full min-h-[46px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold shadow-sm cursor-pointer transition-colors"
        >
          Continue to {brand}
        </button>
      </div>
    </div>
  );
}
