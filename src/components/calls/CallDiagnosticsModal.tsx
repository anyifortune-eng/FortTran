import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Mic,
  RefreshCw,
  ShieldCheck,
  Video,
  Volume2,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import { playStartupChime, setSoundEnabled, unlockAudioPlayback } from '../../lib/sound';
import { fetchIceServersWithCache } from '../../services/callService';

interface CallDiagnosticsModalProps {
  onClose: () => void;
}

type CheckStatus = 'idle' | 'running' | 'pass' | 'warn' | 'fail';

interface CheckState {
  status: CheckStatus;
  detail: string;
}

export function CallDiagnosticsModal({ onClose }: CallDiagnosticsModalProps) {
  const [micCheck, setMicCheck] = useState<CheckState>({
    status: 'idle',
    detail: 'Ready to test microphone input.',
  });
  const [camCheck, setCamCheck] = useState<CheckState>({
    status: 'idle',
    detail: 'Ready to test camera preview.',
  });
  const [speakerCheck, setSpeakerCheck] = useState<CheckState>({
    status: 'idle',
    detail: 'Tap to verify speaker audio output.',
  });
  const [networkCheck, setNetworkCheck] = useState<CheckState>({
    status: 'idle',
    detail: 'Checking STUN/TURN ICE connectivity...',
  });
  const [micLevel, setMicLevel] = useState(0);
  const [iceSummary, setIceSummary] = useState<{
    servers: number;
    host: number;
    srflx: number;
    relay: number;
  }>({ servers: 0, host: 0, srflx: 0, relay: 0 });
  const [runningAll, setRunningAll] = useState(false);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const micAnalyserCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);

  const cleanupMedia = useCallback(() => {
    if (micRafRef.current !== null) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    if (micAnalyserCtxRef.current) {
      void micAnalyserCtxRef.current.close().catch(() => {});
      micAnalyserCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    setMicLevel(0);
  }, []);

  const cleanupPeer = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.onicegatheringstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupMedia();
      cleanupPeer();
    };
  }, [cleanupMedia, cleanupPeer]);

  const runNetworkTest = useCallback(async () => {
    cleanupPeer();
    setNetworkCheck({ status: 'running', detail: 'Fetching ICE servers and gathering candidates...' });
    setIceSummary({ servers: 0, host: 0, srflx: 0, relay: 0 });

    if (typeof RTCPeerConnection === 'undefined') {
      setNetworkCheck({
        status: 'fail',
        detail: 'WebRTC RTCPeerConnection is not supported in this browser.',
      });
      return;
    }

    try {
      const rtcConfig = await fetchIceServersWithCache();
      const serverCount = rtcConfig.iceServers?.length ?? 0;

      const pc = new RTCPeerConnection(rtcConfig);
      pcRef.current = pc;
      pc.createDataChannel('forttran-diagnostics');

      const counts = { servers: serverCount, host: 0, srflx: 0, relay: 0 };
      const seen = new Set<string>();

      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };

        const timeout = window.setTimeout(finish, 2800);

        pc.onicecandidate = (event) => {
          if (!event.candidate) {
            window.clearTimeout(timeout);
            finish();
            return;
          }
          const cand = event.candidate.candidate || '';
          if (seen.has(cand)) return;
          seen.add(cand);
          if (cand.includes(' typ relay')) counts.relay += 1;
          else if (cand.includes(' typ srflx')) counts.srflx += 1;
          else if (cand.includes(' typ host')) counts.host += 1;
          setIceSummary({ ...counts });
        };

        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') {
            window.clearTimeout(timeout);
            finish();
          }
        };

        void pc
          .createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .catch(() => {
            window.clearTimeout(timeout);
            finish();
          });
      });

      setIceSummary({ ...counts });
      cleanupPeer();

      if (counts.relay > 0 || counts.srflx > 0) {
        setNetworkCheck({
          status: 'pass',
          detail: `Connected cleanly (${counts.relay} TURN relay, ${counts.srflx} STUN, ${counts.host} local).`,
        });
      } else if (counts.host > 0) {
        setNetworkCheck({
          status: 'warn',
          detail: `Local host route ready (${counts.host}). External STUN/TURN did not respond within 2.8s.`,
        });
      } else {
        setNetworkCheck({
          status: 'fail',
          detail: 'No WebRTC ICE candidates gathered. Check firewall or network connection.',
        });
      }
    } catch (err) {
      cleanupPeer();
      setNetworkCheck({
        status: 'fail',
        detail: err instanceof Error ? err.message : 'Unable to initialize WebRTC network test.',
      });
    }
  }, [cleanupPeer]);

  const runMediaTest = useCallback(async () => {
    cleanupMedia();
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicCheck({
        status: 'fail',
        detail: 'Microphone/camera access requires HTTPS or a modern browser.',
      });
      setCamCheck({
        status: 'fail',
        detail: 'Camera access unavailable in this context.',
      });
      return;
    }

    setMicCheck({ status: 'running', detail: 'Requesting microphone permission...' });
    setCamCheck({ status: 'running', detail: 'Requesting camera preview...' });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: { width: { ideal: 960, max: 1280 }, height: { ideal: 540, max: 720 }, facingMode: 'user' },
      });
      mediaStreamRef.current = stream;

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length > 0) {
        setMicCheck({
          status: 'pass',
          detail: `Active: ${audioTracks[0].label || 'Default microphone'}`,
        });
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          micAnalyserCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) {
              const v = (data[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            setMicLevel(Math.min(100, Math.round(rms * 320)));
            micRafRef.current = requestAnimationFrame(tick);
          };
          tick();
        }
      } else {
        setMicCheck({ status: 'fail', detail: 'No microphone track detected.' });
      }

      const videoTracks = stream.getVideoTracks();
      if (videoTracks.length > 0) {
        const settings = videoTracks[0].getSettings();
        const resLabel =
          settings.width && settings.height ? ` (${settings.width}×${settings.height})` : '';
        setCamCheck({
          status: 'pass',
          detail: `Active: ${videoTracks[0].label || 'Camera'}${resLabel}`,
        });
        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = stream;
          void previewVideoRef.current.play().catch(() => {});
        }
      } else {
        setCamCheck({ status: 'warn', detail: 'Audio ready, no camera detected.' });
      }
    } catch {
      // Fallback: try audio-only so user knows whether mic still works even without a camera
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        mediaStreamRef.current = audioOnly;
        const track = audioOnly.getAudioTracks()[0];
        setMicCheck({
          status: 'pass',
          detail: `Active: ${track?.label || 'Default microphone'} (voice ready)`,
        });
        setCamCheck({
          status: 'warn',
          detail: 'Camera unavailable or blocked — voice calls remain ready.',
        });
      } catch (audioErr) {
        const msg =
          audioErr instanceof Error && audioErr.name === 'NotAllowedError'
            ? 'Permission denied. Allow microphone & camera in browser site settings.'
            : 'No microphone or camera detected on this device.';
        setMicCheck({ status: 'fail', detail: msg });
        setCamCheck({ status: 'fail', detail: msg });
      }
    }
  }, [cleanupMedia]);

  const runSpeakerTest = useCallback(async () => {
    setSpeakerCheck({ status: 'running', detail: 'Playing studio verification chime...' });
    setSoundEnabled(true);
    const unlocked = await unlockAudioPlayback();
    const played = await playStartupChime();
    if (unlocked && played) {
      setSpeakerCheck({ status: 'pass', detail: 'Speaker output active and unblocked.' });
    } else {
      setSpeakerCheck({
        status: 'warn',
        detail: 'Check system volume or browser tab mute state and tap again.',
      });
    }
  }, []);

  const runAllChecks = useCallback(async () => {
    setRunningAll(true);
    try {
      await Promise.all([runNetworkTest(), runMediaTest(), runSpeakerTest()]);
    } finally {
      setRunningAll(false);
    }
  }, [runNetworkTest, runMediaTest, runSpeakerTest]);

  useEffect(() => {
    void runNetworkTest();
  }, [runNetworkTest]);

  const renderBadge = (status: CheckStatus) => {
    if (status === 'pass') return <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />;
    if (status === 'fail') return <XCircle className="w-4 h-4 text-red-500 shrink-0" />;
    if (status === 'warn') return <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />;
    if (status === 'running') return <RefreshCw className="w-4 h-4 text-[var(--accent-text)] animate-spin shrink-0" />;
    return <ShieldCheck className="w-4 h-4 text-[var(--text-muted)] shrink-0" />;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="call-diagnostics-title"
      className="fixed inset-0 z-[75] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <div>
            <h2
              id="call-diagnostics-title"
              className="font-display font-bold text-base text-[var(--text-primary)]"
            >
              Voice &amp; Video Call Self-Test
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Verify microphone, camera, speaker output, and live WebRTC STUN/TURN routes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close call self-test"
            className="w-8 h-8 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto chat-scroll space-y-4">
          {/* Camera Preview Stage */}
          <div className="relative h-44 rounded-2xl bg-[#121110] border border-[var(--border-hairline)] overflow-hidden flex items-center justify-center">
            <video
              ref={previewVideoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover scale-x-[-1] ${
                camCheck.status === 'pass' ? 'opacity-100' : 'opacity-0'
              }`}
            />
            {camCheck.status !== 'pass' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <Video className="w-7 h-7 text-[#858078] mb-2" />
                <p className="text-xs text-[#D6D1C7]">
                  {camCheck.status === 'running'
                    ? 'Starting camera preview...'
                    : 'Run media test below to preview camera and live mic levels'}
                </p>
              </div>
            )}
          </div>

          {/* Live Microphone Level Meter */}
          <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Mic className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">Microphone</span>
              </div>
              {renderBadge(micCheck.status)}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">{micCheck.detail}</p>
            <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-100"
                style={{ width: `${micLevel}%` }}
              />
            </div>
          </div>

          {/* Camera Row */}
          <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">Camera</span>
              </div>
              {renderBadge(camCheck.status)}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">{camCheck.detail}</p>
          </div>

          {/* Speaker Row */}
          <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">Speaker Output</span>
                {renderBadge(speakerCheck.status)}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">{speakerCheck.detail}</p>
            </div>
            <button
              type="button"
              onClick={() => void runSpeakerTest()}
              className="px-3 py-1.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] cursor-pointer shrink-0"
            >
              Play chime
            </button>
          </div>

          {/* WebRTC ICE / TURN Network Row */}
          <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wifi className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  WebRTC STUN / TURN Route
                </span>
              </div>
              {renderBadge(networkCheck.status)}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">{networkCheck.detail}</p>
            <div className="grid grid-cols-4 gap-2 pt-1 text-center">
              {[
                { label: 'ICE Servers', val: iceSummary.servers },
                { label: 'TURN Relay', val: iceSummary.relay },
                { label: 'STUN', val: iceSummary.srflx },
                { label: 'Local Host', val: iceSummary.host },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-2 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)]"
                >
                  <p className="font-mono-tabular font-bold text-sm text-[var(--text-primary)]">
                    {stat.val}
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)]">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--surface-panel)] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
          >
            Done
          </button>
          <button
            type="button"
            disabled={runningAll}
            onClick={() => void runAllChecks()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${runningAll ? 'animate-spin' : ''}`} />
            {runningAll ? 'Testing...' : 'Run Full Call Test'}
          </button>
        </div>
      </div>
    </div>
  );
}
