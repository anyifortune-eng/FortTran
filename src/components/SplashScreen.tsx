import { useEffect, useState } from 'react';
import { Lock, Volume2, VolumeX } from 'lucide-react';
import {
  attachAudioUnlockOnFirstGesture,
  isSoundEnabled,
  playStartupChime,
  setSoundEnabled,
} from '../lib/sound';
import { FortTranLogo } from './common/FortTranLogo';

interface SplashScreenProps {
  brandName?: string;
  tagline?: string;
  enableSound?: boolean;
}

export function SplashScreen({
  brandName = 'FortTran',
  tagline = 'Fast, Encrypted Messaging & AI',
  enableSound = true,
}: SplashScreenProps) {
  const [soundActive, setSoundActive] = useState(() => enableSound && isSoundEnabled());
  const [chimePlayed, setChimePlayed] = useState(false);

  useEffect(() => {
    setSoundActive(enableSound && isSoundEnabled());
  }, [enableSound]);

  useEffect(() => {
    if (!soundActive || !enableSound) return;
    let active = true;
    let detachUnlock: (() => void) | null = null;

    void playStartupChime().then((played) => {
      if (!active) return;
      if (played) {
        setChimePlayed(true);
      } else {
        detachUnlock = attachAudioUnlockOnFirstGesture(() => {
          if (!active) return;
          void playStartupChime().then((ok) => {
            if (active && ok) setChimePlayed(true);
          });
        });
      }
    });

    return () => {
      active = false;
      detachUnlock?.();
    };
  }, [soundActive, enableSound]);

  const handleToggleSound = () => {
    const next = !soundActive;
    setSoundEnabled(next);
    setSoundActive(next);
    if (next && !chimePlayed) {
      void playStartupChime().then((ok) => {
        if (ok) setChimePlayed(true);
      });
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Starting ${brandName}`}
      className="h-dvh w-screen relative overflow-hidden bg-[#121110] text-[#FAF9F5] flex flex-col items-center justify-between py-7 px-6 select-none"
    >
      {/* Subtle warm radial ambient backdrop behind focal logo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_44%,rgba(217,119,87,0.13),transparent_58%)]"
      />

      {/* Minimal top-right sound control */}
      <div className="relative z-10 w-full max-w-4xl flex items-center justify-end h-8">
        <button
          type="button"
          onClick={handleToggleSound}
          aria-label={soundActive ? 'Mute startup chime' : 'Enable startup chime'}
          title={soundActive ? 'Startup chime on' : 'Startup chime muted'}
          className="w-9 h-9 rounded-full flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#D6D1C7] transition-colors cursor-pointer"
        >
          {soundActive ? (
            <Volume2 className="w-4 h-4 text-[#E08A6B]" />
          ) : (
            <VolumeX className="w-4 h-4 text-[#858078]" />
          )}
        </button>
      </div>

      {/* Stage 1: Clean Brand Launch Screen matching native index.html boot geometry seamlessly */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-xs w-full">
        <div className="relative mb-4">
          <div
            aria-hidden="true"
            className="absolute -inset-3 rounded-[26px] bg-[#D97757]/12 blur-xl"
          />
          <div className="relative w-[76px] h-[76px] rounded-[20px] bg-[#1C1B19] border border-white/12 shadow-[0_20px_44px_-12px_rgba(0,0,0,0.8)] flex items-center justify-center overflow-hidden">
            <FortTranLogo size={68} />
          </div>
        </div>

        <h1 className="font-display text-2xl font-bold tracking-tight text-[#FAF9F5]">
          {brandName}
        </h1>
        <p className="text-xs text-[#9C968D] mt-1">{tagline}</p>

        {/* Minimal clean indeterminate hairline sweep */}
        <div
          aria-hidden="true"
          className="w-32 h-[2.5px] rounded-full bg-white/10 overflow-hidden mt-5 relative"
        >
          <div className="h-full rounded-full launch-bar-sweep" />
        </div>
      </div>

      {/* Stage 1 Bottom Trust Anchor */}
      <div className="relative z-10 flex flex-col items-center gap-1 text-center">
        <div className="flex items-center gap-1.5 text-[11px] text-[#7D7870]">
          <Lock className="w-3 h-3 text-[#D97757] shrink-0" />
          <span>End-to-end encrypted messaging</span>
        </div>
      </div>
    </div>
  );
}
