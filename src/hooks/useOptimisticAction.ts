import { useCallback, useRef, useState } from 'react';

export interface OptimisticActionOptions<TResult = void> {
  /** Applies the local UI update immediately before the server responds. */
  applyOptimistic: () => void;
  /** Reverts the local UI update if the server request fails. */
  rollback: () => void;
  /** Executes the real remote write (Firestore / API). */
  commit: () => Promise<TResult>;
  /** Called with a user-friendly message when rollback occurs. */
  onError?: (message: string, err: unknown) => void;
  /** Called after the remote commit succeeds. */
  onSuccess?: (result: TResult) => void;
}

/**
 * Provides optimistic UI updates with automatic rollback on failure and an
 * in-flight guard so rapid double-clicks cannot fire duplicate mutations.
 */
export function useOptimisticAction() {
  const [pending, setPending] = useState(false);
  const lockRef = useRef(false);

  const run = useCallback(async <TResult = void,>(options: OptimisticActionOptions<TResult>) => {
    if (lockRef.current) {
      return { ok: false as const, skipped: true as const };
    }
    lockRef.current = true;
    setPending(true);

    try {
      options.applyOptimistic();
    } catch (optimisticErr) {
      console.warn('[useOptimisticAction] optimistic apply failed:', optimisticErr);
    }

    try {
      const result = await options.commit();
      options.onSuccess?.(result);
      return { ok: true as const, skipped: false as const, result };
    } catch (err) {
      try {
        options.rollback();
      } catch (rollbackErr) {
        console.error('[useOptimisticAction] rollback failed:', rollbackErr);
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Could not save changes. Your view has been restored.';
      options.onError?.(message, err);
      return { ok: false as const, skipped: false as const, error: err };
    } finally {
      lockRef.current = false;
      setPending(false);
    }
  }, []);

  return { run, pending };
}
