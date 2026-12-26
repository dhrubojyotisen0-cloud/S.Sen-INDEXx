/**
 * Centralized input validation & sanitization utilities for Apna360.
 * Run before writing any user-supplied values to Firestore or backend APIs.
 */

export interface ValidationResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YM_RE = /^\d{4}-\d{2}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

/** Strips ASCII control characters and normalizes outer whitespace. */
export function sanitizePlainText(raw: unknown, maxLength: number): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return cleaned.slice(0, maxLength);
}

/** Strict numeric sanitizer with clamping and finite check. */
export function sanitizeBoundedNumber(
  raw: unknown,
  min: number,
  max: number,
  fallback = 0
): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function isValidSafeId(raw: unknown): raw is string {
  return typeof raw === 'string' && SAFE_ID_RE.test(raw);
}

export function isValidIsoDate(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !ISO_DATE_RE.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function isValidYearMonth(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !YM_RE.test(raw)) return false;
  const month = Number(raw.slice(5, 7));
  return month >= 1 && month <= 12;
}

export function validateIdempotencyKey(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Missing idempotency key.' };
  }
  const clean = raw.trim();
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(clean)) {
    return { ok: false, error: 'Invalid idempotency key format.' };
  }
  return { ok: true, value: clean };
}

export interface ValidatedDueInput {
  driver: string;
  d: string;
  du: number;
  re: number;
  r: string;
  ok: boolean;
}

export function validateDueEntryInput(input: {
  driver: unknown;
  d: unknown;
  du: unknown;
  re: unknown;
  r: unknown;
  ok: unknown;
}): ValidationResult<ValidatedDueInput> {
  const driver = sanitizePlainText(input.driver, 60).toUpperCase();
  if (!driver) return { ok: false, error: 'Select a valid person or driver name.' };
  if (!isValidIsoDate(input.d)) return { ok: false, error: 'Enter a valid date (YYYY-MM-DD).' };

  const du = sanitizeBoundedNumber(input.du, 0, 10_000_000, NaN);
  const re = sanitizeBoundedNumber(input.re, 0, 10_000_000, NaN);
  if (!Number.isFinite(du) || !Number.isFinite(re)) {
    return { ok: false, error: 'Amount must be a valid number.' };
  }
  if (du === 0 && re === 0) {
    return { ok: false, error: 'Enter a Due or Recovery amount greater than 0.' };
  }

  return {
    ok: true,
    value: {
      driver,
      d: input.d,
      du: Math.round(du * 100) / 100,
      re: Math.round(re * 100) / 100,
      r: sanitizePlainText(input.r, 300),
      ok: Boolean(input.ok),
    },
  };
}

export interface ValidatedMaintenanceInput {
  v: string;
  d: string;
  p: number;
  c: number;
  b: string;
  l: number;
  lm: number;
  g: string;
  k: number;
  y: 'Yes' | 'No';
}

export function validateMaintenanceInput(input: {
  v: unknown;
  d: unknown;
  p: unknown;
  c: unknown;
  b: unknown;
  l: unknown;
  lm?: unknown;
  g: unknown;
  k: unknown;
  y: unknown;
}): ValidationResult<ValidatedMaintenanceInput> {
  const v = sanitizePlainText(input.v, 32);
  if (!v || v === 'Other') return { ok: false, error: 'Select a valid vehicle.' };
  if (!isValidIsoDate(input.d)) return { ok: false, error: 'Enter a valid service date.' };

  const p = sanitizeBoundedNumber(input.p, 0, 10_000_000, NaN);
  const c = sanitizeBoundedNumber(input.c, 0, 10_000_000, NaN);
  const l = sanitizeBoundedNumber(input.l, 100, 1_000_000, 5000);
  const lm = sanitizeBoundedNumber(input.lm, 1, 60, 2);
  const k = sanitizeBoundedNumber(input.k, 0, 10_000_000, 0);

  if (!Number.isFinite(p) || !Number.isFinite(c) || c <= 0) {
    return { ok: false, error: 'Enter a valid Current KM greater than 0.' };
  }
  if (c < p) {
    return { ok: false, error: 'Current KM cannot be less than previous reading.' };
  }

  return {
    ok: true,
    value: {
      v,
      d: input.d,
      p: Math.round(p),
      c: Math.round(c),
      b: sanitizePlainText(input.b, 80),
      l: Math.round(l),
      lm: Math.round(lm),
      g: sanitizePlainText(input.g, 80),
      k: Math.round(k * 100) / 100,
      y: input.y === 'Yes' ? 'Yes' : 'No',
    },
  };
}

export function validateIncomeCellInput(input: {
  ym: unknown;
  day: unknown;
  vehicle: unknown;
  amount: unknown;
}): ValidationResult<{ ym: string; day: number; vehicle: string; amount: number }> {
  if (!isValidYearMonth(input.ym)) {
    return { ok: false, error: 'Invalid month format (expected YYYY-MM).' };
  }
  const day = Math.floor(sanitizeBoundedNumber(input.day, 0, 32, 0));
  if (day < 1 || day > 31) {
    return { ok: false, error: 'Day must be between 1 and 31.' };
  }
  const vehicle = sanitizePlainText(input.vehicle, 32);
  if (!vehicle || vehicle === 'Other') {
    return { ok: false, error: 'Select a valid vehicle.' };
  }
  const amount = sanitizeBoundedNumber(input.amount, 0, 1_000_000, NaN);
  if (!Number.isFinite(amount)) {
    return { ok: false, error: 'Enter a valid income amount.' };
  }
  return {
    ok: true,
    value: {
      ym: input.ym,
      day,
      vehicle,
      amount: Math.round(amount * 100) / 100,
    },
  };
}
