declare const __APP_VERSION__: string | undefined;

const FALLBACK_APP_VERSION = '01.001.07';
const VERSION_PATTERN = /^\d+(?:\.\d+){1,2}(?:[-+][0-9A-Za-z.-]+)?$/;

function normalizeVersion(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('%')) return null;
  return VERSION_PATTERN.test(trimmed) ? trimmed : null;
}

function readMetaAppVersion(): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const el = document.querySelector('meta[name="app-version"]');
    return normalizeVersion(el?.getAttribute('content'));
  } catch {
    return null;
  }
}

function resolveClientAppVersion(): string {
  const fromViteEnv = normalizeVersion(import.meta.env?.VITE_APP_VERSION);
  if (fromViteEnv) return fromViteEnv;

  const fromMeta = readMetaAppVersion();
  if (fromMeta) return fromMeta;

  try {
    const fromGlobal = normalizeVersion(__APP_VERSION__);
    if (fromGlobal) return fromGlobal;
  } catch {
    // Ignore ReferenceError when global define is absent in dev middleware transforms
  }

  return FALLBACK_APP_VERSION;
}

/**
 * Automatically computed at build time from full Git commit/publish history (or VITE_APP_VERSION).
 * Format: MM.BBB.CC starting from 01.000.00
 * - Every 10 updates rolls CC back to 00 and increments BBB by 1 (e.g. 10 -> 01.001.00)
 * - After BBB reaches 999, MM increments by 1 and BBB resets to 000 (10,000 -> 02.000.00)
 */
export const APP_VERSION = resolveClientAppVersion();
