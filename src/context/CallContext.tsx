import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { formatDuration } from '../lib/media';
import {
  playCallConnectedChime,
  playCallEndedTone,
  playCallRing,
  playCallRingback,
  unlockAudioPlayback,
} from '../lib/sound';
import {
  addIceCandidateDoc,
  answerCallOffer,
  createCallOffer,
  fetchIceServersWithCache,
  getInstantFallbackRtcConfig,
  makeCallId,
  negotiateCallProvider,
  recordCallUsageMinutes,
  setCallTerminalStatus,
  subscribeIceCandidates,
  subscribeSingleCall,
  subscribeUserCalls,
  updateCallIceRestartAnswer,
  updateCallIceRestartOffer,
} from '../services/callService';
import { sendCallLogMessage } from '../services/chatService';
import type { CallKind, CallSession, PublicProfile } from '../types/chat';
import { useAuth } from './AuthContext';

export type NetworkQuality = 'good' | 'fair' | 'poor' | 'reconnecting';

interface CallContextValue {
  activeCall: CallSession | null;
  incomingCall: CallSession | null;
  recentCalls: CallSession[];
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  callError: string | null;
  connectionState: RTCPeerConnectionState;
  networkQuality: NetworkQuality;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing: boolean;
  isMinimized: boolean;
  canFlipCamera: boolean;
  elapsedSeconds: number;
  startCall: (peer: PublicProfile, chatId: string, kind: CallKind) => Promise<void>;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => Promise<void>;
  endActiveCall: () => Promise<void>;
  toggleMute: () => void;
  toggleCamera: () => void;
  flipCamera: () => Promise<void>;
  reconnectCall: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  setMinimized: (minimized: boolean) => void;
  clearCallError: () => void;
}

const CallContext = createContext<CallContextValue | null>(null);

function tuneRtpParameters(pc: RTCPeerConnection, videoMaxBps: number, audioMaxBps = 44_000) {
  for (const sender of pc.getSenders()) {
    if (!sender.track) continue;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      if (sender.track.kind === 'video') {
        params.degradationPreference = 'maintain-framerate';
        params.encodings[0].maxBitrate = videoMaxBps;
        params.encodings[0].priority = 'medium';
      } else if (sender.track.kind === 'audio') {
        params.encodings[0].maxBitrate = audioMaxBps;
        params.encodings[0].priority = 'high';
      }
      void sender.setParameters(params).catch(() => {});
    } catch {
      // Browser may ignore specific fields
    }
  }
}

function mapMediaError(err: unknown, kind: CallKind): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name);
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return kind === 'video'
        ? 'Camera or microphone permission was denied. Allow access in your browser site settings.'
        : 'Microphone permission was denied. Allow microphone access in your browser site settings.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return kind === 'video'
        ? 'No working microphone or camera was found on this device.'
        : 'No working microphone was found on this device.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Your microphone or camera is currently in use by another app or tab.';
    }
  }
  return err instanceof Error
    ? err.message
    : 'Could not start call. Check microphone/camera permissions.';
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { authReady, user, profile, systemConfig } = useAuth();
  const [recentCalls, setRecentCalls] = useState<CallSession[]>([]);
  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [callError, setCallError] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<RTCPeerConnectionState>('new');
  const [networkQuality, setNetworkQuality] = useState<NetworkQuality>('good');
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [canFlipCamera, setCanFlipCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteMediaRef = useRef<MediaStream | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const pendingRemoteCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingLocalCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const callDocPersistedRef = useRef(false);
  const remoteDescSetRef = useRef(false);
  const callRoleRef = useRef<'caller' | 'callee' | null>(null);
  const activeCallRef = useRef<CallSession | null>(null);
  const lastRemoteOfferRef = useRef<string>('');
  const lastRemoteAnswerRef = useRef<string>('');
  const lastRestartAtRef = useRef<number>(0);
  const disconnectTimerRef = useRef<number | null>(null);
  const statsIntervalRef = useRef<number | null>(null);
  const unsubCallRef = useRef<(() => void) | null>(null);
  const unsubCandidatesRef = useRef<(() => void) | null>(null);
  const ringTimerRef = useRef<number | null>(null);
  const ringbackTimerRef = useRef<number | null>(null);
  const connectedTonePlayedRef = useRef(false);
  const dismissedIncomingRef = useRef<Set<string>>(new Set());
  const elapsedRef = useRef(0);
  const loggedCallIdsRef = useRef<Set<string>>(new Set());

  const maxVideoBps = Math.max(250_000, Math.min(2_500_000, (systemConfig.callMaxVideoKbps || 950) * 1000));
  const ringTimeoutMs = Math.max(15, Math.min(120, systemConfig.callRingTimeoutSec || 42)) * 1000;

  const uid = profile?.uid ?? null;

  useEffect(() => {
    elapsedRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  // Pre-warm dynamic ICE/TURN servers cleanly once authenticated so calling has zero startup lag
  useEffect(() => {
    if (!authReady || !uid) return;
    void fetchIceServersWithCache();
  }, [authReady, uid]);

  const cleanupPeerResources = useCallback(() => {
    if (unsubCallRef.current) {
      unsubCallRef.current();
      unsubCallRef.current = null;
    }
    if (unsubCandidatesRef.current) {
      unsubCandidatesRef.current();
      unsubCandidatesRef.current = null;
    }
    if (ringTimerRef.current) {
      window.clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (ringbackTimerRef.current) {
      window.clearInterval(ringbackTimerRef.current);
      ringbackTimerRef.current = null;
    }
    connectedTonePlayedRef.current = false;
    if (disconnectTimerRef.current) {
      window.clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    if (statsIntervalRef.current) {
      window.clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }
    if (screenTrackRef.current) {
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onicecandidate = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    remoteMediaRef.current = null;
    pendingRemoteCandidatesRef.current = [];
    pendingLocalCandidatesRef.current = [];
    callDocPersistedRef.current = false;
    remoteDescSetRef.current = false;
    callRoleRef.current = null;
    lastRemoteOfferRef.current = '';
    lastRemoteAnswerRef.current = '';
    lastRestartAtRef.current = 0;
    setConnectionState('new');
    setNetworkQuality('good');
    setLocalStream(null);
    setRemoteStream(null);
    setIsMuted(false);
    setIsCameraOff(false);
    setIsScreenSharing(false);
    setIsMinimized(false);
    setCanFlipCamera(false);
    setFacingMode('user');
    setElapsedSeconds(0);
  }, []);

  useEffect(() => {
    return () => {
      cleanupPeerResources();
    };
  }, [cleanupPeerResources]);

  // Subscribe to all calls involving the signed-in user
  useEffect(() => {
    if (!authReady || !uid) {
      setRecentCalls([]);
      setIncomingCall(null);
      return;
    }
    return subscribeUserCalls(uid, (calls) => {
      setRecentCalls(calls);
      const now = Date.now();
      const ringing = calls.find((c) => {
        if (c.calleeUid !== uid || c.status !== 'ringing') return false;
        if (dismissedIncomingRef.current.has(c.callId)) return false;
        const createdMs = c.createdAt?.toMillis() ?? now;
        return now - createdMs < 60_000;
      });

      if (ringing && activeCallRef.current?.callId !== ringing.callId) {
        setIncomingCall(ringing);
      } else if (!ringing) {
        setIncomingCall(null);
      }
    });
  }, [authReady, uid]);

  // Play gentle incoming ringtone every 3.2s while incomingCall banner is open
  useEffect(() => {
    if (!incomingCall) {
      if (ringTimerRef.current) {
        window.clearInterval(ringTimerRef.current);
        ringTimerRef.current = null;
      }
      return;
    }
    playCallRing();
    ringTimerRef.current = window.setInterval(() => {
      playCallRing();
    }, 3200);
    return () => {
      if (ringTimerRef.current) {
        window.clearInterval(ringTimerRef.current);
        ringTimerRef.current = null;
      }
    };
  }, [incomingCall]);

  // Play gentle outgoing ringback tone every 3.4s while caller is waiting for callee answer
  useEffect(() => {
    const isOutgoingRinging =
      Boolean(activeCall && activeCall.status === 'ringing' && callRoleRef.current === 'caller');
    if (!isOutgoingRinging) {
      if (ringbackTimerRef.current) {
        window.clearInterval(ringbackTimerRef.current);
        ringbackTimerRef.current = null;
      }
      return;
    }
    playCallRingback();
    ringbackTimerRef.current = window.setInterval(() => {
      playCallRingback();
    }, 3400);
    return () => {
      if (ringbackTimerRef.current) {
        window.clearInterval(ringbackTimerRef.current);
        ringbackTimerRef.current = null;
      }
    };
  }, [activeCall?.callId, activeCall?.status]);

  // Call duration timer while active
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'active') {
      setElapsedSeconds(0);
      return;
    }
    const startMs = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startMs) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCall?.callId, activeCall?.status]);

  // Auto-miss unanswered outgoing call after configurable timeout
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'ringing' || callRoleRef.current !== 'caller') return;
    const timeout = window.setTimeout(() => {
      if (profile && !loggedCallIdsRef.current.has(activeCall.callId)) {
        loggedCallIdsRef.current.add(activeCall.callId);
        void sendCallLogMessage({
          chatId: activeCall.chatId,
          sender: profile,
          summaryText: `Missed ${activeCall.kind} call`,
          peerUid: activeCall.calleeUid,
        });
      }
      playCallEndedTone();
      void setCallTerminalStatus(activeCall.callId, 'missed');
      cleanupPeerResources();
      setActiveCall(null);
    }, ringTimeoutMs);
    return () => window.clearTimeout(timeout);
  }, [activeCall, profile, ringTimeoutMs, cleanupPeerResources]);

  // Trigger automatic ICE restart to survive Wi-Fi / 4G switches or momentary drops
  const triggerIceRestart = useCallback(async (force = false) => {
    const pc = pcRef.current;
    const current = activeCallRef.current;
    if (!pc || !current || current.status !== 'active') return;
    if (pc.signalingState !== 'stable') return;

    const now = Date.now();
    if (!force && now - lastRestartAtRef.current < 3800) return;
    lastRestartAtRef.current = now;

    setNetworkQuality('reconnecting');

    try {
      if (callRoleRef.current === 'caller') {
        if (typeof pc.restartIce === 'function') {
          pc.restartIce();
        }
        const offer = await pc.createOffer({ iceRestart: true });
        await pc.setLocalDescription(offer);
        await updateCallIceRestartOffer(current.callId, JSON.stringify(offer));
      } else {
        // Callee can re-gather local candidates immediately; caller handles SDP restart offer
        if (typeof pc.restartIce === 'function') {
          pc.restartIce();
        }
      }
    } catch {
      // Non-fatal; next interval or manual reconnect can retry
    }
  }, []);

  // Automatically recover when browser network comes back online
  useEffect(() => {
    if (!activeCall) return;
    const onOnline = () => {
      void triggerIceRestart(true);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [activeCall, triggerIceRestart]);

  // Monitor live WebRTC stats (RTT + packet loss) & auto-adapt video bitrate so voice never drops
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'active') return;
    statsIntervalRef.current = window.setInterval(() => {
      const pc = pcRef.current;
      if (!pc || pc.connectionState === 'closed') return;
      if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
        setNetworkQuality('reconnecting');
        return;
      }

      void pc
        .getStats()
        .then((report) => {
          let rttMs = 0;
          let packetsLost = 0;
          let packetsReceived = 0;
          report.forEach((stat) => {
            if (stat.type === 'candidate-pair' && (stat as RTCIceCandidatePairStats).state === 'succeeded') {
              const pair = stat as RTCIceCandidatePairStats;
              if (typeof pair.currentRoundTripTime === 'number') {
                rttMs = pair.currentRoundTripTime * 1000;
              }
            }
            if (stat.type === 'inbound-rtp' && (stat as RTCInboundRtpStreamStats).kind === 'audio') {
              const inbound = stat as RTCInboundRtpStreamStats;
              packetsLost += inbound.packetsLost || 0;
              packetsReceived += inbound.packetsReceived || 0;
            }
          });

          const total = packetsLost + packetsReceived;
          const lossRatio = total > 20 ? packetsLost / total : 0;

          if (rttMs > 420 || lossRatio > 0.06) {
            setNetworkQuality('poor');
            // Drop video bitrate cleanly to protect voice clarity on weak mobile networks
            tuneRtpParameters(pc, Math.min(maxVideoBps, 280_000), 32_000);
          } else if (rttMs > 200 || lossRatio > 0.025) {
            setNetworkQuality('fair');
            tuneRtpParameters(pc, Math.min(maxVideoBps, 550_000), 40_000);
          } else {
            setNetworkQuality('good');
            tuneRtpParameters(pc, maxVideoBps, 48_000);
          }
        })
        .catch(() => {});
    }, 2500);

    return () => {
      if (statsIntervalRef.current) {
        window.clearInterval(statsIntervalRef.current);
        statsIntervalRef.current = null;
      }
    };
  }, [activeCall?.callId, activeCall?.status, maxVideoBps]);

  const acquireUserMedia = async (
    kind: CallKind,
    preferredFacing: 'user' | 'environment' = 'user',
  ): Promise<{ stream: MediaStream; fellBackToAudio: boolean }> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone/camera access requires HTTPS or a modern browser.');
    }

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video:
          kind === 'video'
            ? {
                width: { ideal: 960, max: 1280 },
                height: { ideal: 540, max: 720 },
                frameRate: { ideal: 24, max: 30 },
                facingMode: preferredFacing,
              }
            : false,
      });

      if (kind === 'video' && navigator.mediaDevices.enumerateDevices) {
        void navigator.mediaDevices
          .enumerateDevices()
          .then((devs) => {
            const cams = devs.filter((d) => d.kind === 'videoinput');
            setCanFlipCamera(cams.length > 1);
          })
          .catch(() => {});
      }
      return { stream, fellBackToAudio: false };
    } catch (err) {
      if (kind === 'video') {
        // Fallback smoothly to voice-only if camera hardware is unavailable or busy
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({
            audio: audioConstraints,
            video: false,
          });
          return { stream: audioStream, fellBackToAudio: true };
        } catch {
          throw err;
        }
      }
      throw err;
    }
  };

  const flushLocalCandidates = useCallback(
    async (callId: string, role: 'caller' | 'callee', senderUid: string) => {
      const queue = pendingLocalCandidatesRef.current;
      pendingLocalCandidatesRef.current = [];
      if (queue.length === 0) return;
      await Promise.allSettled(
        queue.map((cand) =>
          addIceCandidateDoc({
            callId,
            role,
            senderUid,
            candidate: cand,
          }),
        ),
      );
    },
    [],
  );

  const flushRemoteCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queue = pendingRemoteCandidatesRef.current;
    pendingRemoteCandidatesRef.current = [];
    for (const cand of queue) {
      await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
    }
  }, []);

  const attachPeerListeners = useCallback(
    (pc: RTCPeerConnection, callId: string, role: 'caller' | 'callee', senderUid: string) => {
      const inbound = new MediaStream();
      remoteMediaRef.current = inbound;
      setRemoteStream(inbound);

      const publishRemoteTracks = () => {
        if (!remoteMediaRef.current) return;
        setRemoteStream(new MediaStream(remoteMediaRef.current.getTracks()));
      };

      pc.ontrack = (event) => {
        const track = event.track;
        if (event.streams && event.streams[0]) {
          for (const t of event.streams[0].getTracks()) {
            if (!inbound.getTracks().some((existing) => existing.id === t.id)) {
              inbound.addTrack(t);
            }
          }
        }
        if (track && !inbound.getTracks().some((existing) => existing.id === track.id)) {
          inbound.addTrack(track);
        }
        if (track) {
          track.onunmute = publishRemoteTracks;
          track.onmute = publishRemoteTracks;
          track.onended = publishRemoteTracks;
        }
        publishRemoteTracks();
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const candJson = event.candidate.toJSON();
        if (!callDocPersistedRef.current) {
          pendingLocalCandidatesRef.current.push(candJson);
          return;
        }
        void addIceCandidateDoc({
          callId,
          role,
          senderUid,
          candidate: candJson,
        });
      };

      pc.onconnectionstatechange = () => {
        setConnectionState(pc.connectionState);
        if (pc.connectionState === 'connected') {
          if (disconnectTimerRef.current) {
            window.clearTimeout(disconnectTimerRef.current);
            disconnectTimerRef.current = null;
          }
          if (!connectedTonePlayedRef.current) {
            connectedTonePlayedRef.current = true;
            playCallConnectedChime();
          }
          setNetworkQuality('good');
        } else if (pc.connectionState === 'failed') {
          void triggerIceRestart(false);
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          if (disconnectTimerRef.current) {
            window.clearTimeout(disconnectTimerRef.current);
            disconnectTimerRef.current = null;
          }
          setNetworkQuality('good');
          return;
        }
        if (pc.iceConnectionState === 'failed') {
          void triggerIceRestart(false);
          return;
        }
        if (pc.iceConnectionState === 'disconnected') {
          setNetworkQuality('reconnecting');
          if (disconnectTimerRef.current) {
            window.clearTimeout(disconnectTimerRef.current);
          }
          disconnectTimerRef.current = window.setTimeout(() => {
            if (
              pcRef.current &&
              (pcRef.current.iceConnectionState === 'disconnected' ||
                pcRef.current.iceConnectionState === 'failed')
            ) {
              void triggerIceRestart(false);
            }
          }, 2000);
        }
      };
    },
    [triggerIceRestart],
  );

  const startRemoteCandidateSubscription = useCallback(
    (pc: RTCPeerConnection, callId: string, role: 'caller' | 'callee') => {
      if (unsubCandidatesRef.current) {
        unsubCandidatesRef.current();
        unsubCandidatesRef.current = null;
      }
      const peerCandidateSub = role === 'caller' ? 'calleeCandidates' : 'callerCandidates';
      unsubCandidatesRef.current = subscribeIceCandidates(callId, peerCandidateSub, (cand) => {
        if (!remoteDescSetRef.current) {
          pendingRemoteCandidatesRef.current.push(cand);
        } else {
          void pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
      });
    },
    [],
  );

  const startCall = useCallback(
    async (peer: PublicProfile, chatId: string, kind: CallKind) => {
      if (!profile || peer.uid === profile.uid) return;
      if (activeCallRef.current) return;
      if (!systemConfig.allowCalls) {
        setCallError('Voice & video calls are temporarily paused by an administrator.');
        return;
      }
      setCallError(null);
      void unlockAudioPlayback();

      const callId = makeCallId();
      callRoleRef.current = 'caller';
      callDocPersistedRef.current = false;

      // Show Ringing UI immediately for instant perceived responsiveness
      const optimisticCall: CallSession = {
        callId,
        chatId,
        callerUid: profile.uid,
        callerName: profile.displayName,
        callerPhotoURL: profile.photoURL,
        calleeUid: peer.uid,
        calleeName: peer.displayName,
        calleePhotoURL: peer.photoURL,
        kind,
        status: 'ringing',
        offerSdp: '',
        answerSdp: '',
        createdAt: null,
        updatedAt: null,
      };
      activeCallRef.current = optimisticCall;
      setActiveCall(optimisticCall);

      try {
        // Resolve media and dual-provider ICE/token config in parallel (<900ms bounded)
        const idToken = user ? await user.getIdToken().catch(() => null) : null;
        const [mediaRes, negotiation] = await Promise.all([
          acquireUserMedia(kind, 'user'),
          negotiateCallProvider({
            chatId,
            callId,
            kind,
            authToken: idToken,
          }).catch(() => ({
            provider: 'webrtc' as const,
            fallback: true,
            rtcConfig: getInstantFallbackRtcConfig(),
          })),
        ]);
        const stream = mediaRes.stream;
        const rtcConfig = negotiation.rtcConfig;
        setActiveCall((prev) => (prev ? { ...prev, callProvider: negotiation.provider } : prev));

        // If user cancelled before media resolved, clean up tracks cleanly
        if (activeCallRef.current?.callId !== callId) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        if (mediaRes.fellBackToAudio) {
          setCallError('Camera unavailable — continuing as voice call.');
        }

        localStreamRef.current = stream;
        setLocalStream(stream);

        const pc = new RTCPeerConnection(rtcConfig);
        pcRef.current = pc;

        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        tuneRtpParameters(pc, maxVideoBps, 44_000);
        attachPeerListeners(pc, callId, 'caller', profile.uid);

        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: kind === 'video',
        });
        await pc.setLocalDescription(offer);

        const offerSdp = JSON.stringify(offer);

        await createCallOffer({
          callId,
          chatId,
          caller: profile,
          callee: peer,
          kind,
          offerSdp,
        });

        // If caller cancelled while creating offer, end call cleanly
        if (activeCallRef.current?.callId !== callId) {
          void setCallTerminalStatus(callId, 'ended');
          cleanupPeerResources();
          return;
        }

        // Now calls/{callId} exists in Firestore: attach call + calleeCandidates listeners & flush local ICE!
        callDocPersistedRef.current = true;
        startRemoteCandidateSubscription(pc, callId, 'caller');
        unsubCallRef.current = subscribeSingleCall(callId, (updated) => {
          if (!updated) return;
          setActiveCall(updated);

          if (
            updated.answerSdp &&
            updated.answerSdp !== lastRemoteAnswerRef.current &&
            pcRef.current
          ) {
            try {
              const answerDesc = JSON.parse(updated.answerSdp) as RTCSessionDescriptionInit;
              lastRemoteAnswerRef.current = updated.answerSdp;
              remoteDescSetRef.current = true;
              void pcRef.current
                .setRemoteDescription(new RTCSessionDescription(answerDesc))
                .then(() => pcRef.current && flushRemoteCandidates(pcRef.current))
                .catch(() => {});
            } catch {
              // ignore malformed SDP
            }
          }

          if (
            updated.status === 'ended' ||
            updated.status === 'declined' ||
            updated.status === 'missed'
          ) {
            if (updated.status === 'declined') {
              setCallError(`${peer.displayName} declined the call.`);
            }
            playCallEndedTone();
            cleanupPeerResources();
            activeCallRef.current = null;
            setActiveCall(null);
          }
        });

        await flushLocalCandidates(callId, 'caller', profile.uid);
      } catch (err) {
        cleanupPeerResources();
        activeCallRef.current = null;
        setActiveCall(null);
        setCallError(mapMediaError(err, kind));
      }
    },
    [
      profile,
      user,
      systemConfig.allowCalls,
      maxVideoBps,
      attachPeerListeners,
      startRemoteCandidateSubscription,
      cleanupPeerResources,
      flushLocalCandidates,
      flushRemoteCandidates,
    ],
  );

  const acceptIncomingCall = useCallback(async () => {
    if (!profile || !incomingCall) return;
    const call = incomingCall;
    setIncomingCall(null);
    setCallError(null);
    void unlockAudioPlayback();

    callRoleRef.current = 'callee';
    callDocPersistedRef.current = true; // Caller already persisted calls/{callId}
    lastRemoteOfferRef.current = call.offerSdp;
    const optimisticActive: CallSession = { ...call, status: 'active' };
    activeCallRef.current = optimisticActive;
    setActiveCall(optimisticActive);

    let abortedByRemote = false;

    // Watch call status IMMEDIATELY so if caller hangs up during permission prompt, callee aborts cleanly
    unsubCallRef.current = subscribeSingleCall(call.callId, (updated) => {
      if (!updated) return;

      if (
        updated.status === 'ended' ||
        updated.status === 'declined' ||
        updated.status === 'missed'
      ) {
        abortedByRemote = true;
        playCallEndedTone();
        cleanupPeerResources();
        activeCallRef.current = null;
        setActiveCall(null);
        return;
      }

      if (updated.status === 'active') {
        setActiveCall(updated);
      }

      if (
        updated.status === 'active' &&
        updated.offerSdp &&
        updated.offerSdp !== lastRemoteOfferRef.current &&
        pcRef.current
      ) {
        lastRemoteOfferRef.current = updated.offerSdp;
        void (async () => {
          try {
            const restartOffer = JSON.parse(updated.offerSdp) as RTCSessionDescriptionInit;
            const targetPc = pcRef.current;
            if (!targetPc) return;
            await targetPc.setRemoteDescription(new RTCSessionDescription(restartOffer));
            await flushRemoteCandidates(targetPc);
            const restartAnswer = await targetPc.createAnswer();
            await targetPc.setLocalDescription(restartAnswer);
            await updateCallIceRestartAnswer(call.callId, JSON.stringify(restartAnswer));
          } catch {
            // ignore transient negotiation overlap
          }
        })();
      }
    });

    try {
      const idToken = user ? await user.getIdToken().catch(() => null) : null;
      const [mediaRes, negotiation] = await Promise.all([
        acquireUserMedia(call.kind, 'user'),
        negotiateCallProvider({
          chatId: call.chatId,
          callId: call.callId,
          kind: call.kind,
          authToken: idToken,
        }).catch(() => ({
          provider: 'webrtc' as const,
          fallback: true,
          rtcConfig: getInstantFallbackRtcConfig(),
        })),
      ]);
      const stream = mediaRes.stream;
      const rtcConfig = negotiation.rtcConfig;

      if (abortedByRemote || activeCallRef.current?.callId !== call.callId) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      if (mediaRes.fellBackToAudio) {
        setCallError('Camera unavailable — continuing as voice call.');
      }

      localStreamRef.current = stream;
      setLocalStream(stream);

      const pc = new RTCPeerConnection(rtcConfig);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      tuneRtpParameters(pc, maxVideoBps, 44_000);
      attachPeerListeners(pc, call.callId, 'callee', profile.uid);
      startRemoteCandidateSubscription(pc, call.callId, 'callee');

      const offerDesc = JSON.parse(call.offerSdp) as RTCSessionDescriptionInit;
      await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
      remoteDescSetRef.current = true;
      await flushRemoteCandidates(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const answerSdp = JSON.stringify(answer);

      if (abortedByRemote || activeCallRef.current?.callId !== call.callId) {
        return;
      }

      await answerCallOffer(call.callId, answerSdp);
      setActiveCall({ ...call, status: 'active', answerSdp });
    } catch (err) {
      if (!abortedByRemote) {
        await setCallTerminalStatus(call.callId, 'declined');
        setCallError(mapMediaError(err, call.kind));
      }
      cleanupPeerResources();
      activeCallRef.current = null;
      setActiveCall(null);
    }
  }, [
    profile,
    user,
    incomingCall,
    maxVideoBps,
    attachPeerListeners,
    startRemoteCandidateSubscription,
    cleanupPeerResources,
    flushRemoteCandidates,
  ]);

  const declineIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    const target = incomingCall;
    dismissedIncomingRef.current.add(target.callId);
    setIncomingCall(null);
    await setCallTerminalStatus(target.callId, 'declined');
  }, [incomingCall]);

  const endActiveCall = useCallback(async () => {
    const target = activeCallRef.current;
    if (!target) return;
    const wasActive = target.status === 'active';
    const secs = elapsedRef.current;

    if (profile && !loggedCallIdsRef.current.has(target.callId)) {
      loggedCallIdsRef.current.add(target.callId);
      const label = target.kind === 'video' ? 'Video call' : 'Voice call';
      const peerUid = target.callerUid === profile.uid ? target.calleeUid : target.callerUid;
      const summary = wasActive
        ? `${label} · ${formatDuration(secs)}`
        : callRoleRef.current === 'caller'
          ? `Cancelled ${target.kind} call`
          : `${label} ended`;
      void sendCallLogMessage({
        chatId: target.chatId,
        sender: profile,
        summaryText: summary,
        peerUid,
      });
      if (wasActive && secs > 0 && user) {
        void user
          .getIdToken()
          .then((token) => recordCallUsageMinutes(Math.max(0.1, secs / 60), token))
          .catch(() => {});
      }
    }

    playCallEndedTone();
    cleanupPeerResources();
    activeCallRef.current = null;
    setActiveCall(null);
    await setCallTerminalStatus(target.callId, 'ended');
  }, [profile, user, cleanupPeerResources]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !isMuted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  }, [isMuted]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextOff = !isCameraOff;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setIsCameraOff(nextOff);
  }, [isCameraOff]);

  const flipCamera = useCallback(async () => {
    const pc = pcRef.current;
    const stream = localStreamRef.current;
    if (!pc || !stream || isScreenSharing) return;

    const nextMode: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    try {
      const nextCamStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 960, max: 1280 },
          height: { ideal: 540, max: 720 },
          frameRate: { ideal: 24, max: 30 },
          facingMode: nextMode,
        },
        audio: false,
      });
      const newTrack = nextCamStream.getVideoTracks()[0];
      if (!newTrack) return;

      const oldTrack = stream.getVideoTracks()[0];
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack);
      } else {
        pc.addTrack(newTrack, stream);
      }

      if (oldTrack) {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      }
      stream.addTrack(newTrack);
      newTrack.enabled = !isCameraOff;
      setLocalStream(new MediaStream(stream.getTracks()));
      setFacingMode(nextMode);
    } catch {
      setCallError('Unable to switch camera on this device.');
    }
  }, [facingMode, isCameraOff, isScreenSharing]);

  const reconnectCall = useCallback(async () => {
    await triggerIceRestart(true);
  }, [triggerIceRestart]);

  const toggleScreenShare = useCallback(async () => {
    const pc = pcRef.current;
    const stream = localStreamRef.current;
    if (!pc || !stream) return;

    if (!isScreenSharing && !systemConfig.allowScreenShare) {
      setCallError('Screen sharing is disabled by an administrator.');
      return;
    }

    if (isScreenSharing) {
      if (screenTrackRef.current) {
        screenTrackRef.current.stop();
        screenTrackRef.current = null;
      }
      const camTrack = stream.getVideoTracks()[0];
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && camTrack) {
        await sender.replaceTrack(camTrack);
      }
      setIsScreenSharing(false);
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCallError('Screen sharing is not supported in this browser.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const displayTrack = displayStream.getVideoTracks()[0];
      if (!displayTrack) return;

      screenTrackRef.current = displayTrack;
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(displayTrack);
      } else {
        pc.addTrack(displayTrack, displayStream);
      }

      displayTrack.onended = () => {
        const camTrack = localStreamRef.current?.getVideoTracks()[0];
        const videoSender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender && camTrack) {
          void videoSender.replaceTrack(camTrack);
        }
        screenTrackRef.current = null;
        setIsScreenSharing(false);
      };

      setIsScreenSharing(true);
    } catch {
      // User cancelled screen picker
    }
  }, [isScreenSharing, systemConfig.allowScreenShare]);

  const value = useMemo<CallContextValue>(
    () => ({
      activeCall,
      incomingCall,
      recentCalls,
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
      startCall,
      acceptIncomingCall,
      declineIncomingCall,
      endActiveCall,
      toggleMute,
      toggleCamera,
      flipCamera,
      reconnectCall,
      toggleScreenShare,
      setMinimized: setIsMinimized,
      clearCallError: () => setCallError(null),
    }),
    [
      activeCall,
      incomingCall,
      recentCalls,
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
      startCall,
      acceptIncomingCall,
      declineIncomingCall,
      endActiveCall,
      toggleMute,
      toggleCamera,
      flipCamera,
      reconnectCall,
      toggleScreenShare,
    ],
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCall(): CallContextValue {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error('useCall must be used inside CallProvider');
  }
  return ctx;
}
