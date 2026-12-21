declare const __APP_VERSION__: string | undefined;

/**
 * Automatically computed at build time from full Git commit/publish history.
 * Format: MM.BBB.CC starting from 01.000.00
 * - Every 10 updates rolls CC back to 00 and increments BBB by 1 (e.g. 10 -> 01.001.00)
 * - After BBB reaches 999, MM increments by 1 and BBB resets to 000 (10,000 -> 02.000.00)
 */
export const APP_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.length > 0
    ? __APP_VERSION__
    : '01.001.06';
