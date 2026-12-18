import { useId } from 'react';
import { lerpHex } from '../utils/targetPaceColor';

export type ApnaAutoLogoSize = 'sm' | 'md' | 'hero' | 'xl';

interface ApnaAutoLogoProps {
  size?: ApnaAutoLogoSize;
  paceMix?: number;
  className?: string;
}

const LOGO_CONTAINER_SIZE: Record<ApnaAutoLogoSize, string> = {
  sm: 'h-8 w-8 rounded-lg',
  md: 'h-10 w-10 rounded-xl',
  hero: 'h-12 w-12 rounded-xl',
  xl: 'h-20 w-20 rounded-2xl',
};

/**
 * Glass-textured intertwined "AA" ribbon monogram matching the APNA AUTO theme
 * (smoothly graded between Olive/Lime/Yellow/Black and Crimson/Yellow/Black).
 */
export function ApnaAutoLogo({
  size = 'hero',
  paceMix = 0,
  className = '',
}: ApnaAutoLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const borderLeft = lerpHex('#84cc16', '#f59e0b', paceMix);
  const borderMid = lerpHex('#fde047', '#fde047', paceMix);
  const borderRight = lerpHex('#ef4444', '#dc2626', paceMix);

  const glassTop = lerpHex('#1e2910', '#381014', paceMix);
  const glassBot = lerpHex('#0c1107', '#110608', paceMix);

  const leftStart = lerpHex('#bef264', '#fcd34d', paceMix * 0.35);
  const leftMid = lerpHex('#22c55e', '#4ade80', paceMix * 0.2);
  const leftEnd = lerpHex('#15803d', '#166534', paceMix * 0.25);

  const bridgeStart = lerpHex('#4ade80', '#84cc16', paceMix * 0.4);
  const bridgeMid = lerpHex('#fde047', '#f59e0b', paceMix * 0.5);
  const bridgeEnd = lerpHex('#ef4444', '#dc2626', paceMix * 0.6);

  const rightStart = lerpHex('#fb7185', '#f87171', paceMix);
  const rightMid = lerpHex('#ef4444', '#dc2626', paceMix);
  const rightEnd = lerpHex('#991b1b', '#7f1d1d', paceMix);

  return (
    <div
      className={`relative shrink-0 overflow-hidden select-none shadow-[0_10px_24px_-8px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.28)] ${LOGO_CONTAINER_SIZE[size]} ${className}`}
    >
      <svg
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full block"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${uid}-bg`} x1="10" y1="6" x2="90" y2="94" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={glassTop} />
            <stop offset="100%" stopColor={glassBot} />
          </linearGradient>

          <linearGradient id={`${uid}-rim`} x1="4" y1="12" x2="96" y2="88" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={borderLeft} />
            <stop offset="50%" stopColor={borderMid} />
            <stop offset="100%" stopColor={borderRight} />
          </linearGradient>

          <radialGradient id={`${uid}-glowL`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(22 24) scale(52)">
            <stop offset="0%" stopColor="#a3e635" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#a3e635" stopOpacity="0" />
          </radialGradient>

          <radialGradient id={`${uid}-glowR`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(80 78) scale(52)">
            <stop offset="0%" stopColor="#ef4444" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`${uid}-sheen`} x1="8" y1="4" x2="64" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.24" />
            <stop offset="48%" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          <linearGradient id={`${uid}-leftLeg`} x1="14" y1="76" x2="36" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={leftEnd} />
            <stop offset="50%" stopColor={leftMid} />
            <stop offset="100%" stopColor={leftStart} />
          </linearGradient>

          <linearGradient id={`${uid}-leftInner`} x1="33" y1="22" x2="54" y2="78" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={leftMid} />
            <stop offset="100%" stopColor={leftEnd} />
          </linearGradient>

          <linearGradient id={`${uid}-rightOuter`} x1="65" y1="22" x2="88" y2="78" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={rightStart} />
            <stop offset="55%" stopColor={rightMid} />
            <stop offset="100%" stopColor={rightEnd} />
          </linearGradient>

          <linearGradient id={`${uid}-bridge`} x1="14" y1="74" x2="72" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={leftStart} />
            <stop offset="32%" stopColor={bridgeStart} />
            <stop offset="60%" stopColor={bridgeMid} />
            <stop offset="100%" stopColor={bridgeEnd} />
          </linearGradient>

          <linearGradient id={`${uid}-arch`} x1="48" y1="76" x2="82" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={leftMid} />
            <stop offset="42%" stopColor={bridgeMid} />
            <stop offset="100%" stopColor={rightMid} />
          </linearGradient>
        </defs>

        {/* Glass Plate Base + Ambient Theme Tints */}
        <rect x="2" y="2" width="96" height="96" rx="22" fill={`url(#${uid}-bg)`} />
        <rect x="2" y="2" width="96" height="96" rx="22" fill={`url(#${uid}-glowL)`} />
        <rect x="2" y="2" width="96" height="96" rx="22" fill={`url(#${uid}-glowR)`} />

        {/* Dual-Tone Perimeter Glass Border */}
        <rect
          x="2.5"
          y="2.5"
          width="95"
          height="95"
          rx="21.5"
          stroke={`url(#${uid}-rim)`}
          strokeOpacity="0.65"
          strokeWidth="2.2"
        />

        {/* Intertwined AA 3D Glass Ribbons */}
        {/* Back layer: Left-A inner leg + Right-A outer leg */}
        <path
          d="M32.5 24.5 L51 74.5"
          stroke="#050803"
          strokeOpacity="0.48"
          strokeWidth="12.5"
          strokeLinecap="round"
        />
        <path
          d="M32.5 24.5 L51 74.5"
          stroke={`url(#${uid}-leftInner)`}
          strokeWidth="9.5"
          strokeLinecap="round"
        />

        <path
          d="M67.5 24.5 L85.5 76"
          stroke="#050803"
          strokeOpacity="0.48"
          strokeWidth="12.5"
          strokeLinecap="round"
        />
        <path
          d="M67.5 24.5 L85.5 76"
          stroke={`url(#${uid}-rightOuter)`}
          strokeWidth="9.5"
          strokeLinecap="round"
        />

        {/* Mid layer: Right-A lower crossbar arch weaving from valley into right leg */}
        <path
          d="M51 74.5 C56.5 60 66.5 52.5 78.5 56"
          stroke="#050803"
          strokeOpacity="0.45"
          strokeWidth="11.5"
          strokeLinecap="round"
        />
        <path
          d="M51 74.5 C56.5 60 66.5 52.5 78.5 56"
          stroke={`url(#${uid}-arch)`}
          strokeWidth="8.6"
          strokeLinecap="round"
        />

        {/* Front layer 1: Left-A outer rising leg */}
        <path
          d="M14.5 76 L32.5 24.5"
          stroke="#050803"
          strokeOpacity="0.42"
          strokeWidth="12.2"
          strokeLinecap="round"
        />
        <path
          d="M14.5 76 L32.5 24.5"
          stroke={`url(#${uid}-leftLeg)`}
          strokeWidth="9.5"
          strokeLinecap="round"
        />

        {/* Front layer 2: Flowing S-ribbon crossing from left foot up into Right-A crest */}
        <path
          d="M14.5 76 C24.5 55.5 39 58 49.5 49.5 C59 41.8 62.5 31 67.5 24.5"
          stroke="#050803"
          strokeOpacity="0.52"
          strokeWidth="12.2"
          strokeLinecap="round"
        />
        <path
          d="M14.5 76 C24.5 55.5 39 58 49.5 49.5 C59 41.8 62.5 31 67.5 24.5"
          stroke={`url(#${uid}-bridge)`}
          strokeWidth="9.4"
          strokeLinecap="round"
        />

        {/* Specular Glass Highlight along upper ribbon bevels */}
        <path
          d="M16.5 72.5 C26 54.5 39.5 56.5 49.5 48.5 C58 41.5 62 31.5 66.5 26"
          stroke="#ffffff"
          strokeOpacity="0.34"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M16 71.5 L31.8 26.5"
          stroke="#ffffff"
          strokeOpacity="0.3"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Frosted Diagonal Glass Glare Overlay matching app glass texture */}
        <path
          d="M22 3 H78 C88.5 3 97 11.5 97 22 V36 C72 47 34 55 3 48 V22 C3 11.5 11.5 3 22 3 Z"
          fill={`url(#${uid}-sheen)`}
        />
        <rect
          x="3.8"
          y="3.8"
          width="92.4"
          height="92.4"
          rx="20.2"
          stroke="#ffffff"
          strokeOpacity="0.14"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}

interface ApnaAutoWordmarkProps {
  /** Force crisp white "APNA" for dark hero surfaces; otherwise adapts to light/dark canvas */
  onDark?: boolean;
  className?: string;
}

/**
 * Custom futuristic geometric stencil "APNA AUTO" wordmark matching the uploaded brand banner.
 * Only used for the brand title so global interface typography stays untouched.
 */
export function ApnaAutoWordmark({
  onDark = false,
  className = 'h-5 w-auto',
}: ApnaAutoWordmarkProps) {
  const apnaCls = onDark ? 'text-white' : 'text-slate-950 dark:text-white';
  const autoCls = onDark
    ? 'text-[var(--pace-pct-text)]'
    : 'text-lime-600 dark:text-[var(--pace-pct-text)]';

  return (
    <svg
      viewBox="0 0 338 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`block shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* APNA (Primary crisp stencil geometric word) */}
      <g className={apnaCls} fill="currentColor">
        {/* A */}
        <path d="M15.8 4H21.4L34.4 36H27.4L24.4 28.4H14.5L17.1 22.4H22.1L18.6 12.8L9.6 36H2.6L15.8 4Z" />
        {/* P */}
        <path d="M40.5 4H46.8V36H40.5V4ZM49.6 4H59.5C66.6 4 71.2 8.2 71.2 14.5C71.2 20.9 66.6 25.1 59.5 25.1H49.6V19.4H58.8C62.5 19.4 64.7 17.5 64.7 14.5C64.7 11.5 62.5 9.7 58.8 9.7H49.6V4Z" />
        {/* N */}
        <path d="M77.5 4H83.8V36H77.5V4ZM86.6 7.8L102.2 31.8V4H108.5V36H101.8L86.6 13.4V7.8Z" />
        {/* A */}
        <path d="M126.8 4H132.4L145.4 36H138.4L135.4 28.4H125.5L128.1 22.4H133.1L129.6 12.8L120.6 36H113.6L126.8 4Z" />
      </g>

      {/* AUTO (Theme-graded stencil geometric word) */}
      <g className={autoCls} fill="currentColor">
        {/* A */}
        <path d="M178.8 4H184.4L197.4 36H190.4L187.4 28.4H177.5L180.1 22.4H185.1L181.6 12.8L172.6 36H165.6L178.8 4Z" />
        {/* U */}
        <path d="M203.2 4H209.6V23.4C209.6 27.9 212.3 30.6 216.9 30.6C217.9 30.6 218.8 30.5 219.6 30.2V36.1C218.5 36.4 217.3 36.5 216.1 36.5C208.1 36.5 203.2 31.7 203.2 23.4V4ZM224.2 4H230.6V23.4C230.6 28.9 228.1 33.1 223.4 35.1V28.7C224 27.3 224.2 25.5 224.2 23.4V4Z" />
        {/* T */}
        <path d="M236.8 4H267.4V9.9H236.8V4ZM248.9 13.2H255.3V36H248.9V13.2Z" />
        {/* O (Diagonal opposing stencil arcs) */}
        <path d="M291.2 3.6C296.4 3.6 301.1 5.6 304.4 9.1L299.9 13.6C297.7 11.2 294.7 9.8 291.2 9.8C284.4 9.8 279.6 14.3 279.6 20C279.6 21.8 280.1 23.5 280.9 24.9L276.2 29.6C274.2 26.8 273.1 23.5 273.1 20C273.1 10.6 280.7 3.6 291.2 3.6ZM306.2 11.2C308.1 13.8 309.2 16.8 309.2 20C309.2 29.4 301.6 36.4 291.2 36.4C286.1 36.4 281.6 34.5 278.3 31.3L282.8 26.8C284.9 28.9 287.8 30.2 291.2 30.2C298 30.2 302.7 25.7 302.7 20C302.7 18.3 302.3 16.7 301.5 15.4L306.2 11.2Z" />
      </g>
    </svg>
  );
}
