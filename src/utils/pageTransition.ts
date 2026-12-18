import type React from 'react';
import { flushSync } from 'react-dom';

export interface PageTransitionOrigin {
  x: number;
  y: number;
  startRadius?: number;
}

export interface PageTransitionOptions {
  event?: React.SyntheticEvent | MouseEvent | null;
  origin?: PageTransitionOrigin | null;
  commitState: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollTopInstant(): void {
  try {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo(0, 0);
  }
}

function settleEnterAnimations(): void {
  document
    .querySelectorAll('.view-enter, .card-stagger-in, .header-title-enter, .tab-panel-enter')
    .forEach((el) => el.classList.add('vt-settled'));
}

function resolveOriginCoords(
  event?: React.SyntheticEvent | MouseEvent | null,
  explicitOrigin?: PageTransitionOrigin | null
): { x: number; y: number; startRadius: number } {
  if (
    explicitOrigin &&
    Number.isFinite(explicitOrigin.x) &&
    Number.isFinite(explicitOrigin.y)
  ) {
    return {
      x: explicitOrigin.x,
      y: explicitOrigin.y,
      startRadius: explicitOrigin.startRadius ?? 28,
    };
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let x = vw / 2;
  let y = vh / 2;
  let startRadius = 18;

  if (!event) return { x, y, startRadius };

  const nativeEvt = 'nativeEvent' in event ? event.nativeEvent : event;
  const currentTarget =
    'currentTarget' in event && event.currentTarget instanceof Element
      ? event.currentTarget
      : nativeEvt instanceof Event && nativeEvt.target instanceof Element
      ? nativeEvt.target.closest('button, a, [role="button"]') || nativeEvt.target
      : null;

  if (currentTarget instanceof Element) {
    const rect = currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      startRadius = Math.min(48, Math.max(18, Math.min(rect.width, rect.height) * 0.42));
      if (
        nativeEvt instanceof MouseEvent &&
        (nativeEvt.clientX > 0 || nativeEvt.clientY > 0)
      ) {
        x = nativeEvt.clientX;
        y = nativeEvt.clientY;
      } else {
        x = rect.left + rect.width / 2;
        y = rect.top + rect.height / 2;
      }
      return { x, y, startRadius };
    }
  }

  if (
    nativeEvt instanceof MouseEvent &&
    (nativeEvt.clientX > 0 || nativeEvt.clientY > 0)
  ) {
    x = nativeEvt.clientX;
    y = nativeEvt.clientY;
  }

  return { x, y, startRadius };
}

function runFallbackOverlayWipe(x: number, y: number, endRadius: number, isDark: boolean): void {
  const overlay = document.createElement('div');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.zIndex = '99999';
  overlay.style.pointerEvents = 'none';
  overlay.style.background = isDark
    ? 'radial-gradient(circle at center, rgba(163, 230, 53, 0.16) 0%, rgba(11, 14, 8, 0.35) 70%, transparent 100%)'
    : 'radial-gradient(circle at center, rgba(132, 204, 22, 0.18) 0%, rgba(243, 246, 236, 0.35) 70%, transparent 100%)';
  overlay.style.clipPath = `circle(18px at ${x}px ${y}px)`;

  document.body.appendChild(overlay);

  const anim = overlay.animate(
    [
      { clipPath: `circle(18px at ${x}px ${y}px)`, opacity: 0.9 },
      { clipPath: `circle(${endRadius}px at ${x}px ${y}px)`, opacity: 0 },
    ],
    {
      duration: 580,
      easing: 'cubic-bezier(0.32, 0.08, 0.24, 1)',
      fill: 'forwards',
    }
  );

  anim.onfinish = () => overlay.remove();
  anim.oncancel = () => overlay.remove();
}

type DocWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void | Promise<void>) => {
    ready: Promise<void>;
    finished: Promise<void>;
    skipTransition?: () => void;
  };
};

let activeTransitionToken = 0;

/**
 * Transitions smoothly between app views with a fast radial reveal blooming
 * cleanly from Frame 0 from the exact clicked card/icon/button coordinates.
 */
export function runPageNavigationTransition({
  event,
  origin,
  commitState,
}: PageTransitionOptions): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    commitState();
    return;
  }

  if (prefersReducedMotion()) {
    commitState();
    scrollTopInstant();
    return;
  }

  const { x, y, startRadius } = resolveOriginCoords(event, origin);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const endRadius = Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y));
  const doc = document as DocWithViewTransition;
  const root = document.documentElement;

  if (typeof doc.startViewTransition === 'function') {
    const token = ++activeTransitionToken;
    root.style.setProperty('--vt-x', `${x}px`);
    root.style.setProperty('--vt-y', `${y}px`);
    root.style.setProperty('--vt-r0', `${startRadius}px`);
    root.style.setProperty('--vt-r1', `${endRadius}px`);
    root.classList.add('page-wipe-active');

    let transition: ReturnType<NonNullable<DocWithViewTransition['startViewTransition']>>;
    try {
      transition = doc.startViewTransition(() => {
        flushSync(() => {
          commitState();
        });
        settleEnterAnimations();
        scrollTopInstant();
      });
    } catch {
      if (token === activeTransitionToken) {
        root.classList.remove('page-wipe-active');
      }
      commitState();
      scrollTopInstant();
      return;
    }

    transition.finished
      .catch(() => {})
      .finally(() => {
        if (token === activeTransitionToken) {
          root.classList.remove('page-wipe-active');
        }
      });
    return;
  }

  commitState();
  scrollTopInstant();
  runFallbackOverlayWipe(x, y, endRadius, root.classList.contains('dark'));
}
