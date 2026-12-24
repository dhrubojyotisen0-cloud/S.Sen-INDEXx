import { useId } from 'react';

export type ApnaAutoLogoSize = 'sm' | 'md' | 'hero' | 'xl';

interface ApnaAutoLogoProps {
  size?: ApnaAutoLogoSize;
  /** Kept optional for caller compatibility; logo colors stay fixed everywhere */
  paceMix?: number;
  className?: string;
}

const LOGO_CONTAINER_SIZE: Record<ApnaAutoLogoSize, string> = {
  sm: 'h-8 w-8 rounded-[9px]',
  md: 'h-10 w-10 rounded-[11px]',
  hero: 'h-12 w-12 rounded-[13px]',
  xl: 'h-20 w-20 rounded-[20px]',
};

/**
 * Single official APNA AUTO emblem used identically everywhere (inside app,
 * favicon, Android/iOS Home Screen, notifications, login, and dashboard).
 * Never mutates color with monthly revenue pace.
 */
export function ApnaAutoLogo({
  size = 'hero',
  className = '',
}: ApnaAutoLogoProps) {
  return (
    <div
      className={`relative shrink-0 overflow-hidden select-none bg-[#171c10] shadow-[0_8px_22px_-8px_rgba(0,0,0,0.65)] ${LOGO_CONTAINER_SIZE[size]} ${className}`}
    >
      <img
        src="/logo.png"
        alt="APNA AUTO"
        draggable={false}
        decoding="async"
        className="h-full w-full block object-cover select-none"
      />
    </div>
  );
}

interface ApnaAutoWordmarkProps {
  /** Force crisp white "APNA" for dark hero surfaces; otherwise adapts to light/dark canvas */
  onDark?: boolean;
  className?: string;
}

/**
 * Single consistent geometric "APNA AUTO" wordmark with fixed brand color grading
 * (matching the official green/lime brand identity across every screen and state).
 */
export function ApnaAutoWordmark({
  onDark = false,
  className = 'h-5 w-auto',
}: ApnaAutoWordmarkProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const apnaColor = onDark ? '#ffffff' : undefined;
  const apnaCls = onDark ? '' : 'text-slate-950 dark:text-white';

  return (
    <svg
      viewBox="0 0 318 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`block shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={`${uid}-auto-grad`}
          x1="165"
          y1="4"
          x2="310"
          y2="36"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={onDark ? '#bef264' : '#84cc16'} />
          <stop offset="52%" stopColor={onDark ? '#a3e635' : '#65a30d'} />
          <stop offset="100%" stopColor={onDark ? '#4ade80' : '#16a34a'} />
        </linearGradient>
        <linearGradient
          id={`${uid}-o-green`}
          x1="273"
          y1="4"
          x2="305"
          y2="30"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={onDark ? '#86efac' : '#22c55e'} />
          <stop offset="100%" stopColor={onDark ? '#22c55e' : '#15803d'} />
        </linearGradient>
        <linearGradient
          id={`${uid}-o-red`}
          x1="278"
          y1="36"
          x2="309"
          y2="11"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={onDark ? '#fb7185' : '#ef4444'} />
          <stop offset="55%" stopColor={onDark ? '#ef4444' : '#dc2626'} />
          <stop offset="100%" stopColor={onDark ? '#dc2626' : '#b91c1c'} />
        </linearGradient>
      </defs>

      {/* APNA */}
      <g className={apnaCls} fill={apnaColor ?? 'currentColor'}>
        {/* A */}
        <path d="M15.8 4H21.4L34.4 36H27.4L24.4 28.4H14.5L17.1 22.4H22.1L18.6 12.8L9.6 36H2.6L15.8 4Z" />
        {/* P */}
        <path d="M40.5 4H46.8V36H40.5V4ZM49.6 4H59.5C66.6 4 71.2 8.2 71.2 14.5C71.2 20.9 66.6 25.1 59.5 25.1H49.6V19.4H58.8C62.5 19.4 64.7 17.5 64.7 14.5C64.7 11.5 62.5 9.7 58.8 9.7H49.6V4Z" />
        {/* N */}
        <path d="M77.5 4H83.8V36H77.5V4ZM86.6 7.8L102.2 31.8V4H108.5V36H101.8L86.6 13.4V7.8Z" />
        {/* A */}
        <path d="M126.8 4H132.4L145.4 36H138.4L135.4 28.4H125.5L128.1 22.4H133.1L129.6 12.8L120.6 36H113.6L126.8 4Z" />
      </g>

      {/* AUTO (Fixed brand gradient with half-green, half-red O) */}
      <g fill={`url(#${uid}-auto-grad)`}>
        {/* A */}
        <path d="M178.8 4H184.4L197.4 36H190.4L187.4 28.4H177.5L180.1 22.4H185.1L181.6 12.8L172.6 36H165.6L178.8 4Z" />
        {/* U */}
        <path d="M203.2 4H209.6V23.4C209.6 27.9 212.3 30.6 216.9 30.6C217.9 30.6 218.8 30.5 219.6 30.2V36.1C218.5 36.4 217.3 36.5 216.1 36.5C208.1 36.5 203.2 31.7 203.2 23.4V4ZM224.2 4H230.6V23.4C230.6 28.9 228.1 33.1 223.4 35.1V28.7C224 27.3 224.2 25.5 224.2 23.4V4Z" />
        {/* T */}
        <path d="M236.8 4H267.4V9.9H236.8V4ZM248.9 13.2H255.3V36H248.9V13.2Z" />
      </g>
      {/* O - half green (top-left), half red (bottom-right) */}
      <path
        fill={`url(#${uid}-o-green)`}
        d="M291.2 3.6C296.4 3.6 301.1 5.6 304.4 9.1L299.9 13.6C297.7 11.2 294.7 9.8 291.2 9.8C284.4 9.8 279.6 14.3 279.6 20C279.6 21.8 280.1 23.5 280.9 24.9L276.2 29.6C274.2 26.8 273.1 23.5 273.1 20C273.1 10.6 280.7 3.6 291.2 3.6Z"
      />
      <path
        fill={`url(#${uid}-o-red)`}
        d="M306.2 11.2C308.1 13.8 309.2 16.8 309.2 20C309.2 29.4 301.6 36.4 291.2 36.4C286.1 36.4 281.6 34.5 278.3 31.3L282.8 26.8C284.9 28.9 287.8 30.2 291.2 30.2C298 30.2 302.7 25.7 302.7 20C302.7 18.3 302.3 16.7 301.5 15.4L306.2 11.2Z"
      />
    </svg>
  );
}
