/**
 * Themed dark-mode skeleton loaders matching Apna360's #0b0e08 / green / red / amber palette.
 * Used on entrance, dashboard, trip/vehicle lists, and finance/hisab tables to avoid blank screens.
 */

function ShimmerBar({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-gradient-to-r from-white/[0.06] via-lime-400/[0.08] to-white/[0.06] ${className}`}
    />
  );
}

/** Skeleton matching the clean Apna360 entrance / sign-in card. */
export function EntranceSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Apna360"
      className="min-h-screen w-full bg-[#0b0e08] flex flex-col items-center justify-center p-6"
    >
      <div className="w-full max-w-sm rounded-3xl border border-lime-400/15 bg-[#11160d]/90 p-7 space-y-6">
        <div className="flex flex-col items-center gap-3">
          <div className="h-16 w-16 rounded-2xl animate-pulse bg-gradient-to-br from-emerald-500/20 via-[#182012] to-rose-500/15 border border-white/10" />
          <ShimmerBar className="h-6 w-36" />
          <ShimmerBar className="h-3.5 w-48" />
        </div>
        <div className="space-y-3 pt-2">
          <ShimmerBar className="h-12 w-full rounded-xl" />
          <ShimmerBar className="h-12 w-full rounded-xl" />
        </div>
        <span className="sr-only">Loading Apna360…</span>
      </div>
    </div>
  );
}

/** Skeleton matching the Apna360 Dashboard hero card, KPI strip, and charts. */
export function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Loading dashboard" className="space-y-5">
      <div className="rounded-2xl border border-lime-400/15 bg-[#11160d]/90 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2.5">
            <ShimmerBar className="h-4 w-28" />
            <ShimmerBar className="h-9 w-48" />
            <ShimmerBar className="h-3 w-40" />
          </div>
          <div className="flex items-center gap-2">
            <ShimmerBar className="h-10 w-24 rounded-xl" />
            <ShimmerBar className="h-10 w-24 rounded-xl" />
          </div>
        </div>
        <div className="h-2.5 w-full rounded-full animate-pulse bg-gradient-to-r from-emerald-500/25 via-amber-400/20 to-rose-500/20" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-white/10 bg-[#11160d]/80 p-4 space-y-2.5"
          >
            <ShimmerBar className="h-3.5 w-20" />
            <ShimmerBar className="h-7 w-28" />
            <ShimmerBar className="h-2.5 w-16" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-white/10 bg-[#11160d]/80 p-5 space-y-3">
          <ShimmerBar className="h-4 w-36" />
          <ShimmerBar className="h-44 w-full rounded-xl" />
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#11160d]/80 p-5 space-y-3">
          <ShimmerBar className="h-4 w-36" />
          <ShimmerBar className="h-44 w-full rounded-xl" />
        </div>
      </div>
      <span className="sr-only">Loading dashboard data…</span>
    </div>
  );
}

/** Skeleton rows matching Maintenance, Due/Hisab, and Income ledger tables. */
export function TableRowsSkeleton({
  rows = 6,
  columns = 5,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div role="status" aria-label="Loading records" className="divide-y divide-white/8">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div
          key={rIdx}
          className="grid gap-3 px-4 py-3.5 items-center"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }).map((__, cIdx) => (
            <ShimmerBar
              key={cIdx}
              className={`h-4 ${cIdx === 0 ? 'w-3/4' : cIdx === columns - 1 ? 'w-1/2 ml-auto' : 'w-full'}`}
            />
          ))}
        </div>
      ))}
      <span className="sr-only">Loading table entries…</span>
    </div>
  );
}

/** Skeleton cards matching Vehicle / Trip / Driver lists. */
export function CardListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading items"
      className="grid grid-cols-1 sm:grid-cols-2 gap-3"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl border border-white/10 bg-[#11160d]/80 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <ShimmerBar className="h-5 w-28" />
            <ShimmerBar className="h-5 w-16 rounded-full" />
          </div>
          <ShimmerBar className="h-3.5 w-44" />
          <div className="grid grid-cols-3 gap-2 pt-1">
            <ShimmerBar className="h-8 rounded-lg" />
            <ShimmerBar className="h-8 rounded-lg" />
            <ShimmerBar className="h-8 rounded-lg" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading list items…</span>
    </div>
  );
}
