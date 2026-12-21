import { useEffect, useMemo, useRef, useState } from 'react';
import { APP_VERSION, compareAppVersions, fetchLiveAppVersion } from '../version';
import type { PageTransitionOrigin } from '../utils/pageTransition';
import { playUiTapSound } from '../utils/uiSound';

interface AppBootLoaderProps {
  /** User display name to resolve cleanly at 100% */
  userName: string;
  /** True once Firebase Auth & workspace data are ready to display */
  ready: boolean;
  /** Target pace mix (0 = green on-track, 1 = red behind-target) */
  paceMix?: number;
  /** Invoked once the 100% green checkmark circle finishes drawing so the app blooms open from inside it */
  onReveal: (origin?: PageTransitionOrigin) => void;
}

type BootPhase = 'loading' | 'resolved' | 'checkmark';

const UPPER_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER_ALPHABET = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';

function pickAlphabetGlyph(targetChar: string, slotOrder: number, tick: number): string {
  const upperIdx = UPPER_ALPHABET.indexOf(targetChar);
  if (upperIdx >= 0) {
    const idx = (upperIdx + 5 + slotOrder * 7 + tick * 6) % UPPER_ALPHABET.length;
    return UPPER_ALPHABET[idx];
  }
  const lowerIdx = LOWER_ALPHABET.indexOf(targetChar);
  if (lowerIdx >= 0) {
    const idx = (lowerIdx + 5 + slotOrder * 7 + tick * 6) % LOWER_ALPHABET.length;
    return LOWER_ALPHABET[idx];
  }
  const digitIdx = DIGITS.indexOf(targetChar);
  if (digitIdx >= 0) {
    const idx = (digitIdx + 3 + slotOrder * 3 + tick * 3) % DIGITS.length;
    return DIGITS[idx];
  }
  return targetChar;
}

export function AppBootLoader({
  userName,
  ready,
  paceMix = 0,
  onReveal,
}: AppBootLoaderProps) {
  const cleanName = useMemo(() => {
    const trimmed = userName.trim();
    return trimmed.length > 0 ? trimmed : 'APNA AUTO';
  }, [userName]);

  const chars = useMemo(() => Array.from(cleanName), [cleanName]);
  const slotMap = useMemo(() => {
    let cursor = 0;
    return chars.map((ch) => (ch.trim().length > 0 ? cursor++ : -1));
  }, [chars]);
  const totalSlots = useMemo(
    () => slotMap.reduce((count, s) => (s >= 0 ? count + 1 : count), 0),
    [slotMap]
  );

  const [progress, setProgress] = useState(0);
  const [cycleTick, setCycleTick] = useState(0);
  const [phase, setPhase] = useState<BootPhase>('loading');
  const [displayVersion, setDisplayVersion] = useState(APP_VERSION);

  // Sync live deployed version without blocking frame-0 render; trigger SW update if newer
  useEffect(() => {
    const controller = new AbortController();
    void fetchLiveAppVersion(controller.signal).then((liveVersion) => {
      if (!liveVersion) return;
      if (compareAppVersions(liveVersion, APP_VERSION) > 0) {
        setDisplayVersion(liveVersion);
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          void navigator.serviceWorker
            .getRegistration()
            .then((reg) => reg?.update())
            .catch(() => {});
        }
      }
    });
    return () => controller.abort();
  }, []);

  const readyRef = useRef(ready);
  readyRef.current = ready;
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;
  const checkCircleRef = useRef<HTMLDivElement | null>(null);
  const revealedRef = useRef(false);

  // Calm ~1.3s progress sweep: holds softly near ~88% only if cloud is still loading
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
    const MIN_SHOW_MS = 1280;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      if (readyRef.current && readyAt === null) {
        readyAt = now;
      }

      let nextVal = prevProgress;

      if (readyAt !== null && elapsed >= MIN_SHOW_MS * 0.4) {
        const finishElapsed = now - readyAt;
        const remainBudget = Math.max(460, MIN_SHOW_MS - elapsed + 220);
        const t = Math.min(1, finishElapsed / remainBudget);
        const eased = 1 - Math.pow(1 - t, 2.5);
        const floorTarget = Math.max(prevProgress, Math.min(90, (elapsed / MIN_SHOW_MS) * 90));
        nextVal = floorTarget + (100 - floorTarget) * eased;
      } else {
        const targetCap = 88;
        const ratio = 1 - Math.exp(-elapsed / 680);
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

  // Calm, stylish A-Z glyph cadence (only 2-3 clean shifts per slot, never hectic)
  useEffect(() => {
    if (phase !== 'loading') return;
    const timer = window.setInterval(() => {
      setCycleTick((t) => t + 1);
    }, 165);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Phase 2 -> Phase 3: Brief crisp hold on full resolved name -> green checkmark -> zoom into app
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

  // Progressively resolve each character left-to-right from A-Z into the exact display name
  const displayedChars = useMemo(() => {
    if (phase !== 'loading' || progress >= 100 || totalSlots === 0) {
      return chars.map((ch) => ({ char: ch, locked: true }));
    }

    return chars.map((ch, idx) => {
      const slotOrder = slotMap[idx];
      if (slotOrder < 0) {
        return { char: ch, locked: true };
      }
      // Lock characters gradually between 24% and 96% so every slot sees 2-4 clean A-Z shifts first
      const lockAt = 24 + ((slotOrder + 1) / totalSlots) * 72;
      if (progress >= lockAt) {
        return { char: ch, locked: true };
      }
      return {
        char: pickAlphabetGlyph(ch, slotOrder, cycleTick),
        locked: false,
      };
    });
  }, [chars, slotMap, totalSlots, phase, progress, cycleTick]);

  const pctRounded = Math.min(100, Math.round(progress));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`${cleanName} ${pctRounded}%`}
      className="fixed inset-0 z-[100] glass-canvas w-full flex flex-col items-center justify-center px-6 pt-[max(1.5rem,env(safe-area-inset-top,0px))] pb-[max(4.5rem,calc(env(safe-area-inset-bottom,0px)+3.5rem))] text-slate-900 dark:text-slate-100 select-none overflow-hidden"
    >
      <div className="relative w-full max-w-sm flex items-center justify-center min-h-[180px]">
        {/* Stage 1 & 2: Calm A-Z Name Reveal + Centered Percentage Above Glowing Progress Line */}
        <div
          className={`w-full flex flex-col items-center justify-center transition-all duration-200 ${
            phase === 'checkmark'
              ? 'opacity-0 scale-90 pointer-events-none'
              : 'opacity-100 scale-100'
          }`}
        >
          {/* Stylish Baseline-Steady User Name Reveal (Zero Extra Copy) */}
          <div className="min-h-[3rem] flex items-center justify-center px-2">
            <div
              className={`font-display text-2xl sm:text-3xl font-bold tracking-tight text-center flex flex-wrap items-center justify-center transition-transform duration-300 ${
                phase === 'resolved' ? 'scale-[1.03]' : 'scale-100'
              }`}
            >
              {displayedChars.map((item, idx) => {
                const isSpace = item.char === ' ';
                if (isSpace) {
                  return <span key={idx} className="inline-block w-2.5" aria-hidden="true" />;
                }
                return (
                  <span
                    key={idx}
                    className={`inline-block min-w-[0.58ch] text-center transition-colors duration-200 ${
                      phase === 'resolved' || item.locked
                        ? 'text-slate-950 dark:text-white opacity-100'
                        : 'text-emerald-600/80 dark:text-lime-300/80 opacity-85'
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
                className="h-full rounded-full pace-progress-bar transition-[width] duration-150 ease-out"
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

      <div className="fixed inset-x-0 bottom-[max(22px,calc(env(safe-area-inset-bottom,0px)+18px))] z-[110] flex justify-center pointer-events-none select-none">
        <span
          data-testid="boot-app-version"
          aria-label={`Version ${displayVersion}`}
          className={`text-center font-mono text-[13px] font-semibold tracking-[0.22em] tabular-nums whitespace-nowrap transition-opacity duration-200 ${
            paceMix >= 0.5
              ? 'text-rose-950/90 dark:text-rose-50/95'
              : 'text-slate-800/90 dark:text-white/90'
          } ${phase === 'checkmark' ? 'opacity-75' : 'opacity-100'}`}
        >
          {displayVersion}
        </span>
      </div>
    </div>
  );
}
