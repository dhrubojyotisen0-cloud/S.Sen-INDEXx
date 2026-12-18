import { useId } from 'react';
import { lerpHex } from '../utils/targetPaceColor';

export type ModuleLogoVariant = 'inc' | 'rev' | 'mt' | 'due' | 'docs' | 'tracking' | 'admin';
export type ModuleLogoSize = 'xs' | 'md' | 'lg';

interface ModuleLogoProps {
  variant: ModuleLogoVariant;
  size?: ModuleLogoSize;
  active?: boolean;
  paceMix?: number;
  className?: string;
}

const TILE_STYLES: Record<
  ModuleLogoVariant,
  {
    boxClass: string;
    activeMiniClass: string;
    miniClass: string;
  }
> = {
  inc: {
    boxClass:
      'bg-gradient-to-br from-lime-400/25 via-emerald-500/15 to-lime-950/15 border border-lime-500/35 dark:border-lime-400/35 shadow-[0_6px_18px_-6px_rgba(132,204,22,0.45),inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[0_8px_20px_-6px_rgba(163,230,53,0.28),inset_0_1px_0_rgba(217,249,157,0.22)]',
    miniClass: 'bg-lime-500/15 border border-lime-500/30',
    activeMiniClass: 'bg-[#0b0e08]/88 border border-[#0b0e08]/25 shadow-xs',
  },
  rev: {
    boxClass:
      'bg-gradient-to-br from-emerald-400/25 via-lime-400/15 to-emerald-950/15 border border-emerald-500/35 dark:border-emerald-400/35 shadow-[0_6px_18px_-6px_rgba(16,185,129,0.45),inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[0_8px_20px_-6px_rgba(52,211,153,0.28),inset_0_1px_0_rgba(167,243,208,0.22)]',
    miniClass: 'bg-emerald-500/15 border border-emerald-500/30',
    activeMiniClass: 'bg-[#0b0e08]/88 border border-[#0b0e08]/25 shadow-xs',
  },
  mt: {
    boxClass:
      'bg-gradient-to-br from-amber-400/25 via-yellow-500/15 to-orange-950/15 border border-amber-500/35 dark:border-amber-400/35 shadow-[0_6px_18px_-6px_rgba(245,158,11,0.42),inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[0_8px_20px_-6px_rgba(251,191,36,0.26),inset_0_1px_0_rgba(253,230,138,0.22)]',
    miniClass: 'bg-amber-500/15 border border-amber-500/30',
    activeMiniClass: 'bg-[#0b0e08]/88 border border-[#0b0e08]/25 shadow-xs',
  },
  due: {
    boxClass:
      'bg-gradient-to-br from-rose-400/22 via-amber-400/12 to-rose-950/15 border border-rose-500/35 dark:border-rose-400/35 shadow-[0_6px_18px_-6px_rgba(244,63,94,0.38),inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[0_8px_20px_-6px_rgba(251,113,133,0.25),inset_0_1px_0_rgba(254,205,211,0.22)]',
    miniClass: 'bg-rose-500/15 border border-rose-500/30',
    activeMiniClass: 'bg-[#0b0e08]/88 border border-[#0b0e08]/25 shadow-xs',
  },
  docs: {
    boxClass:
      'bg-gradient-to-br from-teal-400/25 via-lime-400/12 to-teal-950/15 border border-teal-500/35 dark:border-teal-400/35 shadow-[0_6px_18px_-6px_rgba(20,184,166,0.42),inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[0_8px_20px_-6px_rgba(45,212,191,0.28),inset_0_1px_0_rgba(153,246,228,0.22)]',
    miniClass: 'bg-teal-500/15 border border-teal-500/30',
    activeMiniClass: 'bg-[#0b0e08]/88 border border-[#0b0e08]/25 shadow-xs',
  },
  tracking: {
    boxClass:
      'bg-gradient-to-br from-sky-400/25 via-cyan-400/15 to-emerald-950/15 border border-sky-500/35 dark:border-sky-400/35 shadow-[0_6px_18px_-6px_rgba(14,165,233,0.42),inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[0_8px_20px_-6px_rgba(56,189,248,0.28),inset_0_1px_0_rgba(186,230,253,0.22)]',
    miniClass: 'bg-sky-500/15 border border-sky-500/30',
    activeMiniClass: 'bg-[#0b0e08]/88 border border-[#0b0e08]/25 shadow-xs',
  },
  admin: {
    boxClass:
      'bg-gradient-to-br from-emerald-400/28 via-lime-400/18 to-yellow-950/20 border border-lime-500/40 dark:border-lime-400/40 shadow-[0_6px_18px_-6px_rgba(16,185,129,0.45),inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[0_8px_20px_-6px_rgba(163,230,53,0.3),inset_0_1px_0_rgba(217,249,157,0.24)]',
    miniClass: 'bg-lime-500/18 border border-lime-500/35',
    activeMiniClass: 'bg-[#0b0e08]/88 border border-[#0b0e08]/25 shadow-xs',
  },
};

export function ModuleLogo({
  variant,
  size = 'lg',
  active = false,
  paceMix = 0,
  className = '',
}: ModuleLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const style = TILE_STYLES[variant];
  const isPaceTile = variant === 'inc' || variant === 'rev';

  const containerCls =
    size === 'xs'
      ? `flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
          active
            ? style.activeMiniClass
            : isPaceTile
            ? 'pace-tile-mini'
            : style.miniClass
        }`
      : size === 'md'
      ? `flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
          isPaceTile ? 'pace-tile-surface' : style.boxClass
        }`
      : `flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl ${
          isPaceTile ? 'pace-tile-surface' : style.boxClass
        }`;

  const svgCls =
    size === 'xs'
      ? 'h-4 w-4'
      : size === 'md'
      ? 'h-7 w-7'
      : 'h-8 w-8';

  return (
    <div className={`${containerCls} ${className}`}>
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={svgCls}
        aria-hidden="true"
      >
        {variant === 'inc' && (
          <>
            <defs>
              <linearGradient id={`${uid}-coin`} x1="15" y1="3" x2="29" y2="17" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="55%" stopColor="#facc15" />
                <stop offset="100%" stopColor="#ca8a04" />
              </linearGradient>
              <linearGradient id={`${uid}-wallet`} x1="4" y1="11" x2="30" y2="31" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#84cc16', '#f87171', paceMix)} />
                <stop offset="52%" stopColor={lerpHex('#16a34a', '#dc2626', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#14532d', '#7f1d1d', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-flap`} x1="20" y1="17" x2="32" y2="25" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#d9f99d', '#fde047', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#84cc16', '#eab308', paceMix)} />
              </linearGradient>
            </defs>
            {/* Glowing Rupee coin peeking out */}
            <circle cx="22" cy="11" r="7.2" fill={`url(#${uid}-coin)`} stroke="#fef9c3" strokeWidth="1" />
            {/* Clean geometric Rupee symbol */}
            <path
              d="M19.3 8.2h5.2M19.3 10.4h5.2M20.4 8.2c1.6 0 2.5.8 2.5 2.1 0 1.4-1 2.2-2.7 2.2h-.6l3 2.8"
              stroke="#713f12"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Sparkle accent */}
            <path
              d="M9 7.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"
              fill={lerpHex('#bef264', '#fde047', paceMix)}
            />
            {/* Wallet body */}
            <rect
              x="4.5"
              y="12.5"
              width="25.5"
              height="18.5"
              rx="4.8"
              fill={`url(#${uid}-wallet)`}
              stroke={lerpHex('#bef264', '#fca5a5', paceMix)}
              strokeOpacity="0.65"
              strokeWidth="1.15"
            />
            {/* Inner stitch line */}
            <path
              d="M8.5 15.8h15"
              stroke="#fef9c3"
              strokeOpacity="0.45"
              strokeWidth="1"
              strokeDasharray="2.2 2"
              strokeLinecap="round"
            />
            {/* Wallet magnetic clasp */}
            <rect
              x="21.5"
              y="18.2"
              width="10"
              height="7.2"
              rx="3.4"
              fill={`url(#${uid}-flap)`}
              stroke={lerpHex('#14532d', '#7f1d1d', paceMix)}
              strokeOpacity="0.4"
              strokeWidth="0.9"
            />
            <circle cx="25.2" cy="21.8" r="1.5" fill={lerpHex('#14532d', '#7f1d1d', paceMix)} />
          </>
        )}

        {variant === 'rev' && (
          <>
            <defs>
              <linearGradient id={`${uid}-b1`} x1="8" y1="20" x2="8" y2="31" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#34d399', '#f87171', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#047857', '#991b1b', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-b2`} x1="16.5" y1="15" x2="16.5" y2="31" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#a3e635', '#fb923c', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#16a34a', '#dc2626', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-b3`} x1="25" y1="10" x2="25" y2="31" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#ecfccb', '#fef08a', paceMix)} />
                <stop offset="45%" stopColor={lerpHex('#bef264', '#facc15', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#65a30d', '#ea580c', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-arrow`} x1="6" y1="18" x2="30" y2="5" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#34d399', '#f87171', paceMix)} />
                <stop offset="50%" stopColor="#fde047" />
                <stop offset="100%" stopColor="#facc15" />
              </linearGradient>
            </defs>
            {/* Base horizon rail */}
            <path
              d="M4.5 31h27"
              stroke={lerpHex('#34d399', '#f87171', paceMix)}
              strokeOpacity="0.45"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            {/* Ascending revenue columns */}
            <rect x="6" y="20" width="5.5" height="10.5" rx="2" fill={`url(#${uid}-b1)`} />
            <rect x="14.2" y="15" width="5.5" height="15.5" rx="2" fill={`url(#${uid}-b2)`} />
            <rect x="22.4" y="10.5" width="5.5" height="20" rx="2" fill={`url(#${uid}-b3)`} />
            {/* Sweeping growth trajectory */}
            <path
              d="M6.5 16.5C12.5 15.5 18 11.5 28.5 5.8"
              stroke={`url(#${uid}-arrow)`}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <path
              d="M23.8 5.2l5.2.3-.9 5.1"
              stroke="#fde047"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Glowing peak pulse */}
            <circle cx="29" cy="5.6" r="2.2" fill="#fef08a" />
          </>
        )}

        {variant === 'mt' && (
          <>
            <defs>
              <linearGradient id={`${uid}-gear`} x1="12" y1="12" x2="31" y2="31" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="55%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#b45309" />
              </linearGradient>
              <linearGradient id={`${uid}-wrench`} x1="5" y1="7" x2="25" y2="29" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#f8fafc" />
                <stop offset="65%" stopColor="#cbd5e1" />
                <stop offset="100%" stopColor="#94a3b8" />
              </linearGradient>
              <linearGradient id={`${uid}-oil`} x1="25" y1="4" x2="32" y2="14" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="100%" stopColor="#ea580c" />
              </linearGradient>
            </defs>
            {/* Mechanical cog */}
            <path
              d="M22.2 12.2l1.2 1.8a6.2 6.2 0 0 1 1.8.8l2-.6 1.4 2.4-1.4 1.5c.2.6.3 1.2.3 1.9s-.1 1.3-.3 1.9l1.4 1.5-1.4 2.4-2-.6a6.2 6.2 0 0 1-1.8.8l-1.2 1.8h-2.8l-1.2-1.8a6.2 6.2 0 0 1-1.8-.8l-2 .6-1.4-2.4 1.4-1.5a6.4 6.4 0 0 1 0-3.8l-1.4-1.5 1.4-2.4 2 .6c.6-.4 1.2-.6 1.8-.8l1.2-1.8h2.8z"
              fill={`url(#${uid}-gear)`}
              stroke="#fef3c7"
              strokeOpacity="0.6"
              strokeWidth="0.8"
            />
            <circle cx="20.8" cy="20" r="3.1" fill="#1c1917" stroke="#fde68a" strokeWidth="1" />
            {/* Precision spanner wrench */}
            <path
              d="M11.6 6.2a4.6 4.6 0 0 0-5.4 5.9l2.6-1.6 2 1.3v2.3l-2.6 1.6a4.6 4.6 0 0 0 5.9-3.7l8.2 9.4a2.3 2.3 0 0 0 3.3-3.2L16.3 9.7a4.6 4.6 0 0 0-4.7-3.5z"
              fill={`url(#${uid}-wrench)`}
              stroke="#1e293b"
              strokeOpacity="0.35"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            <circle cx="23.3" cy="20.2" r="0.95" fill="#84cc16" />
            {/* Engine oil droplet */}
            <path
              d="M28.2 4.3c0 0 3.7 4.2 3.7 6.6a3.7 3.7 0 0 1-7.4 0c0-2.4 3.7-6.6 3.7-6.6z"
              fill={`url(#${uid}-oil)`}
              stroke="#fef9c3"
              strokeWidth="0.9"
            />
            <circle cx="27" cy="10.4" r="0.8" fill="#ffffff" fillOpacity="0.8" />
          </>
        )}

        {variant === 'due' && (
          <>
            <defs>
              <linearGradient id={`${uid}-sheet`} x1="6" y1="4" x2="25" y2="31" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fff1f2" />
                <stop offset="100%" stopColor="#ffe4e6" />
              </linearGradient>
              <linearGradient id={`${uid}-badge`} x1="18" y1="18" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fb7185" />
                <stop offset="100%" stopColor="#e11d48" />
              </linearGradient>
            </defs>
            {/* Khata / Ledger slip with serrated bottom */}
            <path
              d="M7 5.5A2.5 2.5 0 0 1 9.5 3h13A2.5 2.5 0 0 1 25 5.5V29l-2.3-1.6L20.4 29l-2.3-1.6L15.8 29l-2.3-1.6L11.2 29 9 27.4 7 29V5.5z"
              fill={`url(#${uid}-sheet)`}
              stroke="#fda4af"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            {/* Header highlight bar */}
            <rect x="10" y="7.2" width="12" height="2.8" rx="1.4" fill="#fb7185" />
            {/* Ledger entry lines */}
            <circle cx="11.1" cy="13.8" r="1.2" fill="#f59e0b" />
            <path d="M13.8 13.8h7.5" stroke="#475569" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="11.1" cy="18.3" r="1.2" fill="#10b981" />
            <path d="M13.8 18.3h5.6" stroke="#475569" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M10.2 22.8h6.2" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" />
            {/* Overlapping Rupee Due/Recovery Seal */}
            <circle cx="25.2" cy="24.8" r="7.2" fill={`url(#${uid}-badge)`} stroke="#fff1f2" strokeWidth="1.2" />
            <path
              d="M22.7 21.8h4.8M22.7 23.9h4.8M23.7 21.8c1.4 0 2.3.7 2.3 1.9 0 1.3-.9 2-2.4 2h-.6l2.8 2.6"
              stroke="#ffffff"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {variant === 'docs' && (
          <>
            <defs>
              <linearGradient id={`${uid}-canopy`} x1="5" y1="6" x2="24" y2="17" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="100%" stopColor="#eab308" />
              </linearGradient>
              <linearGradient id={`${uid}-body`} x1="5" y1="17" x2="23" y2="28" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#2dd4bf" />
                <stop offset="100%" stopColor="#0f766e" />
              </linearGradient>
              <linearGradient id={`${uid}-shield`} x1="20" y1="14" x2="32" y2="31" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#a3e635" />
                <stop offset="55%" stopColor="#14b8a6" />
                <stop offset="100%" stopColor="#0f766e" />
              </linearGradient>
            </defs>
            {/* Three-Wheeler Auto-Rickshaw (3WT) */}
            <path
              d="M7 16.5l1.6-6.8C9.2 7.5 11.1 6 13.4 6h7.2c2.2 0 4 1.5 4.4 3.7l.7 4.2-18.7 2.6z"
              fill={`url(#${uid}-canopy)`}
              stroke="#fef08a"
              strokeOpacity="0.65"
              strokeWidth="0.9"
            />
            {/* Windshield */}
            <path
              d="M9.6 15.2l1.1-4.8c.3-1.2 1.4-2 2.6-2h5.2c1.2 0 2.2.8 2.5 2l.7 3.8-12.1 1z"
              fill="#0f172a"
              fillOpacity="0.82"
              stroke="#99f6e4"
              strokeOpacity="0.5"
              strokeWidth="0.8"
            />
            {/* Auto lower body cowl */}
            <path
              d="M5.5 17c0-1.1.9-2 2-2h14.8l1.2 9.5H6.5c-.6 0-1-.4-1-1V17z"
              fill={`url(#${uid}-body)`}
              stroke="#99f6e4"
              strokeOpacity="0.5"
              strokeWidth="0.9"
            />
            {/* Front nose + round headlamp */}
            <rect x="11.2" y="16.5" width="3.8" height="6.2" rx="1.6" fill="#0f172a" fillOpacity="0.7" />
            <circle cx="9.2" cy="19.6" r="1.7" fill="#fef08a" />
            {/* Front & rear wheels */}
            <circle cx="10.2" cy="26.5" r="3" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.2" />
            <circle cx="10.2" cy="26.5" r="1" fill="#94a3b8" />
            {/* Verified Virtual RC Shield */}
            <path
              d="M26 14.2l5.8 2.2v4.6c0 4.2-2.5 7.7-5.8 9.2-3.3-1.5-5.8-5-5.8-9.2v-4.6l5.8-2.2z"
              fill={`url(#${uid}-shield)`}
              stroke="#ecfccb"
              strokeWidth="1.15"
              strokeLinejoin="round"
            />
            <path
              d="M23.5 21.8l1.8 1.9 3.6-3.8"
              stroke="#0c1206"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {variant === 'tracking' && (
          <>
            <defs>
              <linearGradient id={`${uid}-radar`} x1="6" y1="22" x2="30" y2="33" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#2dd4bf" />
              </linearGradient>
              <linearGradient id={`${uid}-pin`} x1="11" y1="4" x2="25" y2="25" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#bef264" />
                <stop offset="45%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#0284c7" />
              </linearGradient>
            </defs>
            {/* Radar ground rings */}
            <ellipse
              cx="18"
              cy="27.2"
              rx="12.5"
              ry="4.2"
              stroke={`url(#${uid}-radar)`}
              strokeOpacity="0.45"
              strokeWidth="1.25"
              strokeDasharray="2.5 2"
            />
            <ellipse
              cx="18"
              cy="27.2"
              rx="7.2"
              ry="2.4"
              stroke="#38bdf8"
              strokeOpacity="0.7"
              strokeWidth="1.2"
            />
            {/* GPS signal arcs */}
            <path
              d="M8.5 8.5a11.5 11.5 0 0 1 19 0"
              stroke="#7dd3fc"
              strokeOpacity="0.65"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
            {/* Precision map pin */}
            <path
              d="M18 5.2c-4.7 0-8.4 3.6-8.4 8.1 0 5.6 6.6 12.2 7.8 13.3a.9.9 0 0 0 1.2 0c1.2-1.1 7.8-7.7 7.8-13.3 0-4.5-3.7-8.1-8.4-8.1z"
              fill={`url(#${uid}-pin)`}
              stroke="#e0f2fe"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <circle cx="18" cy="13.2" r="3.1" fill="#0f172a" stroke="#bef264" strokeWidth="1.2" />
            <circle cx="18" cy="13.2" r="1.15" fill="#bef264" />
          </>
        )}

        {variant === 'admin' && (
          <>
            <defs>
              <linearGradient id={`${uid}-adm-shield`} x1="6" y1="4" x2="30" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#34d399" />
                <stop offset="48%" stopColor="#16a34a" />
                <stop offset="100%" stopColor="#064e3b" />
              </linearGradient>
              <linearGradient id={`${uid}-adm-rim`} x1="7" y1="4" x2="29" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="50%" stopColor="#a3e635" />
                <stop offset="100%" stopColor="#facc15" />
              </linearGradient>
              <linearGradient id={`${uid}-adm-crown`} x1="11" y1="11" x2="25" y2="23" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef9c3" />
                <stop offset="55%" stopColor="#facc15" />
                <stop offset="100%" stopColor="#ca8a04" />
              </linearGradient>
            </defs>
            {/* Outer Admin Sovereign Shield */}
            <path
              d="M18 4.2L29.6 8.5v8.2c0 6.9-4.9 12.6-11.6 14.9C11.3 29.3 6.4 23.6 6.4 16.7V8.5L18 4.2z"
              fill={`url(#${uid}-adm-shield)`}
              stroke={`url(#${uid}-adm-rim)`}
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            {/* Faceted Dark Inner Core */}
            <path
              d="M18 7.6L26.5 10.8v5.8c0 5-3.4 9.3-8.5 11.2-5.1-1.9-8.5-6.2-8.5-11.2v-5.8L18 7.6z"
              fill="#07160d"
              fillOpacity="0.68"
              stroke="#bef264"
              strokeOpacity="0.32"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            {/* Golden Sovereign Crown Crest */}
            <path
              d="M11.8 20.6l-1.1-6.2 3.8 2.6L18 12.2l3.5 4.8 3.8-2.6-1.1 6.2H11.8z"
              fill={`url(#${uid}-adm-crown)`}
              stroke="#fef9c3"
              strokeOpacity="0.7"
              strokeWidth="0.85"
              strokeLinejoin="round"
            />
            {/* Crown Base & Sparkle Star */}
            <rect x="11.6" y="21.6" width="12.8" height="2.2" rx="1.1" fill="#fde047" />
            <circle cx="18" cy="11.6" r="1.15" fill="#fef08a" />
            <circle cx="10.4" cy="13.6" r="0.9" fill="#bef264" />
            <circle cx="25.6" cy="13.6" r="0.9" fill="#bef264" />
          </>
        )}
      </svg>
    </div>
  );
}
