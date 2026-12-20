import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCall } from '../context/CallContext';
import { ActiveCallScreen } from './calls/ActiveCallScreen';
import { IncomingCallModal } from './calls/IncomingCallModal';

type AudioElementWithSink = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

export function CallOverlay() {
  const { profile, systemConfig } = useAuth();
  const {
    activeCall,
    incomingCall,
    localStream,
    remoteStream,
    callError,
    connectionState,
    networkQuality,
    isMuted,
    isCameraOff,
    isScreenSharing,
    isMinimized,
    canFlipCamera,
    elapsedSeconds,
    acceptIncomingCall,
    declineIncomingCall,
    endActiveCall,
    toggleMute,
    toggleCamera,
    flipCamera,
    reconnectCall,
    toggleScreenShare,
    setMinimized,
    clearCallError,
  } = useCall();

  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState('');
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const canScreenShare =
    systemConfig.allowScreenShare &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices);

  const hasRemoteVideo = Boolean(
    remoteStream && remoteStream.getVideoTracks().some((t) => t.readyState === 'live'),
  );
  const hasLocalVideo = Boolean(
    localStream && localStream.getVideoTracks().some((t) => t.readyState === 'live'),
  );

  useEffect(() => {
    if (!activeCall || !navigator.mediaDevices?.enumerateDevices) return;
    void navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        const outputs = devices.filter((d) => d.kind === 'audiooutput');
        setAudioOutputs(outputs);
        if (outputs.length > 0 && !selectedAudioOutputId) {
          setSelectedAudioOutputId(outputs[0].deviceId);
        }
      })
      .catch(() => {});
  }, [activeCall, selectedAudioOutputId]);

  useEffect(() => {
    const audioEl = remoteAudioRef.current as AudioElementWithSink | null;
    if (audioEl) {
      if (audioEl.srcObject !== (remoteStream ?? null)) {
        audioEl.srcObject = remoteStream ?? null;
      }
      audioEl.muted = isSpeakerMuted;
      audioEl.volume = 1;
      if (selectedAudioOutputId && typeof audioEl.setSinkId === 'function') {
        void audioEl.setSinkId(selectedAudioOutputId).catch(() => {});
      }
      if (remoteStream && remoteStream.getAudioTracks().length > 0) {
        void audioEl
          .play()
          .then(() => setAudioBlocked(false))
          .catch(() => setAudioBlocked(true));
      } else {
        setAudioBlocked(false);
      }
    }

    const videoEl = remoteVideoRef.current;
    if (videoEl) {
      if (videoEl.srcObject !== (remoteStream ?? null)) {
        videoEl.srcObject = remoteStream ?? null;
      }
      if (remoteStream && hasRemoteVideo) {
        void videoEl.play().catch(() => {});
      }
    }
  }, [
    remoteStream,
    hasRemoteVideo,
    activeCall?.callId,
    isMinimized,
    isSpeakerMuted,
    selectedAudioOutputId,
  ]);

  useEffect(() => {
    const localEl = localVideoRef.current;
    if (localEl) {
      if (localEl.srcObject !== (localStream ?? null)) {
        localEl.srcObject = localStream ?? null;
      }
      if (localStream && hasLocalVideo) {
        void localEl.play().catch(() => {});
      }
    }
  }, [localStream, hasLocalVideo, hasRemoteVideo, activeCall?.callId, isMinimized]);

  const handleUnlockAudio = () => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    audioEl.muted = false;
    setIsSpeakerMuted(false);
    void audioEl
      .play()
      .then(() => setAudioBlocked(false))
      .catch(() => {});
  };

  const peerName = activeCall
    ? activeCall.callerUid === profile?.uid
      ? activeCall.calleeName
      : activeCall.callerName
    : '';
  const peerPhoto = activeCall
    ? activeCall.callerUid === profile?.uid
      ? activeCall.calleePhotoURL
      : activeCall.callerPhotoURL
    : '';

  return (
    <>
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        className="fixed w-0 h-0 opacity-0 pointer-events-none"
      />

      {callError && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[70] max-w-sm w-[calc(100%-2rem)] px-4 py-3 rounded-2xl backdrop-blur-2xl bg-[#191817]/95 border border-white/15 text-[#FAF9F5] shadow-2xl flex items-center justify-between gap-3">
          <span className="text-xs font-medium leading-snug">{callError}</span>
          <button
            type="button"
            onClick={clearCallError}
            aria-label="Dismiss call notification"
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {incomingCall && !activeCall && (
        <IncomingCallModal
          call={incomingCall}
          onAccept={() => void acceptIncomingCall()}
          onDecline={() => void declineIncomingCall()}
        />
      )}

      {activeCall && (
        <ActiveCallScreen
          call={activeCall}
          peerName={peerName}
          peerPhoto={peerPhoto}
          connectionState={connectionState}
          networkQuality={networkQuality}
          elapsedSeconds={elapsedSeconds}
          isMinimized={isMinimized}
          isMuted={isMuted}
          isCameraOff={isCameraOff}
          isScreenSharing={isScreenSharing}
          isSpeakerMuted={isSpeakerMuted}
          audioBlocked={audioBlocked}
          hasRemoteVideo={hasRemoteVideo}
          hasLocalVideo={hasLocalVideo}
          canFlipCamera={canFlipCamera}
          canScreenShare={canScreenShare}
          audioOutputs={audioOutputs}
          selectedAudioOutputId={selectedAudioOutputId}
          remoteVideoRef={remoteVideoRef}
          localVideoRef={localVideoRef}
          onSelectAudioOutput={(id) => {
            setSelectedAudioOutputId(id);
            setIsSpeakerMuted(false);
          }}
          onToggleSpeakerMute={() => setIsSpeakerMuted((v) => !v)}
          onUnlockAudio={handleUnlockAudio}
          onToggleMute={toggleMute}
          onToggleCamera={toggleCamera}
          onFlipCamera={() => void flipCamera()}
          onReconnect={() => void reconnectCall()}
          onToggleScreenShare={() => void toggleScreenShare()}
          onSetMinimized={setMinimized}
          onEndCall={() => void endActiveCall()}
        />
      )}
    </>
  );
}
