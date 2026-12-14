import { useId } from 'react';

interface AutoMechanicLoaderProps {
  label?: string;
  sublabel?: string;
  compact?: boolean;
  showLogo?: boolean;
  className?: string;
}

export function AutoMechanicLoader({
  label = 'Loading…',
  sublabel,
  compact = false,
  showLogo = false,
  className = '',
}: AutoMechanicLoaderProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'gap-2.5 py-1.5 w-full' : 'gap-3.5 px-6 py-6 max-w-xs w-full'
      } ${className}`}
    >
      {showLogo && !compact && (
        <img
          src="/logo.png"
          alt="Aupna Auto"
          className="h-12 w-12 rounded-xl object-contain drop-shadow-sm"
        />
      )}

      {/* Sleek Loading Line with Synchronized Mini Auto */}
      <div className={`relative pt-6 ${compact ? 'w-48' : 'w-56 sm:w-64'}`}>
        {/* Mini Auto riding along the leading edge of the green fill */}
        <div
          className="auto-line-runner pointer-events-none absolute top-0 left-0 h-[22px] w-[28px]"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 36 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="auto-cruise-bob h-full w-full drop-shadow-[0_2px_4px_rgba(20,83,45,0.28)]"
          >
            <defs>
              <linearGradient id={`${uid}-canopy`} x1="6" y1="3" x2="29" y2="12" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="100%" stopColor="#eab308" />
              </linearGradient>
              <linearGradient id={`${uid}-body`} x1="4" y1="11" x2="32" y2="20" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#22c55e" />
                <stop offset="100%" stopColor="#15803d" />
              </linearGradient>
            </defs>

            {/* Roof Canopy */}
            <path
              d="M6 12V7.2C6 5.2 7.5 4 9.5 4H21.2C23.5 4 25.3 5.3 26.2 7.4L28 12H6Z"
              fill={`url(#${uid}-canopy)`}
            />

            {/* Open Cabin Window + Front Windshield */}
            <path
              d="M8.5 6.4H15.2V11.4H8.5V6.4Z"
              fill="#0f172a"
              fillOpacity="0.82"
            />
            <path
              d="M17.2 6.4H21.4C22.7 6.4 23.8 7.2 24.4 8.5L25.5 11.4H17.2V6.4Z"
              fill="#0f172a"
              fillOpacity="0.88"
            />

            {/* Green Lower Body & Nose */}
            <path
              d="M4.5 12H27.8C30 12 31.8 13.5 32.2 15.7L32.6 18.2C32.7 18.8 32.2 19.3 31.6 19.3H5.5C4.7 19.3 4.2 18.7 4.3 17.9L4.5 12Z"
              fill={`url(#${uid}-body)`}
            />

            {/* Trim Accent Stripe */}
            <path
              d="M5.5 13.2H27.4"
              stroke="#bef264"
              strokeWidth="0.9"
              strokeOpacity="0.85"
            />

            {/* Headlight */}
            <circle cx="31.5" cy="14.7" r="1.25" fill="#fef08a" />

            {/* Rear Wheel */}
            <g className="auto-wheel-rear">
              <circle cx="9.5" cy="20" r="3.2" fill="#0f172a" stroke="#475569" strokeWidth="0.9" />
              <circle cx="9.5" cy="20" r="1.2" fill="#a3e635" />
              <line x1="9.5" y1="17.6" x2="9.5" y2="22.4" stroke="#64748b" strokeWidth="0.6" />
            </g>

            {/* Front Wheel */}
            <g className="auto-wheel-front">
              <circle cx="27.5" cy="20" r="3.2" fill="#0f172a" stroke="#475569" strokeWidth="0.9" />
              <circle cx="27.5" cy="20" r="1.2" fill="#a3e635" />
              <line x1="27.5" y1="17.6" x2="27.5" y2="22.4" stroke="#64748b" strokeWidth="0.6" />
            </g>
          </svg>
        </div>

        {/* Road Track & Growing Green Progress Line */}
        <div className="h-1.5 w-full rounded-full bg-slate-200/90 dark:bg-slate-800/90 overflow-hidden">
          <div className="auto-line-fill h-full rounded-full bg-gradient-to-r from-emerald-600 via-emerald-500 to-lime-400 shadow-[0_0_8px_rgba(132,204,22,0.4)]" />
        </div>
      </div>

      <div className="space-y-0.5">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {label}
        </p>
        {sublabel && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {sublabel}
          </p>
        )}
      </div>
    </div>
  );
}
