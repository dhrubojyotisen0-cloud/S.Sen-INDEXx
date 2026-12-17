import { useEffect, type RefObject } from 'react';

function isIgnoredTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest('[role="dialog"]') ||
    target.closest('[data-mobile-drawer="true"]') ||
    target.closest('input[type="range"], select, textarea')
  ) {
    return true;
  }
  return false;
}

function hasScrollableAncestorRoom(
  target: EventTarget | null,
  boundaryEl: HTMLElement,
  deltaY: number
): boolean {
  if (!(target instanceof Element) || deltaY === 0) return false;
  let cur: Element | null = target;
  while (cur && cur !== boundaryEl && cur !== document.body && cur !== document.documentElement) {
    if (cur instanceof HTMLElement) {
      const style = window.getComputedStyle(cur);
      const overflowY = style.overflowY;
      if (
        (overflowY === 'auto' || overflowY === 'scroll') &&
        cur.scrollHeight > cur.clientHeight + 1
      ) {
        const atTop = cur.scrollTop <= 1;
        const atBottom = cur.scrollTop + cur.clientHeight >= cur.scrollHeight - 1;
        if ((deltaY > 0 && !atTop) || (deltaY < 0 && !atBottom)) {
          return true;
        }
      }
    }
    cur = cur.parentElement;
  }
  return false;
}

function computeDampedPull(rawPull: number, maxPull: number): number {
  if (rawPull === 0) return 0;
  const abs = Math.abs(rawPull);
  const damped = maxPull * (1 - Math.exp(-abs / 210));
  return damped * Math.sign(rawPull);
}

/**
 * Adds smooth iOS-style rubber-band overscroll stretch & spring snap-back
 * when scrolling past the top or bottom edge of the main viewport.
 */
export function useRubberBandScroll(containerRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let trackingTouch = false;
    let horizontalLocked = false;
    let pulling = false;
    let rawPull = 0;
    let wheelPull = 0;
    let wheelTimer: number | null = null;
    let cleanupTimer: number | null = null;

    const clearTimers = () => {
      if (wheelTimer !== null) {
        window.clearTimeout(wheelTimer);
        wheelTimer = null;
      }
      if (cleanupTimer !== null) {
        window.clearTimeout(cleanupTimer);
        cleanupTimer = null;
      }
    };

    const applyPullTransform = (offset: number, instant: boolean) => {
      if (cleanupTimer !== null) {
        window.clearTimeout(cleanupTimer);
        cleanupTimer = null;
      }
      const stretch = 1 + Math.min(0.032, Math.abs(offset) / 1950);
      el.style.willChange = 'transform';
      el.style.transformOrigin = offset >= 0 ? 'top center' : 'bottom center';
      el.style.transition = instant
        ? 'none'
        : 'transform 120ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0) scaleY(${stretch.toFixed(4)})`;
    };

    const snapBack = () => {
      if (rawPull === 0 && wheelPull === 0 && !el.style.transform) return;
      rawPull = 0;
      wheelPull = 0;
      pulling = false;
      el.style.transition = 'transform 520ms cubic-bezier(0.22, 1.32, 0.36, 1)';
      el.style.transform = 'translate3d(0, 0, 0) scaleY(1)';

      if (cleanupTimer !== null) window.clearTimeout(cleanupTimer);
      cleanupTimer = window.setTimeout(() => {
        el.style.transition = '';
        el.style.transform = '';
        el.style.transformOrigin = '';
        el.style.willChange = '';
        cleanupTimer = null;
      }, 540);
    };

    const isAtTop = () => window.scrollY <= 1;
    const isAtBottom = () =>
      window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || isIgnoredTarget(e.target)) {
        trackingTouch = false;
        return;
      }
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      lastY = touch.clientY;
      trackingTouch = true;
      horizontalLocked = false;
      pulling = false;
      rawPull = 0;
      wheelPull = 0;
      if (wheelTimer !== null) {
        window.clearTimeout(wheelTimer);
        wheelTimer = null;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!trackingTouch || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const totalDx = touch.clientX - startX;
      const totalDy = touch.clientY - startY;
      const stepDy = touch.clientY - lastY;
      lastY = touch.clientY;

      if (!pulling) {
        if (horizontalLocked) return;
        if (Math.abs(totalDx) > 8 && Math.abs(totalDx) > Math.abs(totalDy) * 1.15) {
          horizontalLocked = true;
          return;
        }
        if (hasScrollableAncestorRoom(e.target, el, stepDy)) {
          return;
        }
        const canPullDown = isAtTop() && stepDy > 0.5;
        const canPullUp = isAtBottom() && stepDy < -0.5;
        if (!canPullDown && !canPullUp) {
          return;
        }
        pulling = true;
      }

      const nextRaw = rawPull + stepDy;
      // If user reverses direction back past resting point, release pull smoothly
      if (
        (rawPull > 0 && nextRaw <= 0) ||
        (rawPull < 0 && nextRaw >= 0)
      ) {
        rawPull = 0;
        pulling = false;
        el.style.transition = '';
        el.style.transform = '';
        el.style.transformOrigin = '';
        el.style.willChange = '';
        return;
      }

      rawPull = Math.max(-260, Math.min(260, nextRaw));
      const damped = computeDampedPull(rawPull, 68);
      applyPullTransform(damped, true);

      if (e.cancelable) {
        e.preventDefault();
      }
    };

    const handleTouchEnd = () => {
      if (!trackingTouch) return;
      trackingTouch = false;
      horizontalLocked = false;
      if (pulling || rawPull !== 0) {
        snapBack();
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (trackingTouch || isIgnoredTarget(e.target)) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (Math.abs(e.deltaY) < 1) return;

      // Wheel deltaY < 0 scrolls up (pulls page down at top); deltaY > 0 scrolls down (pulls page up at bottom)
      const pullDir = -e.deltaY;
      if (hasScrollableAncestorRoom(e.target, el, pullDir)) return;

      const canBounceTop = isAtTop() && e.deltaY < 0;
      const canBounceBottom = isAtBottom() && e.deltaY > 0;
      if (!canBounceTop && !canBounceBottom && wheelPull === 0) {
        return;
      }

      if (
        (canBounceTop && wheelPull >= 0) ||
        (canBounceBottom && wheelPull <= 0)
      ) {
        wheelPull = Math.max(-180, Math.min(180, wheelPull + pullDir * 0.48));
        const damped = computeDampedPull(wheelPull, 44);
        applyPullTransform(damped, false);

        if (wheelTimer !== null) window.clearTimeout(wheelTimer);
        wheelTimer = window.setTimeout(() => {
          wheelTimer = null;
          snapBack();
        }, 110);
      } else if (wheelPull !== 0) {
        snapBack();
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    window.addEventListener('wheel', handleWheel, { passive: true });

    return () => {
      clearTimers();
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
      window.removeEventListener('wheel', handleWheel);
      el.style.transition = '';
      el.style.transform = '';
      el.style.transformOrigin = '';
      el.style.willChange = '';
    };
  }, [containerRef]);
}
