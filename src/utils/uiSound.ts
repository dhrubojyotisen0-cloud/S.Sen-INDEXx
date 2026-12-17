const TAP_SOUND_PREF_KEY = 'va_ui_tap_sound_v1';

let sharedAudioCtx: AudioContext | null = null;
let lastPlayMs = 0;

export type UiSoundKind = 'tap' | 'accent' | 'complete';

export function loadUiTapSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(TAP_SOUND_PREF_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // Ignore storage read errors
  }
  return true;
}

export function saveUiTapSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(TAP_SOUND_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage write errors
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }

  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Plays a soft, premium tactile "pik" droplet sound (non-mechanical, zero harsh click)
 * for interactive cards, module icons, navigation tabs, and primary buttons.
 */
export function playUiTapSound(kind: UiSoundKind = 'tap'): void {
  if (!loadUiTapSoundEnabled()) return;

  const nowMs = performance.now();
  if (kind !== 'complete' && nowMs - lastPlayMs < 40) return;
  lastPlayMs = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const t = ctx.currentTime;

    if (kind === 'complete') {
      // Soft two-note warm emerald completion chime (G5 -> C6)
      const notes = [
        { freq: 784, start: 0, dur: 0.14, peak: 0.045 },
        { freq: 1046.5, start: 0.065, dur: 0.22, peak: 0.055 },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, t + n.start);
        gain.gain.setValueAtTime(0.0001, t + n.start);
        gain.gain.linearRampToValueAtTime(n.peak, t + n.start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + n.start + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + n.start);
        osc.stop(t + n.start + n.dur + 0.01);
      }
      return;
    }

    // Crisp upward pitch-glide "pik" droplet pop (smooth sine, never watch-tick harshness)
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();
    const harmonicGain = ctx.createGain();

    osc.type = 'sine';
    harmonic.type = 'sine';

    if (kind === 'accent') {
      // Slightly richer golden "pik" for Quick Entry & primary CTAs
      osc.frequency.setValueAtTime(780, t);
      osc.frequency.exponentialRampToValueAtTime(1420, t + 0.024);
      harmonic.frequency.setValueAtTime(1560, t);
      harmonic.frequency.exponentialRampToValueAtTime(2400, t + 0.022);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);

      harmonicGain.gain.setValueAtTime(0.0001, t);
      harmonicGain.gain.linearRampToValueAtTime(0.014, t + 0.003);
      harmonicGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);
    } else {
      // Subtle, airy crystalline "pik" for Income, Revenue, cards, and icons
      osc.frequency.setValueAtTime(920, t);
      osc.frequency.exponentialRampToValueAtTime(1480, t + 0.018);
      harmonic.frequency.setValueAtTime(1840, t);
      harmonic.frequency.exponentialRampToValueAtTime(2600, t + 0.016);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.04, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);

      harmonicGain.gain.setValueAtTime(0.0001, t);
      harmonicGain.gain.linearRampToValueAtTime(0.01, t + 0.002);
      harmonicGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
    }

    osc.connect(gain);
    harmonic.connect(harmonicGain);
    gain.connect(ctx.destination);
    harmonicGain.connect(ctx.destination);

    const stopAt = t + (kind === 'accent' ? 0.058 : 0.045);
    osc.start(t);
    harmonic.start(t);
    osc.stop(stopAt);
    harmonic.stop(stopAt);
  } catch {
    // Ignore Web Audio autoplay blocks cleanly
  }
}
