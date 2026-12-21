import versionMeta from '../version.json';

declare const __APP_VERSION__: string | undefined;

const FALLBACK_APP_VERSION =
  typeof versionMeta?.version === 'string' && versionMeta.version.trim()
    ? versionMeta.version.trim()
    : '01.001.08';
const VERSION_PATTERN = /^\d+(?:\.\d+){1,2}(?:[-+][0-9A-Za-z.-]+)?$/;

function normalizeVersion(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('%')) return null;
  return VERSION_PATTERN.test(trimmed) ? trimmed : null;
}

function parseVersionSegments(version: string): number[] {
  const core = version.split(/[-+]/)[0] || '';
  return core.split('.').map((part) => {
    const n = Number(part);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  });
}

/**
 * Compares two dot-separated version strings numerically (e.g. 01.001.09 < 01.002.00).
 */
export function compareAppVersions(a: string, b: string): number {
  const segA = parseVersionSegments(a);
  const segB = parseVersionSegments(b);
  const maxLen = Math.max(segA.length, segB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const av = segA[i] ?? 0;
    const bv = segB[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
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
 * Checks the server's non-cached /version.json so phones with stale caches immediately
 * reflect the latest deployed version and check for a service worker update.
 */
export async function fetchLiveAppVersion(signal?: AbortSignal): Promise<string | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {Accept: 'application/json'},
      signal,
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) return null;
    const data = (await res.json()) as {version?: unknown};
    return normalizeVersion(data?.version);
  } catch {
    return null;
  }
}

/**
 * Automatically computed at build time from version.json + full Git commit history (or VITE_APP_VERSION).
 * Format: MM.BBB.CC starting from 01.000.00
 * - Every 10 updates rolls CC back to 00 and increments BBB by 1 (e.g. 01.001.09 -> 01.002.00)
 * - After BBB reaches 999, MM increments by 1 and BBB resets to 000 (10,000 -> 02.000.00)
 */
export const APP_VERSION = resolveClientAppVersion();
