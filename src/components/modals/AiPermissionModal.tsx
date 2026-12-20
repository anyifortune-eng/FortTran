import { useEffect, useState } from 'react';
import { Clock, Eye, FileEdit, Send, ShieldAlert, ShieldCheck, Users, X } from 'lucide-react';
import type { AiPermissionType } from '../../services/aiPermissionService';

export interface AiPermissionRequest {
  permissionType: AiPermissionType;
  chatId: string;
  chatTitle: string;
  isGroup?: boolean;
  memberCount?: number;
  targetSummary: string;
  exactMessageText?: string;
}

interface AiPermissionModalProps {
  request: AiPermissionRequest;
  onDecision: (decision: 'once' | 'hour' | 'deny' | 'expired') => void;
}

const FIVE_MINUTES_SEC = 300;

export function AiPermissionModal({ request, onDecision }: AiPermissionModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(FIVE_MINUTES_SEC);

  useEffect(() => {
    setSecondsLeft(FIVE_MINUTES_SEC);
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          onDecision('expired');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [request, onDecision]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const isRead = request.permissionType === 'read';
  const isDraft = request.permissionType === 'draft';
  const isSend = request.permissionType === 'send';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Forttran AI Permission Request"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              {isSend ? (
                <Send className="w-4 h-4" />
              ) : isDraft ? (
                <FileEdit className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm text-[var(--text-primary)] truncate">
                {isSend
                  ? 'Confirm Send Permission'
                  : isDraft
                    ? 'Confirm Draft Permission'
                    : 'Allow Forttran AI to Read?'}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {request.chatTitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDecision('deny')}
            aria-label="Deny permission"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            {request.targetSummary}
          </p>

          {/* Level 3: Exact Send Preview (Required every time, NO Allow Always) */}
          {isSend && (
            <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-muted)]">
                  {request.isGroup ? 'Group Name' : 'To'}
                </span>
                <span className="font-semibold text-[var(--text-primary)] text-right truncate">
                  {request.chatTitle}
                </span>
              </div>

              {request.isGroup && typeof request.memberCount === 'number' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--text-muted)] flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    Members
                  </span>
                  <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                    {request.memberCount}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-muted)]">Time</span>
                <span className="font-mono-tabular text-[var(--text-primary)]">{nowStr}</span>
              </div>

              <div className="pt-2 border-t border-[var(--border-hairline)]">
                <p className="font-semibold text-[var(--text-muted)] mb-1">Exact Message</p>
                <p className="p-2.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] whitespace-pre-wrap break-words leading-snug max-h-36 overflow-y-auto">
                  {request.exactMessageText || ''}
                </p>
              </div>
            </div>
          )}

          {!isSend && (
            <div className="p-3 rounded-2xl bg-[var(--accent-soft)]/60 border border-[var(--accent)]/20 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
              <span>
                Forttran AI stays <strong>OFF by default</strong> and will access only this single{' '}
                {request.chatTitle.toLowerCase().includes('voice') ||
                request.chatTitle.toLowerCase().includes('image')
                  ? 'selected file'
                  : 'chat'}
                .
              </span>
            </div>
          )}

          {isSend && (
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Sending messages requires your approval every single time. Forttran AI sends inside FortTran App only.
              </span>
            </div>
          )}

          {/* 5-minute expiration countdown */}
          <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[var(--text-muted)] px-1">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Expires automatically if not clicked
            </span>
            <span className="font-semibold text-[var(--text-primary)]">
              {mins}:{secs}
            </span>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={() => onDecision('once')}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              Allow Once
            </button>

            {isRead && (
              <button
                type="button"
                onClick={() => onDecision('hour')}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer transition-colors"
              >
                Allow For 1 Hour For This Chat Only
              </button>
            )}

            <button
              type="button"
              onClick={() => onDecision('deny')}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/15 border border-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer transition-colors"
            >
              Deny
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
