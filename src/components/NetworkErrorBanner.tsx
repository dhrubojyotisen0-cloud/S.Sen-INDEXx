import { AlertCircle, RotateCw, WifiOff, X } from 'lucide-react';

interface NetworkErrorBannerProps {
  message: string;
  offline?: boolean;
  retrying?: boolean;
  onRetry?: () => void;
  onDismiss?: () => void;
}

/**
 * Compact dark-theme error/offline banner with an explicit Retry action.
 */
export function NetworkErrorBanner({
  message,
  offline = false,
  retrying = false,
  onRetry,
  onDismiss,
}: NetworkErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm ${
        offline
          ? 'border-amber-500/40 bg-amber-950/55 text-amber-100'
          : 'border-rose-500/40 bg-rose-950/55 text-rose-100'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {offline ? (
          <WifiOff className="h-4 w-4 text-amber-400 shrink-0" />
        ) : (
          <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
        )}
        <span className="leading-snug">{message}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {onRetry && (
          <button
            type="button"
            disabled={retrying}
            onClick={onRetry}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
              offline
                ? 'border-amber-400/40 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                : 'border-rose-400/40 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
            }`}
          >
            <RotateCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
            <span>{retrying ? 'Retrying…' : 'Retry'}</span>
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss error"
            className="rounded-lg p-1 text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
