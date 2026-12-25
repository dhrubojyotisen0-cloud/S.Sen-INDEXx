/**
 * Network timeout, retry with exponential backoff, and offline error helpers.
 * Keeps every API request bounded and surfaces clean user-facing error states.
 */

export class NetworkTimeoutError extends Error {
  constructor(message = 'Request timed out. Please check your connection and try again.') {
    super(message);
    this.name = 'NetworkTimeoutError';
  }
}

export class OfflineError extends Error {
  constructor(message = 'You appear to be offline. Changes will sync when reconnected.') {
    super(message);
    this.name = 'OfflineError';
  }
}

export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (err: unknown, attempt: number) => boolean;
}

export function isOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof OfflineError) return true;
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('the client is offline') ||
    msg.includes('unavailable')
  );
}

export function isRetryableError(err: unknown): boolean {
  if (err instanceof NetworkTimeoutError) return true;
  if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') {
    return false;
  }
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  if (msg.includes('401') || msg.includes('403') || msg.includes('400') || msg.includes('404')) {
    return false;
  }
  return (
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('429') ||
    msg.includes('unavailable') ||
    msg.includes('deadline-exceeded') ||
    msg.includes('failed to fetch')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs an async operation with exponential backoff + jitter for transient failures.
 */
export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const retries = options.retries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 450;
  const maxDelayMs = options.maxDelayMs ?? 4000;
  const shouldRetry = options.shouldRetry ?? ((err) => isRetryableError(err));

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastError = err;
      if (attempt >= retries || !shouldRetry(err, attempt)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 180);
      const delay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt) + jitter);
      await sleep(delay);
    }
  }
  throw lastError;
}

/**
 * Wraps any promise with a hard timeout so UI spinners can never hang forever.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 15_000,
  timeoutMessage?: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new NetworkTimeoutError(timeoutMessage)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface FetchWithTimeoutOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
  idempotencyKey?: string;
}

/**
 * Drop-in wrapper around fetch() adding AbortController timeout, optional
 * Idempotency-Key header, and safe exponential-backoff retries on transient errors.
 */
export async function fetchWithTimeout(
  url: string,
  options: FetchWithTimeoutOptions = {}
): Promise<Response> {
  const { timeoutMs = 15_000, retries = 0, idempotencyKey, headers, signal, ...rest } = options;

  const execAttempt = async (): Promise<Response> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new OfflineError();
    }

    const controller = new AbortController();
    let timedOut = false;

    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const mergedHeaders = new Headers(headers);
      if (idempotencyKey) {
        mergedHeaders.set('Idempotency-Key', idempotencyKey);
      }

      const res = await fetch(url, {
        ...rest,
        headers: mergedHeaders,
        signal: controller.signal,
      });

      if (retries > 0 && (res.status === 502 || res.status === 503 || res.status === 504 || res.status === 429)) {
        throw new Error(`HTTP ${res.status}`);
      }

      return res;
    } catch (err) {
      if (timedOut) {
        throw new NetworkTimeoutError();
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (signal) {
        signal.removeEventListener('abort', onExternalAbort);
      }
    }
  };

  if (retries <= 0) {
    return execAttempt();
  }

  return withRetry(execAttempt, { retries });
}
