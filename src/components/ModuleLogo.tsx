import { useId } from 'react';
import { lerpHex } from '../utils/targetPaceColor';

export type ModuleLogoVariant =
  | 'home'
  | 'inc'
  | 'rev'
  | 'mt'
  | 'due'
  | 'docs'
  | 'tracking'
  | 'quick'
  | 'backup'
  | 'users'
  | 'vehicle'
  | 'admin';
export type ModuleLogoSize = 'xs' | 'md' | 'lg';

interface ModuleLogoProps {
  variant: ModuleLogoVariant;
  size?: ModuleLogoSize;
  active?: boolean;
  paceMix?: number;
  className?: string;
}

const ACTIVE_MINI_CLASS = 'bg-[#0b0e08]/88 border border-[#0b0e08]/25 shadow-xs';

export function ModuleLogo({
  variant,
  size = 'lg',
  active = false,
  paceMix = 0,
  className = '',
}: ModuleLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const containerCls =
    size === 'xs'
      ? `flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
          active
            ? ACTIVE_MINI_CLASS
            : 'pace-tile-mini shadow-[0_3px_10px_-3px_var(--pace-tile-shadow),inset_0_1px_0_rgba(255,255,255,0.28)]'
        }`
      : size === 'md'
      ? 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl pace-tile-surface'
      : 'flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl pace-tile-surface';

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
        {variant === 'home' && (
          <>
            <defs>
              <linearGradient id={`${uid}-hg1`} x1="4" y1="4" x2="17" y2="17" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="55%" stopColor={lerpHex('#a3e635', '#f87171', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#16a34a', '#dc2626', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-hg2`} x1="19" y1="4" x2="32" y2="17" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#34d399', '#fb7185', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#047857', '#991b1b', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-hg3`} x1="4" y1="19" x2="17" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#6ee7b7', '#fca5a5', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#059669', '#b91c1c', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-hg4`} x1="19" y1="19" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#bef264', '#ef4444', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#65a30d', '#991b1b', paceMix)} />
              </linearGradient>
            </defs>
            <rect x="4.5" y="4.5" width="12" height="14" rx="3.4" fill={`url(#${uid}-hg1)`} stroke="#fef9c3" strokeOpacity="0.6" strokeWidth="1" />
            <rect x="19.5" y="4.5" width="12" height="10" rx="3.4" fill={`url(#${uid}-hg2)`} stroke={lerpHex('#a7f3d0', '#fecdd3', paceMix)} strokeOpacity="0.55" strokeWidth="1" />
            <rect x="4.5" y="21.5" width="12" height="10" rx="3.4" fill={`url(#${uid}-hg3)`} stroke={lerpHex('#a7f3d0', '#fecdd3', paceMix)} strokeOpacity="0.55" strokeWidth="1" />
            <rect x="19.5" y="17.5" width="12" height="14" rx="3.4" fill={`url(#${uid}-hg4)`} stroke={lerpHex('#ecfccb', '#fecaca', paceMix)} strokeOpacity="0.6" strokeWidth="1" />
          </>
        )}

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
            <circle cx="22" cy="11" r="7.2" fill={`url(#${uid}-coin)`} stroke="#fef9c3" strokeWidth="1" />
            <path
              d="M19.3 8.2h5.2M19.3 10.4h5.2M20.4 8.2c1.6 0 2.5.8 2.5 2.1 0 1.4-1 2.2-2.7 2.2h-.6l3 2.8"
              stroke="#713f12"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M9 7.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"
              fill={lerpHex('#bef264', '#fde047', paceMix)}
            />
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
            <path
              d="M8.5 15.8h15"
              stroke="#fef9c3"
              strokeOpacity="0.45"
              strokeWidth="1"
              strokeDasharray="2.2 2"
              strokeLinecap="round"
            />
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
            <path
              d="M4.5 31h27"
              stroke={lerpHex('#34d399', '#f87171', paceMix)}
              strokeOpacity="0.45"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <rect x="6" y="20" width="5.5" height="10.5" rx="2" fill={`url(#${uid}-b1)`} />
            <rect x="14.2" y="15" width="5.5" height="15.5" rx="2" fill={`url(#${uid}-b2)`} />
            <rect x="22.4" y="10.5" width="5.5" height="20" rx="2" fill={`url(#${uid}-b3)`} />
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
            <circle cx="29" cy="5.6" r="2.2" fill="#fef08a" />
          </>
        )}

        {variant === 'mt' && (
          <>
            <defs>
              <linearGradient id={`${uid}-gear`} x1="12" y1="12" x2="31" y2="31" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="55%" stopColor={lerpHex('#f59e0b', '#f97316', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#b45309', '#991b1b', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-wrench`} x1="5" y1="7" x2="25" y2="29" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#f8fafc" />
                <stop offset="65%" stopColor="#cbd5e1" />
                <stop offset="100%" stopColor="#94a3b8" />
              </linearGradient>
              <linearGradient id={`${uid}-oil`} x1="25" y1="4" x2="32" y2="14" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="100%" stopColor={lerpHex('#ea580c', '#dc2626', paceMix)} />
              </linearGradient>
            </defs>
            <path
              d="M22.2 12.2l1.2 1.8a6.2 6.2 0 0 1 1.8.8l2-.6 1.4 2.4-1.4 1.5c.2.6.3 1.2.3 1.9s-.1 1.3-.3 1.9l1.4 1.5-1.4 2.4-2-.6a6.2 6.2 0 0 1-1.8.8l-1.2 1.8h-2.8l-1.2-1.8a6.2 6.2 0 0 1-1.8-.8l-2 .6-1.4-2.4 1.4-1.5a6.4 6.4 0 0 1 0-3.8l-1.4-1.5 1.4-2.4 2 .6c.6-.4 1.2-.6 1.8-.8l1.2-1.8h2.8z"
              fill={`url(#${uid}-gear)`}
              stroke="#fef3c7"
              strokeOpacity="0.6"
              strokeWidth="0.8"
            />
            <circle cx="20.8" cy="20" r="3.1" fill={lerpHex('#1c1917', '#1a0709', paceMix)} stroke="#fde68a" strokeWidth="1" />
            <path
              d="M11.6 6.2a4.6 4.6 0 0 0-5.4 5.9l2.6-1.6 2 1.3v2.3l-2.6 1.6a4.6 4.6 0 0 0 5.9-3.7l8.2 9.4a2.3 2.3 0 0 0 3.3-3.2L16.3 9.7a4.6 4.6 0 0 0-4.7-3.5z"
              fill={`url(#${uid}-wrench)`}
              stroke="#1e293b"
              strokeOpacity="0.35"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            <circle cx="23.3" cy="20.2" r="0.95" fill={lerpHex('#84cc16', '#f87171', paceMix)} />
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
            <path
              d="M7 5.5A2.5 2.5 0 0 1 9.5 3h13A2.5 2.5 0 0 1 25 5.5V29l-2.3-1.6L20.4 29l-2.3-1.6L15.8 29l-2.3-1.6L11.2 29 9 27.4 7 29V5.5z"
              fill={`url(#${uid}-sheet)`}
              stroke="#fda4af"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <rect x="10" y="7.2" width="12" height="2.8" rx="1.4" fill="#fb7185" />
            <circle cx="11.1" cy="13.8" r="1.2" fill="#f59e0b" />
            <path d="M13.8 13.8h7.5" stroke="#475569" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="11.1" cy="18.3" r="1.2" fill={lerpHex('#10b981', '#ef4444', paceMix)} />
            <path d="M13.8 18.3h5.6" stroke="#475569" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M10.2 22.8h6.2" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" />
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
                <stop offset="0%" stopColor={lerpHex('#2dd4bf', '#fb7185', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#0f766e', '#9f1239', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-shield`} x1="20" y1="14" x2="32" y2="31" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#a3e635', '#f87171', paceMix)} />
                <stop offset="55%" stopColor={lerpHex('#14b8a6', '#dc2626', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#0f766e', '#991b1b', paceMix)} />
              </linearGradient>
            </defs>
            <path
              d="M7 16.5l1.6-6.8C9.2 7.5 11.1 6 13.4 6h7.2c2.2 0 4 1.5 4.4 3.7l.7 4.2-18.7 2.6z"
              fill={`url(#${uid}-canopy)`}
              stroke="#fef08a"
              strokeOpacity="0.65"
              strokeWidth="0.9"
            />
            <path
              d="M9.6 15.2l1.1-4.8c.3-1.2 1.4-2 2.6-2h5.2c1.2 0 2.2.8 2.5 2l.7 3.8-12.1 1z"
              fill="#0f172a"
              fillOpacity="0.82"
              stroke={lerpHex('#99f6e4', '#fecdd3', paceMix)}
              strokeOpacity="0.5"
              strokeWidth="0.8"
            />
            <path
              d="M5.5 17c0-1.1.9-2 2-2h14.8l1.2 9.5H6.5c-.6 0-1-.4-1-1V17z"
              fill={`url(#${uid}-body)`}
              stroke={lerpHex('#99f6e4', '#fecdd3', paceMix)}
              strokeOpacity="0.5"
              strokeWidth="0.9"
            />
            <rect x="11.2" y="16.5" width="3.8" height="6.2" rx="1.6" fill="#0f172a" fillOpacity="0.7" />
            <circle cx="9.2" cy="19.6" r="1.7" fill="#fef08a" />
            <circle cx="10.2" cy="26.5" r="3" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.2" />
            <circle cx="10.2" cy="26.5" r="1" fill="#94a3b8" />
            <path
              d="M26 14.2l5.8 2.2v4.6c0 4.2-2.5 7.7-5.8 9.2-3.3-1.5-5.8-5-5.8-9.2v-4.6l5.8-2.2z"
              fill={`url(#${uid}-shield)`}
              stroke={lerpHex('#ecfccb', '#fecaca', paceMix)}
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
                <stop offset="0%" stopColor={lerpHex('#a3e635', '#fb7185', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#10b981', '#dc2626', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-pin`} x1="11" y1="4" x2="25" y2="25" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="45%" stopColor={lerpHex('#84cc16', '#f87171', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#047857', '#991b1b', paceMix)} />
              </linearGradient>
            </defs>
            <ellipse
              cx="18"
              cy="27.2"
              rx="12.5"
              ry="4.2"
              stroke={`url(#${uid}-radar)`}
              strokeOpacity="0.5"
              strokeWidth="1.25"
              strokeDasharray="2.5 2"
            />
            <ellipse
              cx="18"
              cy="27.2"
              rx="7.2"
              ry="2.4"
              stroke={lerpHex('#34d399', '#f87171', paceMix)}
              strokeOpacity="0.78"
              strokeWidth="1.2"
            />
            <path
              d="M8.5 8.5a11.5 11.5 0 0 1 19 0"
              stroke="#fde047"
              strokeOpacity="0.72"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
            <path
              d="M18 5.2c-4.7 0-8.4 3.6-8.4 8.1 0 5.6 6.6 12.2 7.8 13.3a.9.9 0 0 0 1.2 0c1.2-1.1 7.8-7.7 7.8-13.3 0-4.5-3.7-8.1-8.4-8.1z"
              fill={`url(#${uid}-pin)`}
              stroke="#fef9c3"
              strokeWidth="1.15"
              strokeLinejoin="round"
            />
            <circle cx="18" cy="13.2" r="3.1" fill={lerpHex('#0b1409', '#1a0709', paceMix)} stroke="#fef08a" strokeWidth="1.2" />
            <circle cx="18" cy="13.2" r="1.2" fill={lerpHex('#bef264', '#fca5a5', paceMix)} />
          </>
        )}

        {variant === 'quick' && (
          <>
            <defs>
              <linearGradient id={`${uid}-qbg`} x1="6" y1="4" x2="30" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#16a34a', '#dc2626', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#052e16', '#450a0a', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-bolt`} x1="12" y1="4" x2="24" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef9c3" />
                <stop offset="48%" stopColor="#fde047" />
                <stop offset="100%" stopColor={lerpHex('#84cc16', '#f87171', paceMix)} />
              </linearGradient>
            </defs>
            <circle cx="18" cy="18" r="13.2" fill={`url(#${uid}-qbg)`} stroke={lerpHex('#bef264', '#fca5a5', paceMix)} strokeOpacity="0.65" strokeWidth="1.2" />
            <path
              d="M20.2 6.8L10.8 19.6h6.4l-1.6 9.6 9.8-13.2h-6.6l1.4-9.2z"
              fill={`url(#${uid}-bolt)`}
              stroke="#fefce8"
              strokeWidth="1"
              strokeLinejoin="round"
            />
            <circle cx="27.2" cy="9.2" r="1.5" fill="#fef08a" />
          </>
        )}

        {variant === 'backup' && (
          <>
            <defs>
              <linearGradient id={`${uid}-vault`} x1="6" y1="6" x2="30" y2="30" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#5eead4', '#fca5a5', paceMix)} />
                <stop offset="52%" stopColor={lerpHex('#14b8a6', '#ef4444', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#0f766e', '#991b1b', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-sync`} x1="12" y1="12" x2="25" y2="28" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef9c3" />
                <stop offset="100%" stopColor={lerpHex('#a3e635', '#fb7185', paceMix)} />
              </linearGradient>
            </defs>
            {/* Layered database / cloud vault */}
            <path
              d="M9.8 24.5h16.6a5.4 5.4 0 0 0 .9-10.7A8.2 8.2 0 0 0 11.4 12a6.4 6.4 0 0 0-1.6 12.5z"
              fill={`url(#${uid}-vault)`}
              stroke={lerpHex('#ccfbf1', '#fecdd3', paceMix)}
              strokeWidth="1.15"
              strokeLinejoin="round"
            />
            {/* Inner subtle database base */}
            <ellipse cx="18" cy="27.8" rx="9.5" ry="2.8" fill={lerpHex('#064e3b', '#7f1d1d', paceMix)} fillOpacity="0.65" stroke={lerpHex('#99f6e4', '#fca5a5', paceMix)} strokeOpacity="0.55" strokeWidth="1" />
            {/* Glowing upward backup arrow */}
            <path
              d="M18 24.6v-9.2M13.8 18.8L18 14.4l4.2 4.4"
              stroke={`url(#${uid}-sync)`}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {variant === 'users' && (
          <>
            <defs>
              <linearGradient id={`${uid}-u1`} x1="8" y1="7" x2="22" y2="30" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#fef08a', '#fde047', paceMix)} />
                <stop offset="55%" stopColor={lerpHex('#a3e635', '#f87171', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#16a34a', '#dc2626', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-u2`} x1="18" y1="10" x2="31" y2="29" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#fde68a', '#fca5a5', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#d97706', '#b91c1c', paceMix)} />
              </linearGradient>
            </defs>
            {/* Secondary member silhouette */}
            <circle cx="24.2" cy="13.2" r="4.1" fill={`url(#${uid}-u2)`} stroke={lerpHex('#fef3c7', '#fecdd3', paceMix)} strokeOpacity="0.7" strokeWidth="0.9" />
            <path
              d="M19 26.8c.4-4 3-6.7 6.3-6.7 3.2 0 5.4 2.4 5.9 6.7H19z"
              fill={`url(#${uid}-u2)`}
              stroke={lerpHex('#fef3c7', '#fecdd3', paceMix)}
              strokeOpacity="0.6"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            {/* Primary owner silhouette */}
            <circle cx="14.2" cy="11.6" r="5" fill={`url(#${uid}-u1)`} stroke="#fef9c3" strokeWidth="1.05" />
            <path
              d="M5.4 28.4c.6-5.2 4.1-8.8 8.8-8.8s8.2 3.6 8.8 8.8H5.4z"
              fill={`url(#${uid}-u1)`}
              stroke={lerpHex('#ecfccb', '#fecdd3', paceMix)}
              strokeWidth="1.05"
              strokeLinejoin="round"
            />
          </>
        )}

        {variant === 'admin' && (
          <>
            <defs>
              <linearGradient id={`${uid}-adm-shield`} x1="6" y1="4" x2="30" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#34d399', '#f87171', paceMix)} />
                <stop offset="48%" stopColor={lerpHex('#16a34a', '#dc2626', paceMix)} />
                <stop offset="100%" stopColor={lerpHex('#064e3b', '#450a0a', paceMix)} />
              </linearGradient>
              <linearGradient id={`${uid}-adm-rim`} x1="7" y1="4" x2="29" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="50%" stopColor={lerpHex('#a3e635', '#fb7185', paceMix)} />
                <stop offset="100%" stopColor="#facc15" />
              </linearGradient>
              <linearGradient id={`${uid}-adm-crown`} x1="11" y1="11" x2="25" y2="23" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef9c3" />
                <stop offset="55%" stopColor="#facc15" />
                <stop offset="100%" stopColor="#ca8a04" />
              </linearGradient>
            </defs>
            <path
              d="M18 4.2L29.6 8.5v8.2c0 6.9-4.9 12.6-11.6 14.9C11.3 29.3 6.4 23.6 6.4 16.7V8.5L18 4.2z"
              fill={`url(#${uid}-adm-shield)`}
              stroke={`url(#${uid}-adm-rim)`}
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              d="M18 7.6L26.5 10.8v5.8c0 5-3.4 9.3-8.5 11.2-5.1-1.9-8.5-6.2-8.5-11.2v-5.8L18 7.6z"
              fill={lerpHex('#07160d', '#1a0709', paceMix)}
              fillOpacity="0.68"
              stroke={lerpHex('#bef264', '#fca5a5', paceMix)}
              strokeOpacity="0.32"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            <path
              d="M11.8 20.6l-1.1-6.2 3.8 2.6L18 12.2l3.5 4.8 3.8-2.6-1.1 6.2H11.8z"
              fill={`url(#${uid}-adm-crown)`}
              stroke="#fef9c3"
              strokeOpacity="0.7"
              strokeWidth="0.85"
              strokeLinejoin="round"
            />
            <rect x="11.6" y="21.6" width="12.8" height="2.2" rx="1.1" fill="#fde047" />
            <circle cx="18" cy="11.6" r="1.15" fill="#fef08a" />
            <circle cx="10.4" cy="13.6" r="0.9" fill={lerpHex('#bef264', '#fca5a5', paceMix)} />
            <circle cx="25.6" cy="13.6" r="0.9" fill={lerpHex('#bef264', '#fca5a5', paceMix)} />
          </>
        )}

        {variant === 'vehicle' && (
          <>
            <defs>
              <linearGradient id={`${uid}-sw-rim`} x1="6" y1="6" x2="30" y2="30" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={lerpHex('#ecfccb', '#fef08a', paceMix * 0.4)} />
                <stop offset="45%" stopColor={lerpHex('#84cc16', '#f59e0b', paceMix * 0.5)} />
                <stop offset="100%" stopColor={lerpHex('#15803d', '#b91c1c', paceMix * 0.5)} />
              </linearGradient>
              <linearGradient id={`${uid}-sw-spoke`} x1="10" y1="13" x2="26" y2="27" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#d9f99d" stopOpacity="0.92" />
                <stop offset="100%" stopColor={lerpHex('#4ade80', '#fbbf24', paceMix * 0.45)} stopOpacity="0.88" />
              </linearGradient>
            </defs>
            {/* Outer 4-wheeler steering wheel rim */}
            <circle
              cx="18"
              cy="18"
              r="11.2"
              fill="none"
              stroke={`url(#${uid}-sw-rim)`}
              strokeWidth="3.8"
            />
            {/* Inner rim bevel highlight */}
            <circle
              cx="18"
              cy="18"
              r="11.2"
              fill="none"
              stroke="#fefce8"
              strokeOpacity="0.32"
              strokeWidth="1"
            />
            {/* Top 12 o'clock centering stripe */}
            <rect x="16.9" y="5.1" width="2.2" height="3.6" rx="1.1" fill="#facc15" />
            {/* 3-spoke sculpted T-arms */}
            <path
              d="M7.6 16.4c3.1-.9 6.6-1.3 10.4-1.3s7.3.4 10.4 1.3l-.6 3.5c-2.8-.6-5.7-.9-8-.4l-.2 9.2h-3.2l-.2-9.2c-2.3-.5-5.2-.2-8 .4l-.6-3.5z"
              fill={`url(#${uid}-sw-spoke)`}
              stroke="#14532d"
              strokeOpacity="0.45"
              strokeWidth="0.7"
              strokeLinejoin="round"
            />
            {/* Center horn boss */}
            <circle
              cx="18"
              cy="18.2"
              r="4.2"
              fill="#0c1206"
              stroke={`url(#${uid}-sw-rim)`}
              strokeWidth="1.5"
            />
            <circle cx="18" cy="18.2" r="1.8" fill={lerpHex('#a3e635', '#f59e0b', paceMix * 0.4)} />
          </>
        )}
      </svg>
    </div>
  );
}
