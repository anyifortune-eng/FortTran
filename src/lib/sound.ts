import { safeGetStorage, safeSetStorage } from './safeStorage';

const SOUND_PREF_KEY = 'fortran_sound_enabled';
let audioCtx: AudioContext | null = null;
let gestureUnlockerAttached = false;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextCtor();
  }
  return audioCtx;
}

export function unlockAudioPlayback(): Promise<boolean> {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return Promise.resolve(false);
    if (ctx.state === 'suspended') {
      return ctx
        .resume()
        .then(() => ctx.state === 'running')
        .catch(() => false);
    }
    return Promise.resolve(ctx.state === 'running');
  } catch {
    return Promise.resolve(false);
  }
}

export function attachAudioUnlockOnFirstGesture(onUnlocked?: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const ctx = getOrCreateAudioContext();
  if (ctx && ctx.state === 'running') {
    onUnlocked?.();
    return () => {};
  }

  let done = false;
  const handleGesture = () => {
    if (done) return;
    done = true;
    cleanup();
    void unlockAudioPlayback().then((ok) => {
      if (ok) onUnlocked?.();
    });
  };

  const cleanup = () => {
    window.removeEventListener('pointerdown', handleGesture, true);
    window.removeEventListener('keydown', handleGesture, true);
    gestureUnlockerAttached = false;
  };

  if (!gestureUnlockerAttached) {
    gestureUnlockerAttached = true;
    window.addEventListener('pointerdown', handleGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleGesture, { capture: true, passive: true });
  }
  return cleanup;
}

export function isSoundEnabled(): boolean {
  const saved = safeGetStorage(SOUND_PREF_KEY);
  return saved !== 'false';
}

export function setSoundEnabled(enabled: boolean): void {
  safeSetStorage(SOUND_PREF_KEY, enabled ? 'true' : 'false');
}

function playSoftHarmonicNote(
  ctx: AudioContext,
  startAt: number,
  freq: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = 'sine',
) {
  const osc = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);

  sub.type = 'sine';
  sub.frequency.setValueAtTime(freq * 2, startAt);

  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.18, startAt);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2400, startAt);
  filter.Q.setValueAtTime(0.7, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.022);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  osc.connect(filter);
  sub.connect(subGain);
  subGain.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startAt);
  sub.start(startAt);
  osc.stop(startAt + durationSec + 0.03);
  sub.stop(startAt + durationSec + 0.03);
}

/**
 * Refined corporate studio chime for splash load / startup readiness (D major 9th shimmer).
 * Returns true if audio was active & played, false if suspended awaiting user gesture.
 */
export async function playStartupChime(): Promise<boolean> {
  if (typeof window === 'undefined' || !isSoundEnabled()) return false;
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') return false;

    const now = ctx.currentTime + 0.01;
    // Warm modern executive interval: D4 -> A4 -> E5 -> F#5
    playSoftHarmonicNote(ctx, now, 293.66, 0.36, 0.038, 'triangle');
    playSoftHarmonicNote(ctx, now + 0.075, 440.0, 0.38, 0.034, 'sine');
    playSoftHarmonicNote(ctx, now + 0.15, 659.25, 0.44, 0.028, 'sine');
    playSoftHarmonicNote(ctx, now + 0.22, 739.99, 0.52, 0.024, 'sine');
    return true;
  } catch {
    return false;
  }
}

export function playMessagePing(kind: 'incoming' | 'outgoing' = 'incoming'): void {
  if (typeof window === 'undefined' || !isSoundEnabled()) return;
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    if (kind === 'incoming') {
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.085);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.052, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);
    } else {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.055);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.028, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
    }
  } catch {
    // Web Audio API unavailable or blocked before gesture
  }
}

export function playCallRing(): void {
  if (typeof window === 'undefined' || !isSoundEnabled()) return;
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const tones = [
      { start: 0, freq: 587.33 },
      { start: 0.15, freq: 783.99 },
      { start: 0.31, freq: 987.77 },
    ];
    for (const tone of tones) {
      playSoftHarmonicNote(ctx, now + tone.start, tone.freq, 0.22, 0.045, 'sine');
    }
  } catch {
    // Web Audio API unavailable or blocked before gesture
  }
}

export function playCallRingback(): void {
  if (typeof window === 'undefined' || !isSoundEnabled()) return;
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    playSoftHarmonicNote(ctx, now, 440, 0.35, 0.022, 'sine');
    playSoftHarmonicNote(ctx, now + 0.02, 480, 0.35, 0.016, 'sine');
  } catch {
    // ignore
  }
}

export function playCallConnectedChime(): void {
  if (typeof window === 'undefined' || !isSoundEnabled()) return;
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    playSoftHarmonicNote(ctx, now, 523.25, 0.14, 0.035, 'sine');
    playSoftHarmonicNote(ctx, now + 0.09, 783.99, 0.22, 0.038, 'sine');
  } catch {
    // ignore
  }
}

export function playCallEndedTone(): void {
  if (typeof window === 'undefined' || !isSoundEnabled()) return;
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    playSoftHarmonicNote(ctx, now, 493.88, 0.14, 0.03, 'sine');
    playSoftHarmonicNote(ctx, now + 0.1, 329.63, 0.2, 0.028, 'sine');
  } catch {
    // ignore
  }
}
