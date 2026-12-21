import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Fingerprint,
  KeyRound,
  Lock,
  Delete,
  ArrowLeft,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  getAdminLockPreference,
  getPinLockoutRemainingMs,
  getStoredWebAuthnCredId,
  hasStoredAdminPin,
  isPlatformBiometricAvailable,
  saveAdminLockPreference,
  saveAdminPin,
  verifyAdminPin,
  verifyWithDeviceBiometric,
} from '../utils/adminDeviceLock';

interface AdminLockGateProps {
  uid: string;
  userName?: string | null;
  userEmail?: string | null;
  roleLabel: 'Owner' | 'Manager';
  onUnlock: () => void;
  onBack: () => void;
}

type GateMode = 'biometric' | 'pin_verify' | 'pin_setup' | 'pin_confirm';

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'eye', '0', 'del'] as const;
const BIO_FAILS_BEFORE_PIN_FALLBACK = 2;

export function AdminLockGate({
  uid,
  userName,
  userEmail,
  roleLabel,
  onUnlock,
  onBack,
}: AdminLockGateProps) {
  const [checkingSupport, setCheckingSupport] = useState(true);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioRegistered, setBioRegistered] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioFailCount, setBioFailCount] = useState(0);
  const [hasPreferredBio, setHasPreferredBio] = useState(false);
  const [mode, setMode] = useState<GateMode>('biometric');
  const [pin, setPin] = useState('');
  const [setupPinFirst, setSetupPinFirst] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoNote, setInfoNote] = useState<string | null>(null);
  const [lockoutSecs, setLockoutSecs] = useState(0);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [showPin, setShowPin] = useState(false);

  const autoTriggeredUidRef = useRef<string | null>(null);
  const bioBusyRef = useRef(false);
  const mountedRef = useRef(true);
  const onUnlockRef = useRef(onUnlock);
  const userNameRef = useRef(userName);
  const userEmailRef = useRef(userEmail);
  onUnlockRef.current = onUnlock;
  userNameRef.current = userName;
  userEmailRef.current = userEmail;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hasPin = hasStoredAdminPin(uid);

  const triggerBiometric = useCallback(async () => {
    if (bioBusyRef.current) return;
    bioBusyRef.current = true;
    setErrorMsg(null);
    setBioBusy(true);
    try {
      const res = await verifyWithDeviceBiometric({
        uid,
        userName: userNameRef.current || 'Admin',
        userEmail: userEmailRef.current || '',
      });
      if (!mountedRef.current) return;
      if (res.ok) {
        saveAdminLockPreference(uid, 'biometric');
        setHasPreferredBio(true);
        setBioRegistered(true);
        setBioFailCount(0);
        onUnlockRef.current();
        return;
      }
      setErrorMsg(res.message);
      if (res.reason === 'iframe_blocked' || res.reason === 'unsupported') {
        setInfoNote(res.message);
        setMode(hasStoredAdminPin(uid) ? 'pin_verify' : 'pin_setup');
      } else if (res.reason === 'not_found') {
        setBioRegistered(false);
        setBioFailCount((c) => c + 1);
      } else {
        setBioFailCount((c) => c + 1);
      }
    } finally {
      bioBusyRef.current = false;
      if (mountedRef.current) {
        setBioBusy(false);
      }
    }
  }, [uid]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const supported = await isPlatformBiometricAvailable();
      const registered = Boolean(getStoredWebAuthnCredId(uid));
      const pref = getAdminLockPreference(uid);
      const pinExists = hasStoredAdminPin(uid);
      if (!active) return;

      setBioAvailable(supported);
      setBioRegistered(registered);
      setHasPreferredBio(pref === 'biometric');
      setBioFailCount(0);

      const remaining = getPinLockoutRemainingMs(uid);
      if (remaining > 0) setLockoutSecs(Math.ceil(remaining / 1000));

      // If user previously chose 4-digit PIN (or device has no fingerprint), open PIN straight away
      if (pref === 'pin' || !supported) {
        setMode(pinExists ? 'pin_verify' : 'pin_setup');
        setInfoNote(
          supported
            ? null
            : 'Device fingerprint prompt is unavailable in this browser view. Use a 4-digit PIN instead.'
        );
        setCheckingSupport(false);
        return;
      }

      // Otherwise stay on biometric mode and auto-launch prompt once per mount when biometric is preferred
      setMode('biometric');
      setInfoNote(null);
      setCheckingSupport(false);

      if (pref === 'biometric' && autoTriggeredUidRef.current !== uid) {
        autoTriggeredUidRef.current = uid;
        void triggerBiometric();
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [uid, triggerBiometric]);

  useEffect(() => {
    if (lockoutSecs <= 0) return;
    const t = window.setInterval(() => {
      const rem = getPinLockoutRemainingMs(uid);
      setLockoutSecs(rem > 0 ? Math.ceil(rem / 1000) : 0);
    }, 500);
    return () => window.clearInterval(t);
  }, [lockoutSecs, uid]);

  const handleOpenPinMode = () => {
    setErrorMsg(null);
    setPin('');
    setSetupPinFirst('');
    setMode(hasStoredAdminPin(uid) ? 'pin_verify' : 'pin_setup');
  };

  const handleDigit = (digit: string) => {
    if (verifyingPin || lockoutSecs > 0) return;
    setErrorMsg(null);
    if (pin.length >= 4) return;
    const nextPin = pin + digit;
    setPin(nextPin);

    if (nextPin.length === 4) {
      if (mode === 'pin_setup') {
        window.setTimeout(() => {
          setSetupPinFirst(nextPin);
          setPin('');
          setMode('pin_confirm');
        }, 120);
      } else if (mode === 'pin_confirm') {
        if (nextPin !== setupPinFirst) {
          setErrorMsg('PINs did not match. Please try again.');
          window.setTimeout(() => {
            setPin('');
            setSetupPinFirst('');
            setMode('pin_setup');
          }, 260);
          return;
        }
        setVerifyingPin(true);
        void saveAdminPin(uid, nextPin)
          .then(() => {
            saveAdminLockPreference(uid, 'pin');
            setHasPreferredBio(false);
            onUnlockRef.current();
          })
          .catch(() => {
            setErrorMsg('Could not save PIN on this device.');
            setPin('');
          })
          .finally(() => setVerifyingPin(false));
      } else if (mode === 'pin_verify') {
        setVerifyingPin(true);
        void verifyAdminPin(uid, nextPin)
          .then((res) => {
            if (res.ok) {
              saveAdminLockPreference(uid, 'pin');
              setHasPreferredBio(false);
              onUnlockRef.current();
              return;
            }
            if (res.lockedMs && res.lockedMs > 0) {
              setLockoutSecs(Math.ceil(res.lockedMs / 1000));
            }
            setErrorMsg(res.message);
            setPin('');
          })
          .finally(() => setVerifyingPin(false));
      }
    }
  };

  const handleBackspace = () => {
    if (verifyingPin || lockoutSecs > 0) return;
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const showPinFallbackButton =
    !hasPreferredBio || bioFailCount >= BIO_FAILS_BEFORE_PIN_FALLBACK;

  const heading =
    mode === 'pin_setup'
      ? 'Set 4-Digit Admin PIN'
      : mode === 'pin_confirm'
      ? 'Confirm 4-Digit PIN'
      : mode === 'pin_verify'
      ? 'Enter 4-Digit PIN'
      : 'Admin Panel Locked';

  const subtitle =
    mode === 'pin_setup'
      ? 'Browsers cannot read your device screen lock PIN directly. Set a local 4-digit PIN for this device.'
      : mode === 'pin_confirm'
      ? 'Re-enter your 4-digit PIN for this device to confirm.'
      : mode === 'pin_verify'
      ? ''
      : bioBusy
      ? 'Verifying with this device’s fingerprint or screen lock…'
      : bioRegistered
      ? 'Verify with this device’s fingerprint, Face ID, or screen lock.'
      : 'Link this device’s own fingerprint, Face ID, or screen lock once.';

  return (
    <div className="min-h-[65vh] flex items-center justify-center py-6 px-2">
      <div className="glass-panel w-full max-w-sm rounded-2xl p-6 text-center space-y-5">
        <div className="flex flex-col items-center gap-3">
          <div className="pace-tile-surface flex h-14 w-14 items-center justify-center rounded-2xl text-lime-700 dark:text-lime-300">
            {mode === 'biometric' ? (
              <Fingerprint className="h-7 w-7" />
            ) : mode === 'pin_verify' ? (
              <Lock className="h-6 w-6" />
            ) : (
              <KeyRound className="h-6 w-6" />
            )}
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {heading}
            </h2>
            {subtitle && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-[280px] mx-auto">
                {subtitle}
              </p>
            )}
          </div>
          <span className="inline-flex items-center rounded-md bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            {roleLabel} Access
          </span>
        </div>

        {infoNote && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed text-left">
            {infoNote}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300 text-left"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {checkingSupport ? (
          <div className="flex flex-col items-center gap-2 py-6 text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
            <span className="text-xs">Checking device lock…</span>
          </div>
        ) : mode === 'biometric' ? (
          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={() => void triggerBiometric()}
              disabled={bioBusy}
              className="glass-btn-accent flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-[#0c1206] disabled:opacity-60 cursor-pointer"
            >
              {bioBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Fingerprint className="h-4 w-4" />
              )}
              <span>
                {bioBusy
                  ? 'Waiting for device…'
                  : bioFailCount > 0
                  ? 'Try Fingerprint Again'
                  : bioRegistered
                  ? 'Unlock with Fingerprint / Screen Lock'
                  : 'Verify with Fingerprint / Screen Lock'}
              </span>
            </button>

            {showPinFallbackButton && (
              <button
                type="button"
                onClick={handleOpenPinMode}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <KeyRound className="h-4 w-4 text-emerald-500" />
                <span>{hasPin ? 'Use 4-Digit PIN' : 'Set 4-Digit PIN Fallback'}</span>
              </button>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {hasPreferredBio && !showPinFallbackButton
                ? 'Fingerprint opens automatically every time. If it fails twice, the 4-digit PIN option appears.'
                : 'Your phone’s own screen lock prompt can verify with fingerprint, Face ID, or your device PIN automatically.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* 4-Digit PIN Dots / Revealed Digits */}
            <div
              className="flex h-9 items-center justify-center gap-4"
              aria-label={`${pin.length} of 4 digits entered`}
            >
              {[0, 1, 2, 3].map((idx) => {
                const filled = idx < pin.length;
                if (showPin) {
                  return (
                    <span
                      key={idx}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border font-mono text-lg font-bold tabular-nums transition-all duration-150 ${
                        filled
                          ? 'border-emerald-400/80 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shadow-[0_0_8px_rgba(52,211,153,0.3)]'
                          : 'border-slate-300/80 dark:border-slate-700 bg-transparent text-slate-400 dark:text-slate-600'
                      }`}
                    >
                      {filled ? pin[idx] : ''}
                    </span>
                  );
                }
                return (
                  <span
                    key={idx}
                    className={`h-3.5 w-3.5 rounded-full border transition-all duration-150 ${
                      filled
                        ? 'scale-110 border-emerald-400 bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]'
                        : 'border-slate-400/60 dark:border-slate-600 bg-transparent'
                    }`}
                  />
                );
              })}
            </div>

            {lockoutSecs > 0 && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">
                Try again in {lockoutSecs}s
              </p>
            )}

            {/* Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2.5 max-w-[240px] mx-auto">
              {KEYPAD_KEYS.map((key) => {
                if (key === 'eye') {
                  return (
                    <button
                      key="eye"
                      type="button"
                      onClick={() => setShowPin((prev) => !prev)}
                      aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                      aria-pressed={showPin}
                      title={showPin ? 'Hide PIN' : 'Show PIN'}
                      className={`flex h-12 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                        showPin
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  );
                }
                if (key === 'del') {
                  return (
                    <button
                      key="del"
                      type="button"
                      onClick={handleBackspace}
                      disabled={verifyingPin || lockoutSecs > 0 || pin.length === 0}
                      aria-label="Delete digit"
                      className="flex h-12 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <Delete className="h-4 w-4" />
                    </button>
                  );
                }
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleDigit(key)}
                    disabled={verifyingPin || lockoutSecs > 0}
                    className="flex h-12 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-lg font-semibold font-mono text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    {key}
                  </button>
                );
              })}
            </div>

            {bioAvailable && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setPin('');
                  setSetupPinFirst('');
                  setShowPin(false);
                  setMode('biometric');
                }}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
              >
                <Fingerprint className="h-3.5 w-3.5" />
                <span>Use Fingerprint / Screen Lock</span>
              </button>
            )}
          </div>
        )}

        <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Dashboard</span>
          </button>
        </div>
      </div>
    </div>
  );
}
