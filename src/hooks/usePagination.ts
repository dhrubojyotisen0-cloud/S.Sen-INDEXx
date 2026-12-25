import { useEffect, useMemo, useState } from 'react';

export interface UsePaginationOptions {
  initialPageSize?: number;
  /** Reset back to page 1 / initial limit whenever this key changes (e.g. search/filter). */
  resetKey?: string | number;
}

/**
 * Client-side cursor/limit pagination helper that supports both "Load more"
 * and discrete Prev/Next page navigation without freezing on large datasets.
 */
export function usePagination<T>(items: T[], options: UsePaginationOptions = {}) {
  const initialPageSize = options.initialPageSize ?? 25;
  const resetKey = options.resetKey ?? '';

  const [visibleLimit, setVisibleLimit] = useState(initialPageSize);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setVisibleLimit(initialPageSize);
    setPage(1);
  }, [resetKey, initialPageSize]);

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / initialPageSize));
  const safePage = Math.min(page, totalPages);

  const loadMoreItems = useMemo(() => items.slice(0, visibleLimit), [items, visibleLimit]);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * initialPageSize;
    return items.slice(start, start + initialPageSize);
  }, [items, safePage, initialPageSize]);

  const hasMore = visibleLimit < totalItems;
  const remainingCount = Math.max(0, totalItems - visibleLimit);

  const loadMore = () => {
    setVisibleLimit((prev) => Math.min(totalItems, prev + initialPageSize));
  };

  const nextPage = () => setPage((prev) => Math.min(totalPages, prev + 1));
  const prevPage = () => setPage((prev) => Math.max(1, prev - 1));

  return {
    items: loadMoreItems,
    pageItems,
    totalItems,
    visibleCount: loadMoreItems.length,
    remainingCount,
    hasMore,
    loadMore,
    page: safePage,
    totalPages,
    pageSize: initialPageSize,
    nextPage,
    prevPage,
    setPage,
  };
}
