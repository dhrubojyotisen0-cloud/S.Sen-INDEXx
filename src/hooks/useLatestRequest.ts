import { useCallback, useEffect, useRef } from 'react';

/**
 * Tracks request sequence IDs and aborts superseded in-flight fetch calls
 * so slow stale responses can never overwrite newer search/filter results.
 */
export function useLatestRequest() {
  const seqRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const begin = useCallback(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const seq = ++seqRef.current;

    return {
      signal: controller.signal,
      isLatest: () => seq === seqRef.current && !controller.signal.aborted,
    };
  }, []);

  const cancel = useCallback(() => {
    seqRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
    };
  }, []);

  return { begin, cancel };
}
