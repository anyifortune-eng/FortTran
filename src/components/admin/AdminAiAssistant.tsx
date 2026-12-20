import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  executeConfirmedAction,
  fetchAdminProviderStatus,
  runAdminAiTurn,
  undoAdminReceipt,
  type AdminAiActionReceipt,
  type AdminAiChatMessage,
  type AdminAiPendingConfirmation,
  type AdminAiProvidersStatus,
  type AdminTabId,
} from '../../services/adminAiService';
import type { AdminUserRecord } from '../../services/adminAndReportService';
import type {
  AbuseReport,
  AdminAiPreferredProvider,
  AdminAuditLog,
  SystemAnnouncement,
  SystemConfig,
} from '../../types/chat';
import { AiMarkdownRenderer } from '../common/AiMarkdownRenderer';

interface AdminAiAssistantProps {
  users: AdminUserRecord[];
  reports: AbuseReport[];
  announcements: SystemAnnouncement[];
  auditLogs: AdminAuditLog[];
  systemConfig: SystemConfig;
  aiKnowledge: string;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: AdminTabId) => void;
}

const STARTER_INSTRUCTIONS = [
  'Give me a quick admin summary',
  'Show my current platform settings',
  'List open moderation reports',
  'Turn off polls and set max group size to 50',
  'Post an info announcement welcoming users to the latest update',
  'Turn on maintenance mode with a short friendly message',
];

function storageKeyFor(uid?: string): string {
  return `forttran_admin_ai_chat_${uid || 'anon'}`;
}

export function AdminAiAssistant({
  users,
  reports,
  announcements,
  auditLogs,
  systemConfig,
  aiKnowledge,
  onRefresh,
  onNavigateTab,
}: AdminAiAssistantProps) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<AdminAiChatMessage[]>(() => {
    try {
      const saved = sessionStorage.getItem(storageKeyFor(user?.uid));
      if (!saved) return [];
      const parsed = JSON.parse(saved) as AdminAiChatMessage[];
      return Array.isArray(parsed) ? parsed.slice(-40) : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusLabel, setStatusLabel] = useState('');
  const [workingActionId, setWorkingActionId] = useState<string | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<AdminAiPreferredProvider>(
    systemConfig.adminAiPreferredProvider || 'auto',
  );
  const [providerStatus, setProviderStatus] = useState<AdminAiProvidersStatus | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setSelectedProvider(systemConfig.adminAiPreferredProvider || 'auto');
  }, [systemConfig.adminAiPreferredProvider]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void fetchAdminProviderStatus(user).then((res) => {
      if (active && res) setProviderStatus(res);
    });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKeyFor(user?.uid), JSON.stringify(messages.slice(-40)));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [messages, user?.uid]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy, statusLabel]);

  const sendInstruction = async (rawPrompt?: string) => {
    const prompt = (rawPrompt ?? input).trim();
    if (!prompt || busy || !user) return;

    const userMsg: AdminAiChatMessage = {
      id: `adm_u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: prompt,
      createdAt: Date.now(),
    };

    const historyPayload = messages
      .filter((m) => !m.error && m.text.trim())
      .slice(-10)
      .map((m) => ({
        role: m.role === 'user' ? ('user' as const) : ('model' as const),
        text: m.text,
      }));

    setMessages((prev) => [...prev, userMsg]);
    if (!rawPrompt) setInput('');
    setBusy(true);
    setStatusLabel('Thinking…');

    try {
      const result = await runAdminAiTurn({
        prompt,
        history: historyPayload,
        preferredProvider: selectedProvider,
        env: {
          user,
          users,
          reports,
          announcements,
          auditLogs,
          systemConfig,
          aiKnowledge,
          onRefresh,
          onNavigateTab,
          onStatus: (label) => setStatusLabel(label),
        },
      });

      const assistantMsg: AdminAiChatMessage = {
        id: `adm_a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        text: result.text,
        createdAt: Date.now(),
        receipts: result.receipts,
        confirmations: result.confirmations,
        modelUsed: result.modelUsed,
        providerUsed: result.providerUsed,
        providerNote: result.providerNote,
        error: Boolean(result.error),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `adm_e_${Date.now()}`,
          role: 'assistant',
          text:
            err instanceof Error
              ? err.message
              : 'Something went wrong while running that admin instruction.',
          createdAt: Date.now(),
          error: true,
        },
      ]);
    } finally {
      setBusy(false);
      setStatusLabel('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const handleConfirm = async (msgId: string, confirmation: AdminAiPendingConfirmation) => {
    if (!user || workingActionId) return;
    setWorkingActionId(confirmation.id);
    try {
      const res = await executeConfirmedAction({
        confirmation,
        user,
        onRefresh,
      });

      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msgId) return m;
          const nextConfirmations = (m.confirmations || []).map((c) =>
            c.id === confirmation.id
              ? {
                  ...c,
                  status: res.ok ? ('confirmed' as const) : ('failed' as const),
                  errorMessage: res.error,
                }
              : c,
          );
          const nextReceipts = res.receipt
            ? [...(m.receipts || []), res.receipt]
            : m.receipts || [];
          return {
            ...m,
            confirmations: nextConfirmations,
            receipts: nextReceipts,
          };
        }),
      );
    } finally {
      setWorkingActionId(null);
    }
  };

  const handleCancelConfirmation = (msgId: string, confirmationId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId) return m;
        return {
          ...m,
          confirmations: (m.confirmations || []).map((c) =>
            c.id === confirmationId ? { ...c, status: 'cancelled' as const } : c,
          ),
        };
      }),
    );
  };

  const handleUndo = async (msgId: string, receipt: AdminAiActionReceipt) => {
    if (!user || workingActionId || receipt.undone || !receipt.undoAvailable) return;
    setWorkingActionId(receipt.id);
    try {
      const res = await undoAdminReceipt({ receipt, user, onRefresh });
      if (res.ok) {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== msgId) return m;
            return {
              ...m,
              receipts: (m.receipts || []).map((r) =>
                r.id === receipt.id ? { ...r, undone: true } : r,
              ),
            };
          }),
        );
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `adm_uerr_${Date.now()}`,
            role: 'assistant',
            text: res.error || 'Could not undo that change.',
            createdAt: Date.now(),
            error: true,
          },
        ]);
      }
    } finally {
      setWorkingActionId(null);
    }
  };

  const clearHistory = () => {
    setMessages([]);
    try {
      sessionStorage.removeItem(storageKeyFor(user?.uid));
    } catch {
      // ignore
    }
  };

  const openReportCount = reports.filter((r) => r.status === 'open').length;
  const suspendedCount = users.filter((u) => u.publicProfile.accountStatus === 'suspended').length;
  const activeAnnCount = announcements.filter((a) => a.active).length;

  return (
    <div className="flex flex-col h-[calc(100dvh-164px)] min-h-[480px] rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-6 py-3.5 bg-[var(--surface-panel)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[var(--accent)] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display font-bold text-sm sm:text-base text-[var(--text-primary)] truncate">
                Admin AI Operator
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                <ShieldCheck className="w-3 h-3" />
                Verified Admin
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {users.length} users · {suspendedCount} suspended · {openReportCount} open reports · {activeAnnCount} active announcements
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Admin AI model provider"
            value={selectedProvider}
            onChange={(e) => setSelectedProvider(e.target.value as AdminAiPreferredProvider)}
            disabled={busy}
            className="h-8 px-2.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[11px] font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] cursor-pointer"
          >
            <option value="auto">Auto (Best Available)</option>
            <option value="gemini">
              Gemini{providerStatus?.providers.gemini === false ? ' (Key needed)' : ' (Active)'}
            </option>
            <option value="groq">
              Groq 120B{providerStatus?.providers.groq ? ' (Active)' : ' (Fallback)'}
            </option>
            <option value="openrouter">
              OpenRouter Free{providerStatus?.providers.openrouter ? ' (Active)' : ' (Fallback)'}
            </option>
          </select>
          {systemConfig.maintenanceMode && (
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
              Maintenance On
            </span>
          )}
          {systemConfig.readOnlyMode && (
            <span className="px-2.5 py-1 rounded-lg bg-red-500/15 text-red-700 dark:text-red-300 text-[11px] font-semibold">
              Read-Only
            </span>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearHistory}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] text-xs font-medium text-[var(--text-secondary)] cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Chat Thread */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden chat-scroll px-4 sm:px-6 py-5 space-y-4">
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto py-8 sm:py-12 text-center space-y-6">
            <div className="w-14 h-14 rounded-3xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center mx-auto">
              <Sparkles className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-display font-bold text-lg sm:text-xl text-[var(--text-primary)]">
                Tell me what to update in your admin portal
              </h3>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
                I can change platform settings, update AI knowledge, publish announcements, manage users, and handle moderation reports—all with audit logging and one-click undo.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
              {STARTER_INSTRUCTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void sendInstruction(suggestion)}
                  disabled={busy}
                  className="group flex items-center justify-between gap-2 px-3.5 py-3 rounded-2xl bg-[var(--surface-subtle)] hover:bg-[var(--accent-soft)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  <span className="leading-snug">{suggestion}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--accent-text)] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex w-full min-w-0 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`min-w-0 max-w-[92%] sm:max-w-[82%] space-y-2.5 ${
                    isUser
                      ? 'rounded-2xl rounded-br-md px-4 py-2.5 bg-[var(--accent)] text-white shadow-xs'
                      : 'w-full'
                  }`}
                >
                  {isUser ? (
                    <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed">
                      {msg.text}
                    </p>
                  ) : (
                    <div
                      className={`rounded-2xl rounded-bl-md px-4 py-3 border min-w-0 overflow-hidden space-y-3 ${
                        msg.error
                          ? 'bg-red-500/10 border-red-500/30 text-[var(--text-primary)]'
                          : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-muted)]">
                        <div className="flex items-center gap-2">
                          <Bot className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>Admin AI</span>
                        </div>
                        {msg.modelUsed && (
                          <span className="px-2 py-0.5 rounded-md bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[10px] font-mono-tabular">
                            {msg.providerUsed ? `${msg.providerUsed} · ` : ''}{msg.modelUsed}
                          </span>
                        )}
                      </div>

                      {msg.providerNote && (
                        <p className="text-[11px] px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-200">
                          {msg.providerNote}
                        </p>
                      )}

                      {msg.text && (
                        <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
                          <AiMarkdownRenderer text={msg.text} />
                        </div>
                      )}

                      {/* Executed Action Receipt Cards */}
                      {msg.receipts && msg.receipts.length > 0 && (
                        <div className="space-y-2 pt-1">
                          {msg.receipts.map((rcpt) => (
                            <div
                              key={rcpt.id}
                              className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1.5 ${
                                rcpt.status === 'error'
                                  ? 'bg-red-500/10 border-red-500/30'
                                  : rcpt.undone
                                    ? 'bg-[var(--surface-panel)] border-[var(--border-hairline)] opacity-75'
                                    : 'bg-emerald-500/10 border-emerald-500/30'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                                  {rcpt.status === 'error' ? (
                                    <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  )}
                                  <span>{rcpt.undone ? `${rcpt.title} (Undone)` : rcpt.title}</span>
                                </div>
                                {rcpt.undoAvailable && !rcpt.undone && rcpt.status === 'success' && (
                                  <button
                                    type="button"
                                    disabled={workingActionId === rcpt.id}
                                    onClick={() => void handleUndo(msg.id, rcpt)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--surface-elevated)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
                                  >
                                    {workingActionId === rcpt.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <RotateCcw className="w-3 h-3" />
                                    )}
                                    Undo
                                  </button>
                                )}
                              </div>

                              {rcpt.changes && rcpt.changes.length > 0 ? (
                                <div className="space-y-1 pt-0.5">
                                  {rcpt.changes.map((ch) => (
                                    <div
                                      key={ch.key}
                                      className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)]"
                                    >
                                      <span className="font-medium text-[var(--text-primary)]">
                                        {ch.label}:
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-[var(--surface-elevated)] line-through opacity-75 break-all">
                                        {ch.before}
                                      </span>
                                      <ArrowRight className="w-3 h-3 shrink-0" />
                                      <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold break-all">
                                        {ch.after}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-[11px] text-[var(--text-secondary)] [overflow-wrap:anywhere]">
                                  {rcpt.summary}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Inline Confirmation Cards for Destructive Actions */}
                      {msg.confirmations && msg.confirmations.length > 0 && (
                        <div className="space-y-2 pt-1">
                          {msg.confirmations.map((conf) => (
                            <div
                              key={conf.id}
                              className={`rounded-xl border p-3.5 text-xs space-y-2.5 ${
                                conf.status === 'pending'
                                  ? 'bg-amber-500/10 border-amber-500/40'
                                  : conf.status === 'confirmed'
                                    ? 'bg-emerald-500/10 border-emerald-500/30'
                                    : conf.status === 'failed'
                                      ? 'bg-red-500/10 border-red-500/30'
                                      : 'bg-[var(--surface-panel)] border-[var(--border-hairline)] opacity-75'
                              }`}
                            >
                              <div className="flex items-start gap-2">
                                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                <div className="min-w-0 space-y-0.5">
                                  <p className="font-semibold text-[var(--text-primary)]">
                                    {conf.title}
                                  </p>
                                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed [overflow-wrap:anywhere]">
                                    {conf.description}
                                  </p>
                                </div>
                              </div>

                              {conf.status === 'pending' ? (
                                <div className="flex items-center gap-2 flex-wrap">
                                  <button
                                    type="button"
                                    disabled={workingActionId === conf.id}
                                    onClick={() => void handleConfirm(msg.id, conf)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    {workingActionId === conf.id && (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    )}
                                    {conf.dangerLabel}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={workingActionId === conf.id}
                                    onClick={() => handleCancelConfirmation(msg.id, conf.id)}
                                    className="px-3 py-1.5 rounded-lg bg-[var(--surface-elevated)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-medium cursor-pointer disabled:opacity-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                                  {conf.status === 'confirmed'
                                    ? 'Confirmed and applied.'
                                    : conf.status === 'cancelled'
                                      ? 'Cancelled — no changes made.'
                                      : conf.errorMessage || 'Action failed.'}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {busy && (
          <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] w-fit text-xs font-medium text-[var(--text-secondary)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)]" />
            <span>{statusLabel || 'Working…'}</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendInstruction();
        }}
        className="px-4 sm:px-6 py-3 bg-[var(--surface-panel)] border-t border-[var(--border-hairline)] shrink-0"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendInstruction();
              }
            }}
            rows={1}
            placeholder="Ask me to check stats, change any setting, publish an announcement, manage users…"
            className="flex-1 min-w-0 max-h-32 resize-none rounded-2xl px-4 py-2.5 bg-[var(--surface-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent)] focus:outline-none text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="h-[42px] px-4 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-45 transition-colors"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-[var(--text-muted)] px-1">
          Every change is logged in the Admin Audit Log. Destructive actions always ask for confirmation first.
        </p>
      </form>
    </div>
  );
}
