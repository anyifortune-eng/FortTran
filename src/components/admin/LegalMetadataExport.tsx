import { useState } from 'react';
import { Download, FileJson, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  adminLogComplianceExport,
  type AdminUserRecord,
} from '../../services/adminAndReportService';

interface LegalMetadataExportProps {
  users: AdminUserRecord[];
  onExported: () => Promise<void>;
}

export function LegalMetadataExport({ users, onExported }: LegalMetadataExportProps) {
  const { user, profile } = useAuth();
  const [selectedUid, setSelectedUid] = useState<string>(users[0]?.publicProfile.uid ?? '');
  const [exporting, setExporting] = useState(false);

  const selected = users.find((u) => u.publicProfile.uid === selectedUid) ?? users[0] ?? null;

  const buildPacket = (rec: AdminUserRecord) => ({
    exportedAt: new Date().toISOString(),
    exportedBy: user?.email || profile?.handle || 'admin',
    complianceNote:
      'Sanitized non-message account metadata export. End-to-end encrypted direct message plaintext is held solely on user devices.',
    subject: {
      uid: rec.publicProfile.uid,
      displayName: rec.publicProfile.displayName,
      handle: `@${rec.publicProfile.handle}`,
      email: rec.privateUser?.email || null,
      phoneNumber: rec.privateUser?.phoneNumber || null,
      accountStatus: rec.publicProfile.accountStatus ?? 'active',
      warningCount: rec.publicProfile.warningCount ?? 0,
      hasEncryptionIdentityKey: Boolean(rec.publicProfile.publicKey),
      createdAt: rec.publicProfile.createdAt?.toDate().toISOString() ?? null,
      lastSeen: rec.publicProfile.lastSeen?.toDate().toISOString() ?? null,
    },
  });

  const handleExport = async (format: 'json' | 'csv') => {
    if (!selected || !user || !profile || exporting) return;
    setExporting(true);
    try {
      const packet = buildPacket(selected);
      let content = '';
      let mime = 'application/json;charset=utf-8';
      if (format === 'json') {
        content = JSON.stringify(packet, null, 2);
      } else {
        mime = 'text/csv;charset=utf-8';
        const headers = Object.keys(packet.subject);
        const values = headers.map((k) => {
          const val = String((packet.subject as Record<string, unknown>)[k] ?? '');
          return `"${val.replace(/"/g, '""')}"`;
        });
        content = `${headers.join(',')}\n${values.join(',')}\n`;
      }

      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fortran-metadata-${selected.publicProfile.handle}.${format}`;
      a.click();
      URL.revokeObjectURL(url);

      await adminLogComplianceExport({
        adminUid: user.uid,
        adminEmail: user.email || profile.handle,
        targetUid: selected.publicProfile.uid,
        format,
      });
      await onExported();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div className="p-4 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/20 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[var(--accent-text)] shrink-0 mt-0.5" />
        <p className="text-xs text-[var(--text-primary)] leading-relaxed">
          Export sanitized account metadata packets (UID, handle, contact identifiers, account status, warning count, and timestamps) for lawful compliance requests. Every export is logged in the immutable audit trail.
        </p>
      </div>

      <div className="p-5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] space-y-4">
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
            Select User Account
          </label>
          <select
            value={selected?.publicProfile.uid ?? ''}
            onChange={(e) => setSelectedUid(e.target.value)}
            className="w-full h-10 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          >
            {users.map((u) => (
              <option key={u.publicProfile.uid} value={u.publicProfile.uid}>
                {u.publicProfile.displayName} (@{u.publicProfile.handle}) —{' '}
                {u.privateUser?.email || u.publicProfile.uid.slice(0, 10)}
              </option>
            ))}
          </select>
        </div>

        {selected && (
          <pre className="p-3.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[11px] font-mono-tabular text-[var(--text-primary)] overflow-x-auto">
            {JSON.stringify(buildPacket(selected), null, 2)}
          </pre>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!selected || exporting}
            onClick={() => void handleExport('json')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            <FileJson className="w-4 h-4" />
            Export JSON Packet
          </button>

          <button
            type="button"
            disabled={!selected || exporting}
            onClick={() => void handleExport('csv')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
            <Download className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            Export CSV
          </button>
        </div>
      </div>
    </div>
  );
}
