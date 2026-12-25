import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import {
  isUiSoundMuted,
  playSoftTap,
  playSplashIntroSound,
  setUiSoundMuted,
  unlockUiAudio,
} from '../utils/uiSounds';
import { ApnaAutoWordmark } from './ApnaAutoBrand';

export const FIRST_SPLASH_STORAGE_KEY = 'aa_first_splash_seen_v2';

type SplashPhase = 'mark' | 'wordmark' | 'dot' | 'reveal';

interface FirstOpenSplashProps {
  onFinish: () => void;
}

/**
 * First-visit cinematic splash popup inspired by the GetYourGuide video sequence,
 * matched to the exact Dashboard dark black (#0b0e08), green (#a3e635/#10b981),
 * and counter-red (#ef4444/#dc2626) palette — zero outer border, zero white box.
 */
export function FirstOpenSplash({ onFinish }: FirstOpenSplashProps) {
  const [phase, setPhase] = useState<SplashPhase>('mark');
  const [muted, setMuted] = useState<boolean>(() => isUiSoundMuted());
  const finishedRef = useRef(false);
  const soundPlayedRef = useRef(false);

  const completeSplash = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    try {
      window.localStorage.setItem(FIRST_SPLASH_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    onFinish();
  };

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      const quick = window.setTimeout(completeSplash, 120);
      return () => window.clearTimeout(quick);
    }

    soundPlayedRef.current = playSplashIntroSound();
    const handleUnlock = () => {
      if (soundPlayedRef.current || isUiSoundMuted()) return;
      unlockUiAudio();
      soundPlayedRef.current = playSplashIntroSound();
    };
    window.addEventListener('pointerdown', handleUnlock, { once: true, passive: true });

    const tWordmark = window.setTimeout(() => setPhase('wordmark'), 860);
    const tDot = window.setTimeout(() => setPhase('dot'), 1640);
    const tReveal = window.setTimeout(() => setPhase('reveal'), 2060);
    const tDone = window.setTimeout(completeSplash, 2520);

    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.clearTimeout(tWordmark);
      window.clearTimeout(tDot);
      window.clearTimeout(tReveal);
      window.clearTimeout(tDone);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSound = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    setUiSoundMuted(nextMuted);
    if (!nextMuted) {
      unlockUiAudio();
      playSoftTap();
    }
  };

  return (
    <div
      role="presentation"
      aria-label="Welcome splash animation"
      className={`fixed inset-0 z-[200] flex items-center justify-center overflow-hidden select-none transition-opacity duration-500 ${
        phase === 'reveal' ? 'pointer-events-none' : ''
      }`}
    >
      {/* Pure Dashboard dark black canvas (#0b0e08) with subtle ambient glow */}
      <div
        className={`absolute inset-0 bg-[radial-gradient(circle_at_50%_44%,#182012_0%,#0e1209_48%,#0b0e08_100%)] ${
          phase === 'reveal' ? 'splash-backdrop-bloom' : ''
        }`}
      />
      <div
        className={`pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-[#a3e635]/15 blur-3xl ${
          phase === 'reveal' ? 'opacity-0 transition-opacity duration-300' : ''
        }`}
      />
      <div
        className={`pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-[#dc2626]/16 blur-3xl ${
          phase === 'reveal' ? 'opacity-0 transition-opacity duration-300' : ''
        }`}
      />

      {/* Minimal top-right controls (Mute + Skip) */}
      <div
        className={`absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10 flex items-center gap-2 transition-opacity duration-200 ${
          phase === 'reveal' ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={toggleSound}
          aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white hover:bg-white/10 cursor-pointer"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!muted) playSoftTap();
            completeSplash();
          }}
          className="inline-flex h-11 items-center rounded-full border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
        >
          Skip
        </button>
      </div>

      {/* Center animated stage */}
      <div className="relative z-10 flex items-center justify-center w-full px-6">
        {/* Phase 1: Borderless dark-ready 'A' mark scales small -> big -> crisp settle */}
        {phase === 'mark' && (
          <div className="relative flex items-center justify-center">
            <span className="splash-ring-pulse absolute h-36 w-36 rounded-full border-2 border-[#a3e635]/55" />
            <span className="splash-ring-pulse-late absolute h-36 w-36 rounded-full border border-[#ef4444]/55" />
            <div className="splash-mark-pop relative flex h-32 w-32 sm:h-36 sm:w-36 items-center justify-center">
              <img
                src="/aa-mark.png?v=4"
                alt="Apna360"
                draggable={false}
                className="h-full w-full object-contain drop-shadow-[0_14px_34px_rgba(16,185,129,0.28)] select-none"
              />
            </div>
          </div>
        )}

        {/* Phase 2: Full brand name revealed crisply */}
        {phase === 'wordmark' && (
          <div className="splash-wordmark-in flex flex-col items-center gap-5 text-center py-2">
            <ApnaAutoWordmark onDark className="h-8 sm:h-10 w-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.45)]" />
            <span className="h-1 w-14 rounded-full bg-gradient-to-r from-[#a3e635] via-[#10b981] to-[#dc2626]" />
          </div>
        )}

        {/* Phase 3: Compresses to a glowing green/red dot before revealing Get Started */}
        {(phase === 'dot' || phase === 'reveal') && (
          <div className="splash-dot-shrink relative flex items-center justify-center">
            <span className="h-5 w-5 rounded-full bg-gradient-to-br from-[#a3e635] to-[#10b981] shadow-[0_0_24px_6px_rgba(163,230,53,0.48),0_0_0_4px_rgba(220,38,38,0.52)]" />
          </div>
        )}
      </div>
    </div>
  );
}
