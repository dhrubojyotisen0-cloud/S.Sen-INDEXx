/**
 * Idempotency key generation & client-side duplicate-submission guards.
 * Ensures retries, poor networks, or accidental double-clicks never create
 * duplicate entries, ledgers, or critical transactions.
 */

export function createIdempotencyKey(prefix = 'idem'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'idem';
  let uuid = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      uuid = crypto.randomUUID().replace(/-/g, '');
    }
  } catch {
    // Fallback below
  }
  if (!uuid) {
    const rand = Math.random().toString(36).slice(2, 12);
    const ts = Date.now().toString(36);
    uuid = `${ts}_${rand}_${Math.random().toString(36).slice(2, 10)}`;
  }
  return `${safePrefix}_${uuid}`.slice(0, 128);
}

const inFlightActionKeys = new Set<string>();

/**
 * Runs an async critical action with an in-memory lock keyed by action fingerprint.
 * Drops accidental double-taps / concurrent identical calls until the first settles.
 */
export async function runWithActionLock<T>(
  lockKey: string,
  fn: () => Promise<T>
): Promise<{ skipped: boolean; value?: T }> {
  if (inFlightActionKeys.has(lockKey)) {
    return { skipped: true };
  }
  inFlightActionKeys.add(lockKey);
  try {
    const value = await fn();
    return { skipped: false, value };
  } finally {
    inFlightActionKeys.delete(lockKey);
  }
}
