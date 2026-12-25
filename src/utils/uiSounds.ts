const MUTE_KEY = 'aa_ui_sound_muted';

let sharedCtx: AudioContext | null = null;

type WindowWithWebkitAudio = Window & {
  webkitAudioContext?: typeof AudioContext;
};

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedCtx) return sharedCtx;
  const AudioCtor = window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
  if (!AudioCtor) return null;
  try {
    sharedCtx = new AudioCtor();
    return sharedCtx;
  } catch {
    return null;
  }
}

export function isUiSoundMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setUiSoundMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage quota errors
  }
}

export function unlockUiAudio(): AudioContext | null {
  if (isUiSoundMuted()) return null;
  const ctx = getAudioContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function playTone(
  ctx: AudioContext,
  opts: {
    freq: number;
    endFreq?: number;
    startOffset: number;
    duration: number;
    gain: number;
    type?: OscillatorType;
  }
): void {
  try {
    const now = ctx.currentTime + opts.startOffset;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.freq, now);
    if (opts.endFreq && opts.endFreq !== opts.freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), now + opts.duration);
    }

    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(opts.gain, now + Math.min(0.025, opts.duration * 0.22));
    amp.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    osc.connect(amp);
    amp.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + opts.duration + 0.03);
  } catch {
    // Silently ignore Web Audio scheduling errors
  }
}

/**
 * Gentle cinematic splash intro sound:
 * - Soft emerald pop on the 'A' mark scale-in
 * - Airy harmonic shimmer on the app name reveal
 * - Subtle closing dot bloom chime
 */
export function playSplashIntroSound(): boolean {
  if (isUiSoundMuted()) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  if (ctx.state !== 'running') return false;

  // Phase 1: Soft low-to-mid swell as 'A' pops large
  playTone(ctx, { freq: 293.66, endFreq: 440, startOffset: 0.02, duration: 0.34, gain: 0.055, type: 'sine' });
  playTone(ctx, { freq: 587.33, startOffset: 0.14, duration: 0.28, gain: 0.028, type: 'triangle' });

  // Phase 2: Warm shimmer chord as app name appears
  playTone(ctx, { freq: 523.25, startOffset: 0.88, duration: 0.42, gain: 0.04, type: 'sine' });
  playTone(ctx, { freq: 659.25, startOffset: 0.94, duration: 0.45, gain: 0.035, type: 'sine' });
  playTone(ctx, { freq: 783.99, startOffset: 1.0, duration: 0.48, gain: 0.03, type: 'triangle' });

  // Phase 3: Crisp delicate dot drop right before revealing Get Started
  playTone(ctx, { freq: 659.25, endFreq: 987.77, startOffset: 1.62, duration: 0.28, gain: 0.035, type: 'sine' });
  return true;
}

/** Subtle micro-tick for buttons like Get Started / Back */
export function playSoftTap(): void {
  const ctx = unlockUiAudio();
  if (!ctx) return;
  playTone(ctx, { freq: 520, endFreq: 360, startOffset: 0, duration: 0.055, gain: 0.045, type: 'triangle' });
}

/** Smooth rising two-note chime when moving from Get Started → Login */
export function playSlideChime(): void {
  const ctx = unlockUiAudio();
  if (!ctx) return;
  playTone(ctx, { freq: 440, endFreq: 493.88, startOffset: 0, duration: 0.16, gain: 0.042, type: 'sine' });
  playTone(ctx, { freq: 659.25, startOffset: 0.065, duration: 0.26, gain: 0.05, type: 'sine' });
}

/** Soft uplifting triad on account confirmation */
export function playSuccessChime(): void {
  const ctx = unlockUiAudio();
  if (!ctx) return;
  playTone(ctx, { freq: 523.25, startOffset: 0, duration: 0.22, gain: 0.042, type: 'sine' });
  playTone(ctx, { freq: 659.25, startOffset: 0.075, duration: 0.24, gain: 0.042, type: 'sine' });
  playTone(ctx, { freq: 783.99, startOffset: 0.15, duration: 0.34, gain: 0.048, type: 'triangle' });
}
