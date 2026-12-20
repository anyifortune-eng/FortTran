import type { ReactNode } from 'react';
import { ArrowLeft, Lock, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface AdminRouteGuardProps {
  children: ReactNode;
  onBackToChats: () => void;
}

export function AdminRouteGuard({ children, onBackToChats }: AdminRouteGuardProps) {
  const { authReady, user, isAdmin, phoneNumber } = useAuth();

  if (!authReady) {
    return (
      <div className="h-dvh w-screen bg-[var(--bg-primary)] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-xs text-[var(--text-muted)]">
          <div className="w-7 h-7 rounded-full border-2 border-[var(--accent)]/30 border-t-[var(--accent)] animate-spin" />
          <span>Verifying administrator credentials...</span>
        </div>
      </div>
    );
  }

  if (!user || !isAdmin) {
    const activeIdentity = user?.email || phoneNumber || user?.uid || 'unauthenticated guest';
    return (
      <div className="h-dvh w-screen bg-[var(--bg-primary)] flex items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
            {user ? <ShieldAlert className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <h1 className="font-display font-bold text-xl text-[var(--text-primary)]">
            Super-Admin Access Required
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Your current session ({activeIdentity}) is not on the authorized FortTran administrator whitelist.
          </p>
          <button
            type="button"
            onClick={onBackToChats}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to Chats
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
