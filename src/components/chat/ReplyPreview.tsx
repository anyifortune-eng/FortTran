import { FileText, Film, X } from 'lucide-react';
import type { ChatMessage } from '../../types/chat';

export interface PendingAttachmentState {
  kind: 'image' | 'document' | 'video';
  dataUrl: string;
  mimeType: string;
  fileName?: string;
  fileSizeLabel?: string;
  /** Original file, uploaded to the media host on send (large files, videos). */
  file?: File;
}

interface ReplyPreviewProps {
  replyTo: ChatMessage | null;
  editingMsg: ChatMessage | null;
  pendingAttachment: PendingAttachmentState | null;
  onClearReplyOrEdit: () => void;
  onClearAttachment: () => void;
}

export function ReplyPreview({
  replyTo,
  editingMsg,
  pendingAttachment,
  onClearReplyOrEdit,
  onClearAttachment,
}: ReplyPreviewProps) {
  return (
    <>
      {pendingAttachment && (
        <div className="mx-3 mb-1.5 p-2.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0 shadow-sm z-10">
          <div className="flex items-center gap-3 min-w-0">
            {pendingAttachment.kind === 'image' ? (
              <img
                src={pendingAttachment.dataUrl}
                alt="Selected photo"
                className="w-12 h-12 rounded-xl object-cover border border-[var(--border-hairline)] shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                {pendingAttachment.kind === 'video' ? (
                  <Film className="w-5 h-5" />
                ) : (
                  <FileText className="w-5 h-5" />
                )}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {pendingAttachment.kind === 'image'
                  ? 'Photo ready to send'
                  : pendingAttachment.fileName ||
                    (pendingAttachment.kind === 'video' ? 'Video ready' : 'Document ready')}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {pendingAttachment.kind === 'image'
                  ? 'Add a caption below or press send'
                  : `${pendingAttachment.fileSizeLabel || 'File'} · Add a note or press send`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearAttachment}
            aria-label="Remove attachment"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {(replyTo || editingMsg) && (
        <div className="mx-3 mb-1.5 px-3 py-2 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0 shadow-sm z-10">
          <div className="min-w-0 flex-1 pl-2.5 border-l-2 border-[var(--accent)]">
            <p className="text-xs font-semibold text-[var(--accent-text)] truncate">
              {editingMsg ? 'Editing message' : replyTo?.senderName}
            </p>
            <p className="text-xs text-[var(--text-secondary)] truncate">
              {editingMsg
                ? editingMsg.text
                : replyTo?.type === 'poll'
                  ? `Poll: ${replyTo.pollQuestion}`
                  : replyTo?.type === 'image'
                    ? replyTo.text || 'Photo'
                    : replyTo?.type === 'audio'
                      ? 'Voice note'
                      : replyTo?.text}
            </p>
          </div>
          <button
            type="button"
            onClick={onClearReplyOrEdit}
            aria-label="Cancel reply or edit"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
}
