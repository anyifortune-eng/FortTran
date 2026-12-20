import { Phone, PhoneOff, Video } from 'lucide-react';
import type { CallSession } from '../../types/chat';
import { Avatar } from '../Avatar';

interface IncomingCallModalProps {
  call: CallSession;
  onAccept: () => void;
  onDecline: () => void;
}

export function IncomingCallModal({ call, onAccept, onDecline }: IncomingCallModalProps) {
  return (
    <div
      role="dialog"
      aria-label={`Incoming ${call.kind} call from ${call.callerName}`}
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[65] w-[calc(100%-1.5rem)] max-w-md p-4 rounded-3xl backdrop-blur-2xl bg-[#191817]/95 border border-[#D97757]/40 text-[#FAF9F5] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.65)] flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative shrink-0">
          <span
            aria-hidden="true"
            className="absolute -inset-1 rounded-full bg-[#D97757]/30 animate-ping"
          />
          <Avatar name={call.callerName} photoURL={call.callerPhotoURL} size="md" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E08A6B]">
            Incoming {call.kind === 'video' ? 'Video' : 'Voice'} Call
          </p>
          <p className="text-base font-semibold truncate">{call.callerName}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onDecline}
          aria-label="Decline call"
          className="w-11 h-11 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shadow-md cursor-pointer transition-colors"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={onAccept}
          aria-label="Accept call"
          className="w-11 h-11 rounded-full bg-[#D97757] hover:bg-[#C66142] text-white flex items-center justify-center shadow-md cursor-pointer transition-colors"
        >
          {call.kind === 'video' ? (
            <Video className="w-5 h-5" />
          ) : (
            <Phone className="w-5 h-5" />
          )}
        </button>
      </div>
    </div>
  );
}
