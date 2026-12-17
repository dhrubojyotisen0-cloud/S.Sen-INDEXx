import { useEffect, useMemo, useRef, useState } from 'react';
import type { PageTransitionOrigin } from '../utils/pageTransition';
import { playUiTapSound } from '../utils/uiSound';

interface AppBootLoaderProps {
  /** User display name to unscramble & resolve at 100% */
  userName: string;
  /** True once Firebase Auth & workspace data are ready to display */
  ready: boolean;
  /** Invoked once the 100% green checkmark circle finishes drawing so the app blooms open from inside it */
  onReveal: (origin?: PageTransitionOrigin) => void;
}

type BootPhase = 'loading' | 'resolved' | 'checkmark';

function shuffleIndices(list: number[], seed: number): number[] {
  const arr = [...list];
  let s = seed + 1;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function AppBootLoader({
  userName,
  ready,
  onReveal,
}: AppBootLoaderProps) {
  const cleanName = useMemo(() => {
    const trimmed = userName.trim();
    return trimmed.length > 0 ? trimmed : 'APNA AUTO';
  }, [userName]);

  const chars = useMemo(() => Array.from(cleanName), [cleanName]);
  const letterSlots = useMemo(
    () =>
      chars
        .map((ch, idx) => (ch.trim().length > 0 ? idx : -1))
        .filter((idx) => idx >= 0),
    [chars]
  );

  const [progress, setProgress] = useState(0);
  const [scrambleTick, setScrambleTick] = useState(0);
  const [phase, setPhase] = useState<BootPhase>('loading');

  const readyRef = useRef(ready);
  readyRef.current = ready;
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;
  const checkCircleRef = useRef<HTMLDivElement | null>(null);
  const revealedRef = useRef(false);

  // Smoothly advance percentage: holds near ~88% until `ready` is true, then sweeps cleanly to 100%
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduced && ready) {
      setProgress(100);
      setPhase('checkmark');
      return;
    }

    const startTime = performance.now();
    let readyAt: number | null = readyRef.current ? startTime : null;
    let rafId = 0;
    let prevProgress = 0;
    const MIN_SHOW_MS = 720;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      if (readyRef.current && readyAt === null) {
        readyAt = now;
      }

      let nextVal = prevProgress;

      if (readyAt !== null && elapsed >= MIN_SHOW_MS * 0.45) {
        const finishElapsed = now - readyAt;
        const remainBudget = Math.max(360, MIN_SHOW_MS - elapsed + 220);
        const t = Math.min(1, finishElapsed / remainBudget);
        const eased = 1 - Math.pow(1 - t, 3);
        const floorTarget = Math.max(prevProgress, Math.min(92, (elapsed / MIN_SHOW_MS) * 90));
        nextVal = floorTarget + (100 - floorTarget) * eased;
      } else {
        // Gentle asymptotic climb up to 88% while waiting for backend
        const targetCap = 88;
        const ratio = 1 - Math.exp(-elapsed / 520);
        nextVal = Math.max(prevProgress, targetCap * ratio);
      }

      if (nextVal >= 99.6 && readyRef.current && elapsed >= MIN_SHOW_MS) {
        setProgress(100);
        setPhase('resolved');
        return;
      }

      prevProgress = Math.min(99, nextVal);
      setProgress(prevProgress);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Rapid letter rearrangement ticks while progress < 100
  useEffect(() => {
    if (phase !== 'loading') return;
    const timer = window.setInterval(() => {
      setScrambleTick((t) => t + 1);
    }, 85);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Phase 2 -> Phase 3: Show resolved exact name at 100%, morph to Green Checkmark circle, then open app out of checkmark
  useEffect(() => {
    if (phase === 'resolved') {
      const t1 = window.setTimeout(() => {
        playUiTapSound('complete');
        setPhase('checkmark');
      }, 240);
      return () => window.clearTimeout(t1);
    }

    if (phase === 'checkmark') {
      const t2 = window.setTimeout(() => {
        if (revealedRef.current) return;
        revealedRef.current = true;
        const el = checkCircleRef.current;
        if (el) {
          const rect = el.getBoundingClientRect();
          onRevealRef.current({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            startRadius: Math.max(24, rect.width / 2),
          });
        } else {
          onRevealRef.current(undefined);
        }
      }, 420);
      return () => window.clearTimeout(t2);
    }
    return undefined;
  }, [phase]);

  // Compute displayed rearranged characters based on current progress & scrambleTick
  const displayedChars = useMemo(() => {
    if (phase !== 'loading' || progress >= 100) {
      return chars.map((ch) => ({ char: ch, locked: true }));
    }

    const totalLetters = letterSlots.length;
    if (totalLetters <= 1) {
      return chars.map((ch) => ({ char: ch, locked: true }));
    }

    // Lock characters smoothly from left to right only in the final 45%->100% stretch
    const lockRatio = progress < 35 ? 0 : Math.min(1, (progress - 35) / 63);
    const lockedCount = Math.floor(lockRatio * totalLetters);
    const unlockedSlots = letterSlots.slice(lockedCount);
    const shuffled = shuffleIndices(unlockedSlots, scrambleTick + Math.floor(progress));

    const out = chars.map((ch) => ({ char: ch, locked: true }));
    unlockedSlots.forEach((slotIdx, i) => {
      const sourceIdx = shuffled[i];
      out[slotIdx] = {
        char: chars[sourceIdx],
        locked: sourceIdx === slotIdx,
      };
    });
    return out;
  }, [chars, letterSlots, phase, progress, scrambleTick]);

  const pctRounded = Math.min(100, Math.round(progress));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`${cleanName} ${pctRounded}%`}
      className="glass-canvas min-h-screen flex items-center justify-center p-6 text-slate-900 dark:text-slate-100 select-none overflow-hidden"
    >
      <div className="relative w-full max-w-sm flex items-center justify-center min-h-[180px]">
        {/* Stage 1 & 2: Rearranging User Name + Centered Percentage Above Glowing Progress Line */}
        <div
          className={`w-full flex flex-col items-center justify-center transition-all duration-200 ${
            phase === 'checkmark'
              ? 'opacity-0 scale-90 pointer-events-none'
              : 'opacity-100 scale-100'
          }`}
        >
          {/* Animated Rearranging User Name (Zero Extra Copy) */}
          <div className="min-h-[3rem] flex items-center justify-center px-2">
            <div
              className={`font-display text-2xl sm:text-3xl font-bold tracking-tight text-center flex flex-wrap items-center justify-center transition-transform duration-200 ${
                phase === 'resolved' ? 'scale-[1.04]' : 'scale-100'
              }`}
            >
              {displayedChars.map((item, idx) => {
                const isSpace = item.char === ' ';
                if (isSpace) {
                  return <span key={idx} className="inline-block w-2.5" aria-hidden="true" />;
                }
                const jitterCls =
                  phase === 'loading' && !item.locked
                    ? (idx + scrambleTick) % 2 === 0
                      ? '-translate-y-0.5'
                      : 'translate-y-0.5'
                    : 'translate-y-0';
                return (
                  <span
                    key={idx}
                    className={`inline-block transition-all duration-100 ${jitterCls} ${
                      phase === 'resolved' || item.locked
                        ? 'text-slate-950 dark:text-white opacity-100'
                        : 'text-emerald-700/85 dark:text-lime-300/85 opacity-85'
                    }`}
                  >
                    {item.char}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Exact Centered Percentage Right Above the Line + Dashboard-style Glowing Progress Line */}
          <div className="mt-6 w-64 sm:w-72 flex flex-col items-center">
            <span className="mb-2 text-center font-mono text-sm sm:text-base font-bold tabular-nums tracking-wide text-emerald-700 dark:text-lime-300">
              {pctRounded}%
            </span>
            <div
              role="progressbar"
              aria-valuenow={pctRounded}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/12 shadow-inner"
            >
              <div
                className="h-full rounded-full pace-progress-bar transition-[width] duration-100 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>

        {/* Stage 3: Round Green Checkmark Circle -> Zooms Directly Into App */}
        {phase === 'checkmark' && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center">
              <span
                aria-hidden="true"
                className="boot-ring-ripple absolute h-24 w-24 rounded-full border-2 border-emerald-400/70"
              />
              <div
                ref={checkCircleRef}
                className="boot-check-pop relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 via-emerald-500 to-lime-400 shadow-[0_0_40px_rgba(34,197,94,0.58),inset_0_2px_4px_rgba(255,255,255,0.45)]"
              >
                <svg
                  viewBox="0 0 36 36"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-10 w-10"
                  aria-hidden="true"
                >
                  <path
                    d="M9.5 18.8L15.4 24.6L26.8 12.2"
                    stroke="#06210d"
                    strokeWidth="3.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="boot-check-draw"
                  />
                </svg>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
