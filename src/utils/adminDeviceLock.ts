const WEBAUTHN_CRED_PREFIX = 'va_admin_webauthn_v1_';
const PIN_HASH_PREFIX = 'va_admin_pin_v1_';
const LOCKOUT_PREFIX = 'va_admin_pin_lock_v1_';
const LOCK_PREF_PREFIX = 'va_admin_lock_pref_v1_';

export type AdminLockPreference = 'biometric' | 'pin';

const MAX_PIN_ATTEMPTS = 3;
const LOCKOUT_DURATION_MS = 60_000;
const PBKDF2_ITERATIONS = 100_000;

interface StoredPinRecord {
  saltHex: string;
  hashHex: string;
}

interface StoredLockoutRecord {
  attempts: number;
  lockedUntilMs: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^a-fA-F0-9]/g, '');
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function safeKey(prefix: string, uid: string): string {
  const cleanUid = (uid || 'anon').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'anon';
  return `${prefix}${cleanUid}`;
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!window.isSecureContext) return false;
  if (!('PublicKeyCredential' in window) || !navigator.credentials) return false;
  try {
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return false;
  } catch {
    return false;
  }
}

export function getStoredWebAuthnCredId(uid: string): string | null {
  try {
    const val = localStorage.getItem(safeKey(WEBAUTHN_CRED_PREFIX, uid));
    return val && val.length >= 12 ? val : null;
  } catch {
    return null;
  }
}

function saveWebAuthnCredId(uid: string, credIdB64Url: string): void {
  try {
    localStorage.setItem(safeKey(WEBAUTHN_CRED_PREFIX, uid), credIdB64Url);
  } catch {
    // Ignore storage write errors
  }
}

export function clearStoredWebAuthnCredId(uid: string): void {
  try {
    localStorage.removeItem(safeKey(WEBAUTHN_CRED_PREFIX, uid));
  } catch {
    // Ignore storage errors
  }
}

export function getAdminLockPreference(uid: string): AdminLockPreference | null {
  try {
    const val = localStorage.getItem(safeKey(LOCK_PREF_PREFIX, uid));
    return val === 'biometric' || val === 'pin' ? val : null;
  } catch {
    return null;
  }
}

export function saveAdminLockPreference(uid: string, pref: AdminLockPreference): void {
  try {
    localStorage.setItem(safeKey(LOCK_PREF_PREFIX, uid), pref);
  } catch {
    // Ignore storage write errors
  }
}

export type DeviceLockOutcome =
  | { ok: true; method: 'webauthn' }
  | {
      ok: false;
      reason: 'cancelled' | 'unsupported' | 'iframe_blocked' | 'not_found' | 'error';
      message: string;
    };

function classifyWebAuthnError(err: unknown): DeviceLockOutcome {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name || '');
    const msg = String((err as { message?: unknown }).message || '');
    if (name === 'SecurityError' || /publickey-credentials|permissions policy|feature policy|cross-origin/i.test(msg)) {
      return {
        ok: false,
        reason: 'iframe_blocked',
        message: 'Fingerprint / screen lock is blocked inside this embedded preview. Open the app directly or use your 4-digit PIN.',
      };
    }
    if (name === 'NotSupportedError') {
      return {
        ok: false,
        reason: 'unsupported',
        message: 'This device or browser does not support fingerprint / screen lock verification. Please use your 4-digit PIN.',
      };
    }
    if (name === 'NotAllowedError' || name === 'AbortError') {
      return {
        ok: false,
        reason: 'cancelled',
        message: 'Verification was cancelled or timed out. Please try again or use your 4-digit PIN.',
      };
    }
    if (name === 'InvalidStateError') {
      return {
        ok: false,
        reason: 'not_found',
        message: 'Saved device lock credential was reset. Please tap again to re-verify.',
      };
    }
  }
  return {
    ok: false,
    reason: 'error',
    message: 'Could not verify device lock. Please try again or use your 4-digit PIN.',
  };
}

let activeBiometricPromise: Promise<DeviceLockOutcome> | null = null;

export function verifyWithDeviceBiometric(params: {
  uid: string;
  userName: string;
  userEmail: string;
}): Promise<DeviceLockOutcome> {
  if (activeBiometricPromise) {
    return activeBiometricPromise;
  }
  const run = runVerifyWithDeviceBiometric(params).finally(() => {
    activeBiometricPromise = null;
  });
  activeBiometricPromise = run;
  return run;
}

async function runVerifyWithDeviceBiometric(params: {
  uid: string;
  userName: string;
  userEmail: string;
}): Promise<DeviceLockOutcome> {
  const supported = await isPlatformBiometricAvailable();
  if (!supported) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'Device fingerprint / screen lock is not available here. Please use your 4-digit PIN.',
    };
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const existingCredId = getStoredWebAuthnCredId(params.uid);

  // If this device+account already has a platform credential registered, trigger native biometric/screen lock
  if (existingCredId) {
    try {
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [
            {
              type: 'public-key',
              id: base64UrlToBytes(existingCredId) as BufferSource,
              transports: ['internal'],
            },
          ],
          userVerification: 'required',
          timeout: 60_000,
        },
      });
      if (assertion) {
        return { ok: true, method: 'webauthn' };
      }
      return {
        ok: false,
        reason: 'cancelled',
        message: 'Verification did not complete. Please try again.',
      };
    } catch (err) {
      const classified = classifyWebAuthnError(err);
      // If user deleted device credential from OS settings, clear local ID so next tap re-registers
      if (!classified.ok && classified.reason === 'not_found') {
        clearStoredWebAuthnCredId(params.uid);
      }
      return classified;
    }
  }

  // First time on this device: register platform authenticator (triggers fingerprint / screen lock immediately)
  try {
    const userIdBytes = new TextEncoder().encode(params.uid.slice(0, 64));
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'APNA AUTO Admin',
        },
        user: {
          id: userIdBytes,
          name: (params.userEmail || params.userName || 'admin').slice(0, 64),
          displayName: (params.userName || params.userEmail || 'APNA AUTO Admin').slice(0, 64),
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        attestation: 'none',
        timeout: 60_000,
      },
    });
    if (credential && 'rawId' in credential) {
      const rawId = (credential as PublicKeyCredential).rawId;
      saveWebAuthnCredId(params.uid, bytesToBase64Url(new Uint8Array(rawId)));
      return { ok: true, method: 'webauthn' };
    }
    return {
      ok: false,
      reason: 'cancelled',
      message: 'Device lock setup was cancelled.',
    };
  } catch (err) {
    return classifyWebAuthnError(err);
  }
}

// ---------- Fallback 4-Digit PIN (PBKDF2-SHA256 + Random Salt) ----------

export function hasStoredAdminPin(uid: string): boolean {
  try {
    const raw = localStorage.getItem(safeKey(PIN_HASH_PREFIX, uid));
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredPinRecord>;
    return Boolean(
      typeof parsed?.saltHex === 'string' &&
        parsed.saltHex.length >= 16 &&
        typeof parsed?.hashHex === 'string' &&
        parsed.hashHex.length >= 32
    );
  } catch {
    return false;
  }
}

async function derivePinHash(pin: string, saltBytes: Uint8Array): Promise<Uint8Array> {
  const encodedPin = new TextEncoder().encode(pin);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encodedPin,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

export async function saveAdminPin(uid: string, pin: string): Promise<void> {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const hashBytes = await derivePinHash(pin, saltBytes);
  const record: StoredPinRecord = {
    saltHex: bytesToHex(saltBytes),
    hashHex: bytesToHex(hashBytes),
  };
  localStorage.setItem(safeKey(PIN_HASH_PREFIX, uid), JSON.stringify(record));
  clearPinLockout(uid);
}

export function getPinLockoutRemainingMs(uid: string): number {
  try {
    const raw = localStorage.getItem(safeKey(LOCKOUT_PREFIX, uid));
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Partial<StoredLockoutRecord>;
    const lockedUntil = Number(parsed?.lockedUntilMs) || 0;
    return Math.max(0, lockedUntil - Date.now());
  } catch {
    return 0;
  }
}

function clearPinLockout(uid: string): void {
  try {
    localStorage.removeItem(safeKey(LOCKOUT_PREFIX, uid));
  } catch {
    // Ignore storage errors
  }
}

function recordFailedPinAttempt(uid: string): { attemptsLeft: number; lockedMs: number } {
  let attempts = 0;
  try {
    const raw = localStorage.getItem(safeKey(LOCKOUT_PREFIX, uid));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredLockoutRecord>;
      if ((Number(parsed?.lockedUntilMs) || 0) <= Date.now()) {
        attempts = Number(parsed?.attempts) || 0;
      }
    }
  } catch {
    attempts = 0;
  }
  attempts += 1;
  if (attempts >= MAX_PIN_ATTEMPTS) {
    const lockedUntilMs = Date.now() + LOCKOUT_DURATION_MS;
    try {
      localStorage.setItem(
        safeKey(LOCKOUT_PREFIX, uid),
        JSON.stringify({ attempts: 0, lockedUntilMs })
      );
    } catch {
      // Ignore storage errors
    }
    return { attemptsLeft: 0, lockedMs: LOCKOUT_DURATION_MS };
  }
  try {
    localStorage.setItem(
      safeKey(LOCKOUT_PREFIX, uid),
      JSON.stringify({ attempts, lockedUntilMs: 0 })
    );
  } catch {
    // Ignore storage errors
  }
  return { attemptsLeft: MAX_PIN_ATTEMPTS - attempts, lockedMs: 0 };
}

export async function verifyAdminPin(
  uid: string,
  pin: string
): Promise<
  | { ok: true }
  | { ok: false; lockedMs?: number; attemptsLeft?: number; message: string }
> {
  const remaining = getPinLockoutRemainingMs(uid);
  if (remaining > 0) {
    const secs = Math.ceil(remaining / 1000);
    return {
      ok: false,
      lockedMs: remaining,
      message: `Too many wrong attempts. Try again in ${secs}s.`,
    };
  }
  if (!/^\d{4}$/.test(pin)) {
    return { ok: false, message: 'Enter a 4-digit PIN.' };
  }
  try {
    const raw = localStorage.getItem(safeKey(PIN_HASH_PREFIX, uid));
    if (!raw) {
      return { ok: false, message: 'No 4-digit PIN set on this device yet.' };
    }
    const parsed = JSON.parse(raw) as StoredPinRecord;
    const saltBytes = hexToBytes(parsed.saltHex);
    const expectedHash = hexToBytes(parsed.hashHex);
    const actualHash = await derivePinHash(pin, saltBytes);
    if (constantTimeEqual(actualHash, expectedHash)) {
      clearPinLockout(uid);
      return { ok: true };
    }
    const fail = recordFailedPinAttempt(uid);
    if (fail.lockedMs > 0) {
      return {
        ok: false,
        lockedMs: fail.lockedMs,
        attemptsLeft: 0,
        message: `Too many wrong attempts. Locked for ${Math.ceil(fail.lockedMs / 1000)}s.`,
      };
    }
    return {
      ok: false,
      attemptsLeft: fail.attemptsLeft,
      message: `Incorrect PIN. ${fail.attemptsLeft} attempt${fail.attemptsLeft === 1 ? '' : 's'} left.`,
    };
  } catch {
    return { ok: false, message: 'Could not verify PIN. Please try again.' };
  }
}
