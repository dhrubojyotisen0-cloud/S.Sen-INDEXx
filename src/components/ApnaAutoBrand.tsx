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
 * Single official Apna360 emblem used identically everywhere (inside dashboard,
 * favicon, Android/iOS Home Screen, notifications, login, and splash).
 * Borderless Dashboard dark black (#0b0e08) with exact Dashboard green & red.
 */
export function ApnaAutoLogo({
  size = 'hero',
  className = '',
}: ApnaAutoLogoProps) {
  return (
    <div
      className={`relative shrink-0 overflow-hidden select-none bg-[#0b0e08] shadow-[0_8px_22px_-8px_rgba(0,0,0,0.75)] ${LOGO_CONTAINER_SIZE[size]} ${className}`}
    >
      <img
        src="/logo.png?v=4"
        alt="Apna360"
        draggable={false}
        decoding="async"
        className="h-full w-full block object-cover select-none"
      />
    </div>
  );
}

interface ApnaAutoWordmarkProps {
  /** Force crisp white "PNA360" for dark hero surfaces; otherwise adapts to light/dark canvas */
  onDark?: boolean;
  className?: string;
}

/**
 * Unified "Apna360" brand lockup:
 * - Prominent borderless dark-black square box holding the official green & red 'A'
 *   emblem directly in place of the first letter 'A' (no duplicate separate left logo)
 * - Clean ~2mm breathing gap before broad, bold solid white "PNA360".
 */
export function ApnaAutoWordmark({
  onDark = false,
  className = 'h-5 w-auto',
}: ApnaAutoWordmarkProps) {
  const fillClass = onDark ? 'text-white' : 'text-slate-950 dark:text-white';

  return (
    <span
      className={`inline-flex items-center gap-[8px] shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      {/* Prominent black square 'A' emblem right before 'P' */}
      <span className="relative h-[168%] aspect-square shrink-0 overflow-hidden rounded-[26%] bg-[#0b0e08] shadow-[0_8px_20px_-8px_rgba(0,0,0,0.85)]">
        <img
          src="/logo.png?v=4"
          alt=""
          draggable={false}
          decoding="async"
          className="h-full w-full block object-cover select-none"
        />
      </span>
      {/* Broad bold solid PNA360 SVG matching exact baseline and cap height */}
      <svg
        viewBox="0 0 218 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`h-[92%] w-auto shrink-0 block ${fillClass}`}
      >
        <g fill="currentColor">
          {/* P */}
          <path d="M2 2H18.8C26.2 2 30.8 6.3 30.8 12.8C30.8 19.3 26.2 23.6 18.8 23.6H9.6V34H2V2ZM9.6 8.2V17.4H17.8C21.3 17.4 23.2 15.6 23.2 12.8C23.2 10 21.3 8.2 17.8 8.2H9.6Z" />
          {/* N */}
          <path d="M36.5 2H44.2L59.4 23.2V2H66.8V34H59.3L43.9 12.6V34H36.5V2Z" />
          {/* A */}
          <path d="M84.6 2H92.8L107.6 34H99.2L96.2 27H81.2L78.2 34H69.8L84.6 2ZM93.6 20.8L88.7 9.4L83.8 20.8H93.6Z" />
          {/* 3 */}
          <path d="M114.2 8.9C115.6 4.4 119.8 1.6 126.4 1.6C134.1 1.6 139.2 5.4 139.2 11.2C139.2 14.8 137.1 17.4 133.5 18.4C137.9 19.4 140.4 22.4 140.4 26.5C140.4 32.1 135 35.4 126.5 35.4C119.6 35.4 114.8 32.4 113.5 27.5L120.7 25.8C121.6 28.1 123.8 29.3 126.7 29.3C130.5 29.3 132.8 27.8 132.8 25.1C132.8 22.3 130.3 20.8 125.9 20.8H122.4V15.1H125.6C129.6 15.1 131.7 13.7 131.7 11.3C131.7 9.1 129.7 7.6 126.4 7.6C123.6 7.6 121.6 8.8 120.8 10.9L114.2 8.9Z" />
          {/* 6 */}
          <path d="M166.2 2.2L169.8 7.7C163.2 8.6 158.6 11.7 157.4 16.3C159.2 14.6 162.1 13.6 165.4 13.6C172.6 13.6 177.6 17.9 177.6 24.4C177.6 31.1 172.2 35.4 164.1 35.4C155.1 35.4 149.4 29.7 149.4 20.5C149.4 9.7 155.9 3.3 166.2 2.2ZM163.8 19.3C160.2 19.3 157.6 21.5 157.6 24.6C157.6 27.7 160.2 29.6 163.9 29.6C167.5 29.6 170 27.6 170 24.5C170 21.4 167.5 19.3 163.8 19.3Z" />
          {/* 0 */}
          <path d="M200.6 1.6C211.2 1.6 217 8.4 217 18.5C217 28.6 211.2 35.4 200.6 35.4C190 35.4 184.2 28.6 184.2 18.5C184.2 8.4 190 1.6 200.6 1.6ZM200.6 7.8C194.6 7.8 192.2 12.1 192.2 18.5C192.2 24.9 194.6 29.2 200.6 29.2C206.6 29.2 209 24.9 209 18.5C209 12.1 206.6 7.8 200.6 7.8Z" />
        </g>
      </svg>
    </span>
  );
}
