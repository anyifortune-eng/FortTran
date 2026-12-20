import { useRef, useState, type PointerEvent, type RefObject } from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  RefreshCw,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import type { NetworkQuality } from '../../context/CallContext';
import { formatDuration } from '../../lib/media';
import type { CallSession } from '../../types/chat';
import { Avatar } from '../Avatar';

interface ActiveCallScreenProps {
  call: CallSession;
  peerName: string;
  peerPhoto: string;
  connectionState: RTCPeerConnectionState;
  networkQuality: NetworkQuality;
  elapsedSeconds: number;
  isMinimized: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing: boolean;
  isSpeakerMuted: boolean;
  audioBlocked: boolean;
  hasRemoteVideo: boolean;
  hasLocalVideo: boolean;
  canFlipCamera: boolean;
  canScreenShare: boolean;
  audioOutputs: MediaDeviceInfo[];
  selectedAudioOutputId: string;
  remoteVideoRef: RefObject<HTMLVideoElement | null>;
  localVideoRef: RefObject<HTMLVideoElement | null>;
  onSelectAudioOutput: (deviceId: string) => void;
  onToggleSpeakerMute: () => void;
  onUnlockAudio: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  onReconnect: () => void;
  onToggleScreenShare: () => void;
  onSetMinimized: (minimized: boolean) => void;
  onEndCall: () => void;
}

export function ActiveCallScreen({
  call,
  peerName,
  peerPhoto,
  connectionState,
  networkQuality,
  elapsedSeconds,
  isMinimized,
  isMuted,
  isCameraOff,
  isScreenSharing,
  isSpeakerMuted,
  audioBlocked,
  hasRemoteVideo,
  hasLocalVideo,
  canFlipCamera,
  canScreenShare,
  audioOutputs,
  selectedAudioOutputId,
  remoteVideoRef,
  localVideoRef,
  onSelectAudioOutput,
  onToggleSpeakerMute,
  onUnlockAudio,
  onToggleMute,
  onToggleCamera,
  onFlipCamera,
  onReconnect,
  onToggleScreenShare,
  onSetMinimized,
  onEndCall,
}: ActiveCallScreenProps) {
  const [pipOffset, setPipOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );

  const handlePipPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pipOffset.x,
      origY: pipOffset.y,
    };
  };

  const handlePipPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPipOffset({
      x: Math.max(-280, Math.min(24, dragRef.current.origX + dx)),
      y: Math.max(-280, Math.min(24, dragRef.current.origY + dy)),
    });
  };

  const handlePipPointerUp = () => {
    dragRef.current = null;
  };

  const cycleSpeakerOutput = () => {
    if (audioOutputs.length > 1) {
      const idx = audioOutputs.findIndex((d) => d.deviceId === selectedAudioOutputId);
      const next = audioOutputs[(idx + 1) % audioOutputs.length];
      if (next) onSelectAudioOutput(next.deviceId);
      return;
    }
    onToggleSpeakerMute();
  };

  const activeSpeakerLabel =
    audioOutputs.length > 1
      ? audioOutputs.find((d) => d.deviceId === selectedAudioOutputId)?.label || 'Speaker'
      : isSpeakerMuted
        ? 'Audio off'
        : 'Speaker';

  const statusLabel =
    call.status === 'active'
      ? networkQuality === 'reconnecting'
        ? `Reconnecting · ${formatDuration(elapsedSeconds)}`
        : connectionState === 'connecting' || connectionState === 'new'
          ? `Connecting · ${formatDuration(elapsedSeconds)}`
          : formatDuration(elapsedSeconds)
      : 'Ringing...';

  const networkBadgeText =
    networkQuality === 'reconnecting'
      ? 'Reconnecting'
      : networkQuality === 'poor'
        ? 'Weak signal · Audio protected'
        : networkQuality === 'fair'
          ? 'Adapting quality'
          : 'HD · Encrypted';

  const networkBadgeColor =
    networkQuality === 'reconnecting'
      ? 'bg-amber-500/20 text-amber-200 border-amber-400/35'
      : networkQuality === 'poor'
        ? 'bg-orange-500/20 text-orange-200 border-orange-400/35'
        : 'bg-white/10 text-[#E6E0D6] border-white/15';

  if (isMinimized) {
    return (
      <div className="fixed top-4 right-4 z-[65] px-4 py-2.5 rounded-2xl backdrop-blur-2xl bg-[#191817]/95 border border-white/15 text-[#FAF9F5] shadow-2xl flex items-center gap-3">
        <Avatar name={peerName} photoURL={peerPhoto} size="sm" />
        <div className="min-w-0">
          <p className="text-xs font-semibold truncate max-w-[140px]">{peerName}</p>
          <p className="text-[11px] font-mono-tabular text-[#E08A6B]">{statusLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => onSetMinimized(false)}
          aria-label="Expand call window"
          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onEndCall}
          aria-label="End call"
          className="w-9 h-9 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center cursor-pointer"
        >
          <PhoneOff className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-label={`Active ${call.kind} call with ${peerName}`}
      className="fixed inset-0 z-[65] bg-[#141312]/96 backdrop-blur-2xl text-[#FAF9F5] flex flex-col justify-between p-4 sm:p-6 overflow-hidden"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_18%,rgba(217,119,87,0.18),transparent_62%)]" />

      {/* Top Bar */}
      <div className="relative z-10 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#E08A6B]">
            FortTran {call.kind === 'video' ? 'Video Call' : 'Voice Call'}
          </p>
          <h2 className="font-display text-lg sm:text-xl font-semibold mt-0.5">{peerName}</h2>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <p className="text-xs font-mono-tabular text-[#B8B2A6]">{statusLabel}</p>
            {call.status === 'active' && (
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${networkBadgeColor}`}
              >
                <Wifi className="w-3 h-3" />
                {networkBadgeText}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {call.status === 'active' &&
            (networkQuality === 'reconnecting' ||
              networkQuality === 'poor' ||
              connectionState === 'connecting' ||
              connectionState === 'failed') && (
              <button
                type="button"
                onClick={onReconnect}
                title="Refresh call route"
                aria-label="Refresh call route"
                className="h-10 px-3 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reconnect</span>
              </button>
            )}
          <button
            type="button"
            onClick={() => onSetMinimized(true)}
            aria-label="Minimize call"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition-colors"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {audioBlocked && (
        <div className="relative z-10 mx-auto mt-2">
          <button
            type="button"
            onClick={onUnlockAudio}
            className="px-4 py-2 rounded-full bg-[#D97757] hover:bg-[#C66142] text-white text-xs font-semibold shadow-lg cursor-pointer"
          >
            Tap to enable call audio
          </button>
        </div>
      )}

      {/* Center Media Stage */}
      <div className="relative z-10 flex-1 my-4 flex items-center justify-center min-h-0">
        {call.kind === 'video' && hasRemoteVideo ? (
          <div className="relative w-full max-w-4xl h-full max-h-[72vh] rounded-3xl overflow-hidden bg-[#1D1B19] border border-white/10 shadow-2xl">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            {hasLocalVideo && (
              <div
                onPointerDown={handlePipPointerDown}
                onPointerMove={handlePipPointerMove}
                onPointerUp={handlePipPointerUp}
                onPointerCancel={handlePipPointerUp}
                style={{ transform: `translate3d(${pipOffset.x}px, ${pipOffset.y}px, 0)` }}
                title="Drag to reposition"
                className="absolute right-3 bottom-3 w-28 sm:w-40 aspect-video rounded-2xl overflow-hidden border border-white/25 bg-[#141312] shadow-xl cursor-grab active:cursor-grabbing touch-none"
              >
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${
                    isScreenSharing ? '' : '-scale-x-100'
                  } ${isCameraOff && !isScreenSharing ? 'opacity-20' : ''}`}
                />
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center text-center gap-4">
            <div className="relative p-2.5 rounded-full bg-gradient-to-br from-[#D97757]/30 to-[#E08A6B]/10 border border-[#D97757]/35 shadow-[0_0_50px_rgba(217,119,87,0.22)]">
              <Avatar name={peerName} photoURL={peerPhoto} size="lg" />
            </div>
            <div>
              <p className="text-xl font-semibold">{peerName}</p>
              <p className="text-sm font-mono-tabular text-[#B8B2A6] mt-1">
                {call.status === 'active'
                  ? networkQuality === 'reconnecting'
                    ? `Reconnecting · ${formatDuration(elapsedSeconds)}`
                    : `Connected · ${formatDuration(elapsedSeconds)}`
                  : 'Ringing...'}
              </p>
            </div>
            {call.kind === 'video' && hasLocalVideo && (
              <div className="w-44 aspect-video rounded-2xl overflow-hidden border border-white/20 bg-[#1D1B19] shadow-lg mt-2">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${isScreenSharing ? '' : '-scale-x-100'}`}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="relative z-10 flex items-center justify-center">
        <div className="px-3.5 sm:px-4 py-3 rounded-3xl bg-white/10 backdrop-blur-2xl border border-white/15 flex items-center gap-2.5 sm:gap-3.5 shadow-2xl">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isMuted ? 'bg-[#FAF9F5] text-[#191817]' : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={cycleSpeakerOutput}
            aria-label={activeSpeakerLabel}
            title={activeSpeakerLabel}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isSpeakerMuted
                ? 'bg-[#FAF9F5] text-[#191817]'
                : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {isSpeakerMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          {call.kind === 'video' && (
            <button
              type="button"
              onClick={onToggleCamera}
              aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
              title={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isCameraOff
                  ? 'bg-[#FAF9F5] text-[#191817]'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {isCameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>
          )}

          {call.kind === 'video' && canFlipCamera && !isScreenSharing && (
            <button
              type="button"
              onClick={onFlipCamera}
              aria-label="Switch camera"
              title="Switch camera"
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <SwitchCamera className="w-5 h-5" />
            </button>
          )}

          {call.kind === 'video' && canScreenShare && (
            <button
              type="button"
              onClick={onToggleScreenShare}
              aria-label={isScreenSharing ? 'Stop screen share' : 'Share screen'}
              title={isScreenSharing ? 'Stop screen share' : 'Share screen'}
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isScreenSharing
                  ? 'bg-[#D97757] text-white'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {isScreenSharing ? (
                <MonitorOff className="w-5 h-5" />
              ) : (
                <MonitorUp className="w-5 h-5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onEndCall}
            aria-label="End call"
            title="End call"
            className="w-14 h-11 sm:h-12 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
          >
            <PhoneOff className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
