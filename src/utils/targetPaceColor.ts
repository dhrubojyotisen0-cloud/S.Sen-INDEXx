import type { AppState } from '../types/fleet';
import { getLocalYm, getTargetForMonth } from '../data/seed';

export type PaceZone = 'green' | 'warming' | 'amber' | 'red';

export interface TargetPaceMetrics {
  activeYm: string;
  dayOfMonth: number;
  daysInMonth: number;
  monthlyTarget: number;
  currentMonthTotal: number;
  expectedToDate: number;
  diffFromExpected: number;
  pctVsExpected: number;
  shortfallRatio: number;
  /** Continuous 0..1 blend factor: 0 = Green/Yellow/Black, 1 = Red/Yellow/Black */
  mix: number;
  zone: PaceZone;
}

const FULL_RED_SHORTFALL = 0.55; // 55%+ behind expected pace-to-date reaches full Red/Yellow/Black

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function lerpHex(hexA: string, hexB: string, t: number): string {
  const k = clamp(t, 0, 1);
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

type RgbaTuple = readonly [number, number, number, number];

function lerpRgba(a: RgbaTuple, b: RgbaTuple, t: number): string {
  const k = clamp(t, 0, 1);
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  const al = +(a[3] + (b[3] - a[3]) * k).toFixed(3);
  return `rgba(${r}, ${g}, ${bl}, ${al})`;
}

/**
 * Computes continuous target pace for the active calendar month.
 * Example: 30-day month, Rs 30,000 target -> expected Rs 15,000 by the 15th.
 * - On target or ahead -> mix = 0 (Green + Yellow + Black)
 * - Behind expected pace -> mix grows smoothly from 0 -> 1 (gradually grading to Red + Yellow + Black)
 */
export function computeTargetPaceMetrics(
  state: Pick<AppState, 'inc' | 'target' | 'targetHistory'>,
  now: Date = new Date()
): TargetPaceMetrics {
  const activeYm = getLocalYm(now);
  const [year, month] = activeYm.split('-').map(Number);
  const daysInMonth = Math.max(1, new Date(year, month, 0).getDate());
  const dayOfMonth = clamp(now.getDate(), 1, daysInMonth);

  const monthData = state.inc[activeYm] || {};
  const currentMonthTotal = Object.values(monthData).reduce(
    (sum, v) => sum + (+v || 0),
    0
  );
  const monthlyTarget = Math.max(
    0,
    getTargetForMonth(activeYm, state.target, state.targetHistory)
  );

  const expectedRaw = monthlyTarget > 0 ? (monthlyTarget / daysInMonth) * dayOfMonth : 0;
  const expectedToDate = Math.round(expectedRaw);
  const diffFromExpected = Math.round(currentMonthTotal - expectedRaw);

  let pctVsExpected = 0;
  let shortfallRatio = 0;
  let mix = 0;

  if (expectedRaw > 0) {
    pctVsExpected = ((currentMonthTotal - expectedRaw) / expectedRaw) * 100;
    if (currentMonthTotal < expectedRaw) {
      shortfallRatio = clamp((expectedRaw - currentMonthTotal) / expectedRaw, 0, 1);
      // Gentle initial curve so small dips tint subtly while deep deficits grade into rich crimson
      mix = clamp(Math.pow(shortfallRatio / FULL_RED_SHORTFALL, 0.92), 0, 1);
    }
  }

  let zone: PaceZone = 'green';
  if (mix >= 0.68) {
    zone = 'red';
  } else if (mix >= 0.34) {
    zone = 'amber';
  } else if (mix > 0.03) {
    zone = 'warming';
  }

  return {
    activeYm,
    dayOfMonth,
    daysInMonth,
    monthlyTarget,
    currentMonthTotal,
    expectedToDate,
    diffFromExpected,
    pctVsExpected,
    shortfallRatio,
    mix,
    zone,
  };
}

/**
 * Applies smoothly interpolated CSS variables on <html> so the entire dashboard,
 * canvas, cards, accent buttons, and header shift gradually between
 * Green+Yellow+Black (mix=0) and Red+Yellow+Black (mix=1).
 */
export function applyPaceThemeVarsToDom(mix: number, theme: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  const t = clamp(mix, 0, 1);
  const root = document.documentElement;
  const style = root.style;
  const isDark = theme === 'dark';

  const canvasBg = isDark
    ? lerpHex('#0b0e08', '#0d0607', t)
    : lerpHex('#f3f6ec', '#faf2f2', t);

  style.setProperty('--pace-mix', t.toFixed(3));
  style.setProperty('--pace-canvas-bg', canvasBg);

  style.setProperty(
    '--pace-canvas-glow-1',
    isDark
      ? lerpRgba([176, 216, 48, 0.2], [220, 38, 38, 0.28], t)
      : lerpRgba([163, 214, 42, 0.16], [220, 38, 38, 0.14], t)
  );
  style.setProperty(
    '--pace-canvas-glow-2',
    isDark
      ? lerpRgba([34, 165, 86, 0.12], [234, 179, 8, 0.11], t)
      : lerpRgba([34, 197, 94, 0.1], [234, 179, 8, 0.11], t)
  );

  style.setProperty(
    '--pace-panel-top',
    isDark
      ? lerpRgba([24, 29, 19, 0.96], [32, 13, 15, 0.97], t)
      : lerpRgba([255, 255, 255, 0.98], [255, 251, 251, 0.98], t)
  );
  style.setProperty(
    '--pace-panel-bot',
    isDark
      ? lerpRgba([15, 18, 12, 0.96], [19, 8, 10, 0.97], t)
      : lerpRgba([246, 249, 240, 0.96], [252, 240, 240, 0.96], t)
  );
  style.setProperty(
    '--pace-panel-border',
    isDark
      ? lerpRgba([190, 232, 85, 0.16], [239, 68, 68, 0.25], t)
      : lerpRgba([195, 206, 174, 0.78], [235, 180, 180, 0.85], t)
  );
  style.setProperty(
    '--pace-panel-shadow',
    isDark
      ? lerpRgba([4, 6, 3, 0.88], [18, 3, 4, 0.92], t)
      : lerpRgba([20, 26, 14, 0.1], [48, 10, 12, 0.1], t)
  );
  style.setProperty(
    '--pace-panel-inset',
    isDark
      ? lerpRgba([224, 250, 130, 0.09], [252, 165, 165, 0.11], t)
      : lerpRgba([255, 255, 255, 1], [255, 255, 255, 1], t)
  );

  style.setProperty(
    '--pace-hover-border',
    isDark
      ? lerpRgba([190, 242, 100, 0.42], [248, 113, 113, 0.46], t)
      : lerpRgba([132, 204, 22, 0.55], [239, 68, 68, 0.52], t)
  );
  style.setProperty(
    '--pace-hover-glow',
    isDark
      ? lerpRgba([163, 230, 53, 0.18], [239, 68, 68, 0.22], t)
      : lerpRgba([163, 230, 53, 0.18], [239, 68, 68, 0.16], t)
  );

  // Hero card deep gradient (dark olive-green -> deep crimson-red, preserving dark base)
  style.setProperty('--pace-hero-1', lerpHex('#2b3a12', '#4c1217', t));
  style.setProperty('--pace-hero-2', lerpHex('#1b240c', '#2a0a0d', t));
  style.setProperty('--pace-hero-3', lerpHex('#0e1209', '#120608', t));
  style.setProperty(
    '--pace-hero-glow-1',
    lerpRgba([212, 243, 74, 0.26], [250, 204, 21, 0.18], t)
  );
  style.setProperty(
    '--pace-hero-glow-2',
    lerpRgba([34, 165, 86, 0.2], [220, 38, 38, 0.3], t)
  );
  style.setProperty(
    '--pace-hero-border',
    lerpRgba([212, 243, 74, 0.26], [248, 113, 113, 0.3], t)
  );
  style.setProperty(
    '--pace-hero-inset',
    lerpRgba([228, 252, 132, 0.24], [254, 202, 202, 0.18], t)
  );
  style.setProperty(
    '--pace-hero-shadow',
    lerpRgba([12, 18, 6, 0.65], [24, 4, 6, 0.72], t)
  );

  // Subtiles inside hero & dark panels
  style.setProperty(
    '--pace-subtile-bg',
    lerpRgba([212, 243, 74, 0.1], [239, 68, 68, 0.13], t)
  );
  style.setProperty(
    '--pace-subtile-border',
    lerpRgba([212, 243, 74, 0.22], [248, 113, 113, 0.26], t)
  );

  // Quick Entry / Accent CTA stays vibrant Yellow/Gold across both extremes
  style.setProperty('--pace-accent-top', lerpHex('#dcf854', '#fde047', t));
  style.setProperty('--pace-accent-bot', lerpHex('#b5dc2e', '#eab308', t));
  style.setProperty(
    '--pace-accent-glow',
    lerpRgba([173, 218, 42, 0.38], [250, 204, 21, 0.44], t)
  );
  style.setProperty(
    '--pace-accent-hover-glow',
    lerpRgba([173, 218, 42, 0.48], [250, 204, 21, 0.56], t)
  );

  // Hero Electric Zap Icon Box & Progress Bar
  style.setProperty(
    '--pace-zap-bg',
    lerpRgba([16, 185, 129, 0.2], [239, 68, 68, 0.22], t)
  );
  style.setProperty(
    '--pace-zap-border',
    lerpRgba([52, 211, 153, 0.4], [248, 113, 113, 0.44], t)
  );
  style.setProperty('--pace-zap-icon', lerpHex('#34d399', '#f87171', t));

  style.setProperty('--pace-bar-from', lerpHex('#10b981', '#ef4444', t));
  style.setProperty('--pace-bar-via', lerpHex('#a3e635', '#f59e0b', t));
  style.setProperty('--pace-bar-to', lerpHex('#bef264', '#fde047', t));
  style.setProperty(
    '--pace-bar-glow',
    lerpRgba([163, 230, 53, 0.45], [245, 158, 11, 0.48], t)
  );
  style.setProperty('--pace-pct-text', lerpHex('#bef264', '#fde047', t));

  // Header Profile Chip & Admin Chip
  style.setProperty(
    '--pace-profile-bg',
    isDark
      ? lerpRgba([132, 204, 22, 0.12], [220, 38, 38, 0.16], t)
      : lerpRgba([132, 204, 22, 0.14], [220, 38, 38, 0.1], t)
  );
  style.setProperty(
    '--pace-profile-border',
    isDark
      ? lerpRgba([132, 204, 22, 0.35], [248, 113, 113, 0.4], t)
      : lerpRgba([132, 204, 22, 0.35], [220, 38, 38, 0.35], t)
  );
  style.setProperty(
    '--pace-profile-text',
    isDark ? lerpHex('#d9f99d', '#fde047', t) : lerpHex('#1e293b', '#991b1b', t)
  );
  style.setProperty(
    '--pace-profile-icon',
    isDark ? lerpHex('#bef264', '#facc15', t) : lerpHex('#4d7c0f', '#dc2626', t)
  );

  // ModuleLogo tile surfaces for pace-reactive cards (Income & Revenue)
  style.setProperty(
    '--pace-tile-bg-1',
    lerpRgba([163, 230, 53, 0.25], [248, 113, 113, 0.26], t)
  );
  style.setProperty(
    '--pace-tile-bg-2',
    lerpRgba([16, 185, 129, 0.14], [127, 29, 29, 0.18], t)
  );
  style.setProperty(
    '--pace-tile-border',
    lerpRgba([132, 204, 22, 0.36], [248, 113, 113, 0.38], t)
  );
  style.setProperty(
    '--pace-tile-shadow',
    isDark
      ? lerpRgba([163, 230, 53, 0.28], [239, 68, 68, 0.28], t)
      : lerpRgba([132, 204, 22, 0.42], [220, 38, 38, 0.38], t)
  );

  // Sync mobile browser bar color smoothly with current canvas color
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', canvasBg);
  }
}
