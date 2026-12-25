import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationControlsProps {
  totalItems: number;
  visibleCount: number;
  remainingCount?: number;
  hasMore?: boolean;
  onLoadMore?: () => void;
  /** Optional discrete page mode props */
  page?: number;
  totalPages?: number;
  onPrevPage?: () => void;
  onNextPage?: () => void;
  label?: string;
}

/**
 * Compact dark-theme pagination footer supporting "Load more" (cursor style)
 * or discrete Prev / Next page controls.
 */
export function PaginationControls({
  totalItems,
  visibleCount,
  remainingCount = 0,
  hasMore = false,
  onLoadMore,
  page,
  totalPages,
  onPrevPage,
  onNextPage,
  label = 'entries',
}: PaginationControlsProps) {
  if (totalItems === 0) return null;

  const isPagedMode =
    typeof page === 'number' && typeof totalPages === 'number' && totalPages > 1;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-slate-100 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300">
      <span className="font-mono tabular-nums">
        Showing <strong className="text-slate-900 dark:text-white">{visibleCount}</strong> of{' '}
        <strong className="text-slate-900 dark:text-white">{totalItems}</strong> {label}
      </span>

      <div className="flex items-center gap-2">
        {hasMore && onLoadMore && (
          <button
            type="button"
            onClick={onLoadMore}
            className="inline-flex items-center gap-1 rounded-lg border border-lime-500/35 bg-lime-500/12 px-3 py-1.5 text-xs font-semibold text-lime-700 dark:text-lime-300 hover:bg-lime-500/20 transition-colors cursor-pointer"
          >
            <ChevronDown className="h-3.5 w-3.5" />
            <span>Load more ({remainingCount} left)</span>
          </button>
        )}

        {isPagedMode && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={onPrevPage}
              aria-label="Previous page"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-1.5 font-mono tabular-nums">
              {page}/{totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={onNextPage}
              aria-label="Next page"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
