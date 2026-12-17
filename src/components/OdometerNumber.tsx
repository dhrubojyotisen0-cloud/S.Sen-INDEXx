import { useEffect, useState } from 'react';
import { formatCurrency } from '../data/seed';

interface OdometerNumberProps {
  value: number;
  className?: string;
}

// 3 full 0-9 cycles so right-hand digits can perform realistic multi-turn odometer rolls
const DIGIT_STRIP = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
];

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function OdometerNumber({ value, className = '' }: OdometerNumberProps) {
  const safeVal = Math.max(0, Math.round(Number(value) || 0));
  const formatted = formatCurrency(safeVal);
  const chars = formatted.split('');
  const totalDigits = chars.filter((ch) => ch >= '0' && ch <= '9').length;

  const [active, setActive] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    if (prefersReducedMotion()) {
      setActive(true);
      return;
    }
    if (safeVal <= 0) {
      setActive(false);
      return;
    }
    if (!active) {
      const raf = window.requestAnimationFrame(() => {
        setActive(true);
      });
      return () => {
        window.cancelAnimationFrame(raf);
      };
    }
  }, [safeVal, active]);

  let digitCursor = 0;

  return (
    <span
      className={`inline-flex items-baseline tabular-nums ${className}`}
      aria-label={formatted}
    >
      {chars.map((ch, charIdx) => {
        const isDigit = ch >= '0' && ch <= '9';
        if (!isDigit) {
          return (
            <span
              key={`sep-${chars.length - charIdx}`}
              aria-hidden="true"
              className="inline-block"
            >
              {ch}
            </span>
          );
        }

        const digit = Number(ch);
        const orderFromLeft = digitCursor;
        const posFromRight = totalDigits - 1 - orderFromLeft;
        digitCursor += 1;

        const extraCycles =
          safeVal === 0
            ? 0
            : posFromRight === 0
            ? 2
            : posFromRight === 1
            ? 1
            : posFromRight === 2 && digit === 0
            ? 1
            : 0;

        const targetStep = safeVal === 0 ? 0 : extraCycles * 10 + digit;
        const step = active ? targetStep : 0;
        const durationMs = 460 + orderFromLeft * 55;
        const delayMs = orderFromLeft * 18;

        return (
          <span
            key={`digit-${posFromRight}`}
            aria-hidden="true"
            className="odometer-window relative inline-block overflow-hidden align-bottom select-none"
            style={{ height: '1.14em', lineHeight: '1.14em' }}
          >
            <span
              className="flex flex-col will-change-transform"
              style={{
                transform: `translate3d(0, -${(step / DIGIT_STRIP.length) * 100}%, 0)`,
                transitionProperty: active ? 'transform' : 'none',
                transitionDuration: active ? `${durationMs}ms` : '0ms',
                transitionDelay: active ? `${delayMs}ms` : '0ms',
                transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.28, 1)',
              }}
            >
              {DIGIT_STRIP.map((num, idx) => (
                <span
                  key={idx}
                  className="flex items-center justify-center"
                  style={{ height: '1.14em', lineHeight: '1.14em' }}
                >
                  {num}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
