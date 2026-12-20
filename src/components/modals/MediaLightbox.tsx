import { Download, Sparkles, X } from 'lucide-react';
import { formatMessageTime } from '../../lib/formatTime';
import type { ChatMessage } from '../../types/chat';

interface MediaLightboxProps {
  message: ChatMessage;
  onClose: () => void;
  onAskAi?: (message: ChatMessage) => void;
}

export function MediaLightbox({ message, onClose, onAskAi }: MediaLightboxProps) {
  if (!message.mediaUrl) return null;

  return (
    <div
      role="dialog"
      aria-label="Image preview"
      onClick={onClose}
      className="fixed inset-0 z-[75] bg-black/88 backdrop-blur-xl flex flex-col justify-between p-4 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-3 text-white"
      >
        <div>
          <p className="text-sm font-semibold">{message.senderName}</p>
          <p className="text-xs text-slate-300">{formatMessageTime(message.createdAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          {onAskAi && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onAskAi(message);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-medium cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Ask AI
            </button>
          )}
          <a
            href={message.mediaUrl}
            download={`fortran_photo_${message.id}.webp`}
            className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
            aria-label="Download image"
          >
            <Download className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image preview"
            className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center min-h-0 py-4">
        <img
          src={message.mediaUrl}
          alt={message.text || 'Full image'}
          onClick={(e) => e.stopPropagation()}
          className="max-w-full max-h-full rounded-2xl object-contain shadow-2xl"
        />
      </div>

      {message.text && (
        <p className="text-center text-sm text-slate-100 max-w-2xl mx-auto">{message.text}</p>
      )}
    </div>
  );
}
