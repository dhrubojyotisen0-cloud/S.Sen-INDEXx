import type React from 'react';
import { flushSync } from 'react-dom';
import { applyPaceThemeVarsToDom } from './targetPaceColor';

export type ThemeMode = 'dark' | 'light';

interface ViewTransitionHandle {
  ready: Promise<void>;
  finished: Promise<void>;
}

type StartViewTransitionFn = (updateCallback: () => void) => ViewTransitionHandle;

export function applyThemeToDom(theme: ThemeMode): void {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  const rawMix = parseFloat(root.style.getPropertyValue('--pace-mix') || '0');
  applyPaceThemeVarsToDom(Number.isFinite(rawMix) ? rawMix : 0, theme);
}

function resolveTriggerOrigin(
  event?: React.MouseEvent<HTMLElement>
): { x: number; y: number } {
  if (event) {
    const { clientX, clientY, currentTarget } = event;
    if (clientX > 0 || clientY > 0) {
      return { x: clientX, y: clientY };
    }
    if (currentTarget instanceof HTMLElement) {
      const switchEl = currentTarget.querySelector('[data-theme-switch-track]');
      const rect = (switchEl instanceof HTMLElement ? switchEl : currentTarget).getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    }
  }
  return {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
  };
}

function runRadialOverlayFallback(
  x: number,
  y: number,
  endRadius: number,
  nextTheme: ThemeMode,
  commitState: () => void
): void {
  const overlay = document.createElement('div');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.zIndex = '99999';
  overlay.style.pointerEvents = 'none';
  overlay.style.clipPath = `circle(0px at ${x}px ${y}px)`;

  if (nextTheme === 'dark') {
    overlay.style.backgroundColor = '#0b0e08';
    overlay.style.backgroundImage = `radial-gradient(circle at ${x}px ${y}px, rgba(163, 230, 53, 0.22) 0%, rgba(20, 24, 16, 0.96) 28%, #0b0e08 62%)`;
  } else {
    overlay.style.backgroundColor = '#f3f6ec';
    overlay.style.backgroundImage = `radial-gradient(circle at ${x}px ${y}px, rgba(163, 214, 42, 0.24) 0%, rgba(237, 241, 228, 0.96) 28%, #f3f6ec 62%)`;
  }

  document.body.appendChild(overlay);

  const expandAnim = overlay.animate(
    [
      { clipPath: `circle(0px at ${x}px ${y}px)` },
      { clipPath: `circle(${endRadius}px at ${x}px ${y}px)` },
    ],
    {
      duration: 380,
      easing: 'ease-in-out',
      fill: 'forwards',
    }
  );

  expandAnim.onfinish = () => {
    applyThemeToDom(nextTheme);
    flushSync(commitState);

    const fadeAnim = overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 180,
      easing: 'ease-in-out',
      fill: 'forwards',
    });

    fadeAnim.onfinish = () => {
      overlay.remove();
    };
    fadeAnim.oncancel = () => {
      overlay.remove();
    };
  };

  expandAnim.oncancel = () => {
    overlay.remove();
    applyThemeToDom(nextTheme);
    commitState();
  };
}

let activeWipeToken = 0;

export function runThemeWipeTransition(params: {
  nextTheme: ThemeMode;
  event?: React.MouseEvent<HTMLElement>;
  commitState: () => void;
}): void {
  const { nextTheme, event, commitState } = params;
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reducedMotion || typeof document === 'undefined') {
    applyThemeToDom(nextTheme);
    commitState();
    return;
  }

  const { x, y } = resolveTriggerOrigin(event);
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const docWithVT = document as Document & {
    startViewTransition?: StartViewTransitionFn;
  };

  if (typeof docWithVT.startViewTransition !== 'function') {
    runRadialOverlayFallback(x, y, endRadius, nextTheme, commitState);
    return;
  }

  const token = ++activeWipeToken;
  const root = document.documentElement;
  root.classList.add('theme-wipe-active');

  try {
    const transition = docWithVT.startViewTransition(() => {
      applyThemeToDom(nextTheme);
      flushSync(commitState);
    });

    transition.ready
      .then(() => {
        if (token !== activeWipeToken) return;
        root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 560,
            easing: 'ease-in-out',
            fill: 'both',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {
        // Fallback already reflected synchronously inside startViewTransition callback
      });

    transition.finished
      .catch(() => {
        // Ignore aborted transition rejections on rapid re-toggle
      })
      .finally(() => {
        if (token === activeWipeToken) {
          root.classList.remove('theme-wipe-active');
        }
      });
  } catch {
    root.classList.remove('theme-wipe-active');
    runRadialOverlayFallback(x, y, endRadius, nextTheme, commitState);
  }
}
