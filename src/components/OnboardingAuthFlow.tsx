import { useEffect, useRef, useState } from 'react';
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  Delete,
  FileCheck2,
  LayoutDashboard,
  Loader2,
  Mail,
  ShieldCheck,
  Smartphone,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { appleProvider, auth, googleProvider, type AuthMethod } from '../firebase';
import { ApnaAutoLogo, ApnaAutoWordmark } from './ApnaAutoBrand';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;
const RATE_LIMIT_COOLDOWN_SECONDS = 60;

type AuthErrorCategory =
  | 'domain'
  | 'recaptcha'
  | 'billing'
  | 'quota'
  | 'region'
  | 'provider'
  | 'network'
  | 'rate-limit'
  | 'input'
  | 'other';

interface AuthErrorInfo {
  message: string;
  code?: string;
  rawMessage?: string;
  category?: AuthErrorCategory;
  adminNote?: string;
  suggestGmailFallback?: boolean;
  hostname?: string;
}

type WindowWithGrecaptcha = Window & {
  grecaptcha?: {
    reset?: (widgetId?: number) => void;
  };
};

const CATEGORY_LABELS: Record<AuthErrorCategory, string> = {
  domain: 'Domain Not Authorized',
  recaptcha: 'reCAPTCHA / App Check',
  billing: 'Billing Required',
  quota: 'SMS Quota Exceeded',
  region: 'SMS Region Blocked',
  provider: 'Phone Provider Disabled',
  network: 'Network Error',
  'rate-limit': 'Rate Limited',
  input: 'Invalid Input',
  other: 'Firebase Auth Error',
};

function GoogleGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12Z"
      />
      <path
        fill="#34A853"
        d="M3.3 7.3l3.2 2.3C7.4 7.7 9.5 6.2 12 6.2c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.2 12 2.2c-3.8 0-7.1 2.2-8.7 5.1Z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.8c2.6 0 4.8-.9 6.4-2.3l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.6 3.2 4.9 5.4 8.8 5.4Z"
      />
      <path
        fill="#4285F4"
        d="M21.4 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.2 2.6-2.1 3.3l3 2.5c1.8-1.6 3-4.1 3-8.1Z"
      />
    </svg>
  );
}

function AppleGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.42 2.21-1.11 3.01-.75.86-1.97 1.53-3.13 1.44-.14-1.1.38-2.26 1.07-3.04.76-.86 2.07-1.49 3.17-1.41Zm4.09 16.59c-.54 1.24-.8 1.79-1.49 2.89-.97 1.53-2.34 3.44-4.03 3.46-1.51.02-1.9-.98-3.95-.97-2.05.01-2.48.99-3.99.97-1.69-.02-2.99-1.74-3.96-3.27-2.71-4.27-2.99-9.29-1.32-11.96 1.18-1.89 3.05-3 4.81-3 1.79 0 2.92.99 4.4.99 1.44 0 2.31-.99 4.38-.99 1.57 0 3.23.86 4.41 2.34-3.87 2.12-3.24 7.64.74 9.54Z" />
    </svg>
  );
}

function formatIndianPhoneDisplay(digits10: string): string {
  const clean = digits10.replace(/\D/g, '').slice(0, 10);
  if (clean.length <= 5) return clean;
  return `${clean.slice(0, 5)} ${clean.slice(5)}`;
}

/**
 * Normalizes pasted or typed Indian mobile numbers (e.g. "+91 98765 43210",
 * "919876543210", "09876543210", "98765-43210") into clean 10 local digits.
 */
function extractIndianPhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(2, 12);
  }
  return digits.slice(0, 10);
}

/**
 * Converts user phone input strictly into E.164 format (+91XXXXXXXXXX for India,
 * or preserves explicit valid international +E.164 numbers).
 */
function normalizePhoneToE164(raw: string): { e164: string; localDigits: string } | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith('+') && !trimmed.startsWith('+91')) {
    const e164 = `+${trimmed.slice(1).replace(/\D/g, '')}`;
    if (/^\+[1-9]\d{9,14}$/.test(e164)) {
      return { e164, localDigits: e164.slice(-10) };
    }
    return null;
  }
  const localDigits = extractIndianPhoneDigits(trimmed);
  if (localDigits.length !== 10) return null;
  const e164 = `+91${localDigits}`;
  if (!/^\+91\d{10}$/.test(e164)) return null;
  return { e164, localDigits };
}

function getCurrentHostname(): string {
  return typeof window !== 'undefined' ? window.location.hostname : 'unknown';
}

function parseFirebaseAuthError(err: unknown, provider: AuthMethod): AuthErrorInfo | null {
  const fbErr = err as { code?: string; message?: string; customData?: unknown } | null;
  const code = typeof fbErr?.code === 'string' ? fbErr.code : '';
  const rawMessage =
    typeof fbErr?.message === 'string'
      ? fbErr.message
      : err instanceof Error
        ? err.message
        : String(err ?? '');
  const hostname = getCurrentHostname();
  const projectId = firebaseConfig.projectId || 'unknown';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return null;
  }

  if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
    if (provider === 'phone') {
      return {
        message: 'SMS OTP login is currently disabled or not configured. Please use Gmail to sign in.',
        code,
        rawMessage,
        category: 'provider',
        hostname,
        suggestGmailFallback: true,
        adminNote: `Enable Phone Sign-In in Firebase Console → Authentication → Sign-in method for project "${projectId}".`,
      };
    }
    if (provider === 'apple') {
      return {
        message: 'Apple Sign-In is temporarily unavailable right now. Please continue with Gmail to sign in.',
        code,
        rawMessage,
        category: 'provider',
        hostname,
        suggestGmailFallback: true,
      };
    }
    return {
      message: 'This sign-in option is temporarily unavailable. Please try again shortly.',
      code,
      rawMessage,
      category: 'provider',
      hostname,
    };
  }

  if (code === 'auth/billing-not-enabled') {
    return {
      message: 'SMS OTP requires billing to be enabled on this Firebase project. Please use Gmail to sign in.',
      code,
      rawMessage,
      category: 'billing',
      hostname,
      suggestGmailFallback: true,
      adminNote: `Upgrade project "${projectId}" to the Blaze plan to send live SMS OTPs (or configure test phone numbers for testing).`,
    };
  }

  if (code === 'auth/quota-exceeded') {
    return {
      message: 'Daily SMS OTP quota has been reached. Please sign in with Gmail for now or try again later.',
      code,
      rawMessage,
      category: 'quota',
      hostname,
      suggestGmailFallback: true,
      adminNote: `SMS quota limit reached for project "${projectId}". Check Authentication → Settings / Usage quotas or switch users to Gmail until quota resets.`,
    };
  }

  if (code === 'auth/sms-region-blocked' || rawMessage.toLowerCase().includes('region')) {
    return {
      message: 'SMS sending is blocked for this country/region (+91). Please continue with Gmail.',
      code: code || 'auth/sms-region-blocked',
      rawMessage,
      category: 'region',
      hostname,
      suggestGmailFallback: true,
      adminNote: `In Firebase Console → Authentication → Settings → SMS region policy, allow India (+91) for project "${projectId}".`,
    };
  }

  if (code === 'auth/unauthorized-domain' || code === 'auth/app-not-authorized') {
    return {
      message: 'This web domain is not authorized for Phone OTP. Please continue with Gmail.',
      code,
      rawMessage,
      category: 'domain',
      hostname,
      suggestGmailFallback: true,
      adminNote: `Add "${hostname}" to Firebase Console → Authentication → Settings → Authorized domains in project "${projectId}".`,
    };
  }

  if (
    code === 'auth/captcha-check-failed' ||
    code === 'auth/invalid-app-credential' ||
    code === 'auth/missing-app-credential' ||
    code === 'auth/invalid-recaptcha-token' ||
    code === 'auth/recaptcha-not-enabled' ||
    code === 'auth/missing-client-identifier'
  ) {
    return {
      message: 'reCAPTCHA verification failed. Please retry or continue with Gmail.',
      code,
      rawMessage,
      category: 'recaptcha',
      hostname,
      suggestGmailFallback: true,
      adminNote: `Verify "${hostname}" is authorized, ad-blockers/privacy shields are not blocking Google reCAPTCHA, and Identity Toolkit / reCAPTCHA settings match project "${projectId}".`,
    };
  }

  if (code === 'auth/invalid-phone-number') {
    return {
      message: 'Please enter a valid 10-digit Indian mobile number (+91).',
      code,
      rawMessage,
      category: 'input',
      hostname,
    };
  }

  if (code === 'auth/invalid-verification-code') {
    return {
      message: 'Incorrect OTP code. Please check the SMS and try again.',
      code,
      rawMessage,
      category: 'input',
      hostname,
    };
  }

  if (code === 'auth/code-expired' || code === 'auth/session-expired') {
    return {
      message: 'This OTP session expired. Tap Resend SMS to get a new code.',
      code,
      rawMessage,
      category: 'input',
      hostname,
    };
  }

  if (code === 'auth/too-many-requests') {
    return {
      message: 'Too many OTP attempts for this device or number. Please wait before retrying, or sign in with Gmail.',
      code,
      rawMessage,
      category: 'rate-limit',
      hostname,
      suggestGmailFallback: true,
      adminNote: 'Firebase temporarily throttled requests to prevent abuse. Wait 1–5 minutes or use Gmail.',
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      message: 'Network error. Please check your internet connection and try again.',
      code,
      rawMessage,
      category: 'network',
      hostname,
    };
  }

  return {
    message: rawMessage || 'Sign-in failed. Please try again.',
    code: code || 'auth/unknown',
    rawMessage,
    category: 'other',
    hostname,
    suggestGmailFallback: provider === 'phone',
    adminNote:
      provider === 'phone'
        ? `Check browser console log "[PhoneAuth]" for full details on project "${projectId}" (host: ${hostname}).`
        : undefined,
  };
}

function StepDots({ activeStep, total = 4 }: { activeStep: number; total?: number }) {
  return (
    <div className="flex items-center justify-center gap-1.5" aria-label={`Step ${activeStep} of ${total}`}>
      {Array.from({ length: total }).map((_, idx) => {
        const step = idx + 1;
        const isCurrent = step === activeStep;
        const isDone = step < activeStep;
        return (
          <span
            key={step}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              isCurrent
                ? 'w-7 pace-progress-bar shadow-[0_0_10px_var(--pace-accent-glow)]'
                : isDone
                  ? 'w-3 bg-lime-400/70'
                  : 'w-2 bg-slate-900/15 dark:bg-white/15'
            }`}
          />
        );
      })}
    </div>
  );
}

interface OnboardingAuthFlowProps {
  mode: 'signin' | 'onboarding';
  paceMix: number;
  offlinePendingCount: number;
  syncingOutbox: boolean;
  user?: User | null;
  authMethod?: AuthMethod;
  onAuthStarted?: () => void;
  onCompleteOnboarding?: (profile: {
    displayName: string;
    phone?: string;
    authMethod: AuthMethod;
  }) => Promise<void>;
  onSwitchAccount?: () => void;
}

export function OnboardingAuthFlow({
  mode,
  paceMix,
  offlinePendingCount,
  syncingOutbox,
  user,
  authMethod = 'google',
  onAuthStarted,
  onCompleteOnboarding,
  onSwitchAccount,
}: OnboardingAuthFlowProps) {

  // Sign-in step state (Step 1: Choose method, Step 2: Phone OTP verification)
  const [signinStep, setSigninStep] = useState<'methods' | 'otp'>('methods');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [sentPhoneE164, setSentPhoneE164] = useState('');
  const [otpDigits, setOtpDigits] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [cooldownTotal, setCooldownTotal] = useState(RESEND_SECONDS);
  const [busyProvider, setBusyProvider] = useState<AuthMethod | null>(null);
  const [errorInfo, setErrorInfo] = useState<AuthErrorInfo | null>(null);
  const [copiedError, setCopiedError] = useState(false);

  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const recaptchaWidgetIdRef = useRef<number | null>(null);
  const recaptchaInitPromiseRef = useRef<Promise<RecaptchaVerifier> | null>(null);
  const isMountedRef = useRef(true);
  const resendAvailableAtRef = useRef<number>(0);
  const confirmationResultRef = useRef<ConfirmationResult | null>(null);
  const otpInputRef = useRef<HTMLInputElement | null>(null);

  // Onboarding step state (Step 3: Profile / Name, Step 4: Ready + Simple Guide)
  const [onboardStep, setOnboardStep] = useState<'profile' | 'ready'>('profile');
  const [profileName, setProfileName] = useState(() => {
    const raw = user?.displayName?.trim() || '';
    if (raw) return raw;
    if (user?.email) {
      const local = user.email.split('@')[0] || '';
      return local
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase())
        .trim();
    }
    return '';
  });
  const [profilePhone, setProfilePhone] = useState(() => {
    const raw = (user?.phoneNumber || '').replace(/\D/g, '');
    return raw.length >= 10 ? raw.slice(-10) : '';
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Keep profile defaults in sync if user object changes
  useEffect(() => {
    if (!user) return;
    if (!profileName.trim()) {
      const raw = user.displayName?.trim() || '';
      if (raw) {
        setProfileName(raw);
      } else if (user.email) {
        const local = user.email.split('@')[0] || '';
        setProfileName(
          local
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (ch) => ch.toUpperCase())
            .trim()
        );
      }
    }
    if (!profilePhone && user.phoneNumber) {
      const digits = user.phoneNumber.replace(/\D/g, '');
      if (digits.length >= 10) {
        setProfilePhone(digits.slice(-10));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // Timestamp-based resend countdown timer (stays accurate even when app is backgrounded)
  useEffect(() => {
    if (resendTimer <= 0) return;
    const syncTimer = () => {
      const remaining = Math.max(0, Math.ceil((resendAvailableAtRef.current - Date.now()) / 1000));
      setResendTimer(remaining);
    };
    const t = window.setInterval(syncTimer, 500);
    document.addEventListener('visibilitychange', syncTimer);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', syncTimer);
    };
  }, [resendTimer > 0]);

  const startResendCooldown = (seconds: number) => {
    setCooldownTotal(seconds);
    resendAvailableAtRef.current = Date.now() + seconds * 1000;
    setResendTimer(seconds);
  };

  const clearError = () => {
    setErrorInfo(null);
    setCopiedError(false);
  };

  const destroyRecaptcha = () => {
    recaptchaInitPromiseRef.current = null;
    recaptchaWidgetIdRef.current = null;
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      recaptchaVerifierRef.current = null;
    }
    if (recaptchaContainerRef.current) {
      recaptchaContainerRef.current.innerHTML = '';
    }
  };

  // Track mount status & clean up reCAPTCHA verifier cleanly on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      destroyRecaptcha();
    };
  }, []);

  /**
   * Initializes invisible RecaptchaVerifier once, guards against concurrent/duplicate
   * widget creation, and safely resets existing widget IDs on retry/resend.
   */
  const getOrInitRecaptcha = async (forceRecreate = false): Promise<RecaptchaVerifier> => {
    if (forceRecreate) {
      destroyRecaptcha();
    }

    // If a healthy verifier is already rendered, reset its token instead of creating a duplicate widget
    if (recaptchaVerifierRef.current && recaptchaWidgetIdRef.current !== null) {
      try {
        const grecaptcha = (window as WindowWithGrecaptcha).grecaptcha;
        if (grecaptcha?.reset) {
          grecaptcha.reset(recaptchaWidgetIdRef.current);
        }
        return recaptchaVerifierRef.current;
      } catch (resetErr) {
        console.warn('[PhoneAuth] Failed to reset existing reCAPTCHA widget; recreating:', resetErr);
        destroyRecaptcha();
      }
    }

    if (recaptchaInitPromiseRef.current) {
      return recaptchaInitPromiseRef.current;
    }

    const initTask = (async (): Promise<RecaptchaVerifier> => {
      if (!recaptchaContainerRef.current) {
        throw new Error('reCAPTCHA container is not mounted. Please try again.');
      }
      // Guarantee clean single child node inside the persistent container
      recaptchaContainerRef.current.innerHTML = '';
      const mountNode = document.createElement('div');
      mountNode.id = 'apna-recaptcha-widget';
      recaptchaContainerRef.current.appendChild(mountNode);

      try {
        auth.useDeviceLanguage();
      } catch {
        // Ignore if device language cannot be applied
      }

      const verifier = new RecaptchaVerifier(auth, mountNode, {
        size: 'invisible',
        'expired-callback': () => {
          console.warn('[PhoneAuth] reCAPTCHA token expired; resetting widget.');
          const grecaptcha = (window as WindowWithGrecaptcha).grecaptcha;
          if (recaptchaWidgetIdRef.current !== null && grecaptcha?.reset) {
            try {
              grecaptcha.reset(recaptchaWidgetIdRef.current);
              return;
            } catch {
              // Fall through to full destroy
            }
          }
          destroyRecaptcha();
        },
        'error-callback': (cbErr: unknown) => {
          console.error('[PhoneAuth] reCAPTCHA error-callback triggered:', cbErr);
          destroyRecaptcha();
        },
      });

      recaptchaVerifierRef.current = verifier;
      const widgetId = await verifier.render();
      if (!isMountedRef.current) {
        try {
          verifier.clear();
        } catch {
          // Ignore cleanup errors
        }
        throw new Error('Sign-in view closed during verification setup.');
      }
      recaptchaWidgetIdRef.current = widgetId;
      console.info('[PhoneAuth] Invisible reCAPTCHA initialized (widgetId:', widgetId, ')');
      return verifier;
    })();

    recaptchaInitPromiseRef.current = initTask;
    try {
      return await initTask;
    } catch (err) {
      destroyRecaptcha();
      throw err;
    } finally {
      if (recaptchaInitPromiseRef.current === initTask) {
        recaptchaInitPromiseRef.current = null;
      }
    }
  };

  const handleGoogleLogin = async () => {
    clearError();
    setBusyProvider('google');
    onAuthStarted?.();
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('[Auth] Google sign-in failed:', err);
      const parsed = parseFirebaseAuthError(err, 'google');
      if (parsed) setErrorInfo(parsed);
    } finally {
      setBusyProvider(null);
    }
  };

  const handleAppleLogin = async () => {
    clearError();
    setBusyProvider('apple');
    onAuthStarted?.();
    try {
      await signInWithPopup(auth, appleProvider);
    } catch (err) {
      console.error('[Auth] Apple sign-in failed:', err);
      const parsed = parseFirebaseAuthError(err, 'apple');
      if (parsed) setErrorInfo(parsed);
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSendPhoneOtp = async (isResend = false) => {
    if (isResend && resendTimer > 0) return;

    const normalized = normalizePhoneToE164(phoneDigits);
    if (!normalized) {
      setErrorInfo({
        message: 'Please enter a valid 10-digit Indian mobile number (+91).',
        category: 'input',
      });
      return;
    }

    const { e164, localDigits } = normalized;
    if (localDigits !== phoneDigits && !phoneDigits.trim().startsWith('+')) {
      setPhoneDigits(localDigits);
    }

    clearError();
    setBusyProvider('phone');
    onAuthStarted?.();
    try {
      const verifier = await getOrInitRecaptcha(false);
      console.info('[PhoneAuth] Sending OTP to E.164:', e164, '| host:', getCurrentHostname(), '| project:', firebaseConfig.projectId);
      const result = await signInWithPhoneNumber(auth, e164, verifier);
      confirmationResultRef.current = result;
      setSentPhoneE164(e164);
      setOtpDigits('');
      startResendCooldown(RESEND_SECONDS);
      setSigninStep('otp');
      window.setTimeout(() => otpInputRef.current?.focus(), 120);
    } catch (err) {
      const parsed = parseFirebaseAuthError(err, 'phone');
      console.error('[PhoneAuth] sendOtp failed:', {
        code: parsed?.code,
        rawMessage: parsed?.rawMessage,
        category: parsed?.category,
        phoneE164: e164,
        hostname: getCurrentHostname(),
        projectId: firebaseConfig.projectId,
        error: err,
      });

      // Reset widget safely so next retry gets a fresh token without duplicate widget errors
      if (
        parsed?.category === 'recaptcha' ||
        parsed?.code === 'auth/internal-error' ||
        parsed?.code === 'auth/network-request-failed'
      ) {
        destroyRecaptcha();
      } else if (recaptchaWidgetIdRef.current !== null) {
        try {
          (window as WindowWithGrecaptcha).grecaptcha?.reset?.(recaptchaWidgetIdRef.current);
        } catch {
          destroyRecaptcha();
        }
      }

      if (parsed?.code === 'auth/too-many-requests') {
        startResendCooldown(RATE_LIMIT_COOLDOWN_SECONDS);
      }

      if (parsed) setErrorInfo(parsed);
    } finally {
      setBusyProvider(null);
    }
  };

  const handleVerifyOtp = async (codeOverride?: string) => {
    const code = (codeOverride ?? otpDigits).replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (code.length !== OTP_LENGTH) {
      setErrorInfo({
        message: `Please enter the ${OTP_LENGTH}-digit SMS code.`,
        category: 'input',
      });
      return;
    }
    if (!confirmationResultRef.current) {
      setErrorInfo({
        message: 'OTP session expired. Please go back and request a new SMS.',
        category: 'input',
      });
      return;
    }
    clearError();
    setBusyProvider('phone');
    try {
      await confirmationResultRef.current.confirm(code);
      // Session persists automatically via browserLocalPersistence configured in src/firebase.ts
    } catch (err) {
      const parsed = parseFirebaseAuthError(err, 'phone');
      console.error('[PhoneAuth] verifyOtp failed:', {
        code: parsed?.code,
        rawMessage: parsed?.rawMessage,
        phoneE164: sentPhoneE164 || `+91${phoneDigits}`,
        error: err,
      });
      if (parsed) setErrorInfo(parsed);
    } finally {
      setBusyProvider(null);
    }
  };

  const handleOtpPadDigit = (digit: string) => {
    if (busyProvider !== null) return;
    clearError();
    setOtpDigits((prev) => {
      if (prev.length >= OTP_LENGTH) return prev;
      return `${prev}${digit}`.slice(0, OTP_LENGTH);
    });
  };

  const handleOtpBackspace = () => {
    if (busyProvider !== null) return;
    clearError();
    setOtpDigits((prev) => prev.slice(0, -1));
  };

  const handleConfirmProfile = () => {
    const trimmed = profileName.trim();
    if (!trimmed || trimmed.length < 2) {
      setErrorInfo({ message: 'Please enter your name to continue.', category: 'input' });
      return;
    }
    clearError();
    setOnboardStep('ready');
  };

  const handleFinishOnboarding = async () => {
    if (!onCompleteOnboarding) return;
    const cleanPhone = extractIndianPhoneDigits(profilePhone);
    setSavingProfile(true);
    clearError();
    try {
      await onCompleteOnboarding({
        displayName: profileName.trim() || 'User',
        phone:
          user?.phoneNumber || (cleanPhone.length === 10 ? `+91${cleanPhone}` : undefined),
        authMethod,
      });
    } catch (err) {
      setErrorInfo({
        message: err instanceof Error ? err.message : 'Unable to save your profile right now.',
        rawMessage: err instanceof Error ? err.message : String(err),
        category: 'other',
      });
      setSavingProfile(false);
    }
  };

  const renderErrorBanner = (info: AuthErrorInfo) => {
    const showDiagnostics = Boolean(info.code || info.adminNote);
    const copyPayload = () => {
      const text = [
        `Category: ${info.category ? CATEGORY_LABELS[info.category] : 'Auth Error'}`,
        `Code: ${info.code || 'n/a'}`,
        `Message: ${info.rawMessage || info.message}`,
        `Project: ${firebaseConfig.projectId}`,
        `Host: ${info.hostname || getCurrentHostname()}`,
        info.adminNote ? `Admin Note: ${info.adminNote}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      void navigator.clipboard?.writeText(text).then(() => {
        setCopiedError(true);
        window.setTimeout(() => setCopiedError(false), 1800);
      });
    };

    return (
      <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-left space-y-2">
        <div className="flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
          <p className="text-xs font-medium text-rose-700 dark:text-rose-200 leading-relaxed">
            {info.message}
          </p>
        </div>

        {showDiagnostics && (
          <div className="rounded-lg border border-rose-500/20 bg-white/60 dark:bg-black/25 p-2.5 text-[11px] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-rose-800 dark:text-rose-300">
                {info.category ? CATEGORY_LABELS[info.category] : 'Error Details'}
              </span>
              <button
                type="button"
                onClick={copyPayload}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/10 cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                <span>{copiedError ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            {info.code && (
              <p className="font-mono text-[10.5px] text-rose-700 dark:text-rose-300 break-all">
                Code: <span className="font-bold">{info.code}</span>
              </p>
            )}
            {info.rawMessage && info.rawMessage !== info.message && (
              <p className="font-mono text-[10px] text-slate-600 dark:text-slate-300 break-words leading-snug">
                {info.rawMessage}
              </p>
            )}
            {info.hostname && info.category && ['domain', 'recaptcha', 'provider', 'billing', 'quota', 'region'].includes(info.category) && (
              <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 break-all">
                Host: {info.hostname} · Project: {firebaseConfig.projectId}
              </p>
            )}
            {info.adminNote && (
              <p className="text-[10.5px] text-amber-800 dark:text-amber-300 border-t border-rose-500/15 pt-1.5 leading-snug">
                <span className="font-bold">Admin note:</span> {info.adminNote}
              </p>
            )}
          </div>
        )}

        {info.suggestGmailFallback && mode === 'signin' && (
          <button
            type="button"
            disabled={busyProvider !== null}
            onClick={() => void handleGoogleLogin()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-900/15 dark:border-white/20 bg-white dark:bg-white/10 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-white/15 disabled:opacity-60 cursor-pointer"
          >
            <GoogleGlyph className="h-3.5 w-3.5" />
            <span>Continue with Gmail Instead</span>
          </button>
        )}
      </div>
    );
  };

  const firstName = (profileName.trim() || 'Friend').split(/\s+/)[0];
  const activeStepNumber =
    mode === 'signin'
      ? signinStep === 'methods'
        ? 1
        : 2
      : onboardStep === 'profile'
        ? 3
        : 4;

  // Sign-In Method Cards (Always shows all 3: Android Phone, iPhone, Gmail)
  const renderPhoneCard = (highlight: boolean) => (
    <div
      key="phone"
      className={`rounded-2xl p-3.5 text-left space-y-2.5 border transition-colors ${
        highlight
          ? 'border-lime-400/45 bg-lime-500/10'
          : 'border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-white/[0.04]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-lime-500/15 text-lime-700 dark:text-lime-300">
            <Smartphone className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
              Android Phone
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
              Sign in with SMS OTP
            </p>
          </div>
        </div>
        {highlight && (
          <span className="text-[10px] font-bold uppercase tracking-wider text-lime-700 dark:text-lime-300">
            This Device
          </span>
        )}
      </div>

      <div className="space-y-1">
        <div className="flex items-center rounded-xl border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-black/25 px-3 py-2 focus-within:border-lime-400/60">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300 pr-2 border-r border-slate-900/10 dark:border-white/15">
            +91
          </span>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={phoneDigits}
            onChange={(e) => {
              clearError();
              const val = e.target.value;
              setPhoneDigits(val.trim().startsWith('+') && !val.trim().startsWith('+91') ? val : extractIndianPhoneDigits(val));
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              if (pasted) {
                e.preventDefault();
                clearError();
                setPhoneDigits(
                  pasted.trim().startsWith('+') && !pasted.trim().startsWith('+91')
                    ? pasted.trim()
                    : extractIndianPhoneDigits(pasted)
                );
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && busyProvider === null && resendTimer === 0) {
                void handleSendPhoneOtp(false);
              }
            }}
            placeholder="Enter 10-digit mobile number"
            className="flex-1 bg-transparent pl-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
          />
        </div>
        {phoneDigits.replace(/\D/g, '').length === 10 && !phoneDigits.trim().startsWith('+') && (
          <p className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 pl-1">
            Will send SMS to <span className="font-semibold text-slate-700 dark:text-slate-200">+91{phoneDigits.replace(/\D/g, '')}</span>
          </p>
        )}
      </div>

      <button
        type="button"
        disabled={busyProvider !== null || resendTimer > 0}
        onClick={() => void handleSendPhoneOtp(false)}
        className="glass-btn-accent inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-[#0c1206] disabled:opacity-60 cursor-pointer"
      >
        {busyProvider === 'phone' ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Sending OTP…</span>
          </>
        ) : resendTimer > 0 ? (
          <>
            <Clock className="h-4 w-4" />
            <span>Wait 00:{String(resendTimer).padStart(2, '0')} before retry</span>
          </>
        ) : (
          <span>Send OTP via SMS</span>
        )}
      </button>
    </div>
  );

  const renderAppleCard = (highlight: boolean) => (
    <div
      key="apple"
      className={`rounded-2xl p-3 text-left border transition-colors ${
        highlight
          ? 'border-lime-400/45 bg-lime-500/10'
          : 'border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-white/[0.04]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/10 dark:bg-white/10 text-slate-900 dark:text-white">
            <AppleGlyph className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
              iPhone
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
              Auto-connect with Apple ID
            </p>
          </div>
        </div>
        {highlight && (
          <span className="text-[10px] font-bold uppercase tracking-wider text-lime-700 dark:text-lime-300">
            This Device
          </span>
        )}
      </div>

      <button
        type="button"
        disabled={busyProvider !== null}
        onClick={() => void handleAppleLogin()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-900/15 dark:border-white/20 bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-4 py-2.5 text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-60 cursor-pointer"
      >
        {busyProvider === 'apple' ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Connecting Apple ID…</span>
          </>
        ) : (
          <>
            <AppleGlyph className="h-4 w-4" />
            <span>Sign in with Apple</span>
          </>
        )}
      </button>
    </div>
  );

  const renderGmailCard = (highlight: boolean) => (
    <div
      key="gmail"
      className={`rounded-2xl p-3 text-left border transition-colors ${
        highlight
          ? 'border-lime-400/45 bg-lime-500/10'
          : 'border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-white/[0.04]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white dark:bg-white/10 border border-slate-900/10 dark:border-white/10">
            <GoogleGlyph className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
              Gmail
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
              Auto-fetches your Google name
            </p>
          </div>
        </div>
        {highlight && (
          <span className="text-[10px] font-bold uppercase tracking-wider text-lime-700 dark:text-lime-300">
            Fastest
          </span>
        )}
      </div>

      <button
        type="button"
        disabled={busyProvider !== null}
        onClick={() => void handleGoogleLogin()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-900/15 dark:border-white/20 bg-white/90 dark:bg-white/10 text-slate-900 dark:text-white px-4 py-2.5 text-sm font-semibold transition-all hover:bg-white dark:hover:bg-white/15 disabled:opacity-60 cursor-pointer"
      >
        {busyProvider === 'google' ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Connecting Gmail…</span>
          </>
        ) : (
          <>
            <GoogleGlyph className="h-4 w-4" />
            <span>Continue with Gmail</span>
          </>
        )}
      </button>
    </div>
  );

  // Fixed serial order on all devices: 1. Gmail -> 2. iPhone (Apple ID) -> 3. Android Phone (SMS OTP)
  const orderedCards = [
    renderGmailCard(true),
    renderAppleCard(false),
    renderPhoneCard(false),
  ];

  return (
    <div className="relative glass-canvas min-h-screen min-h-[100svh] min-h-[100dvh] w-full flex flex-col items-center justify-between px-4 pt-5 pb-[max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))] text-slate-900 dark:text-slate-100 overflow-x-hidden">
      {/* Unclipped container required so Firebase invisible reCAPTCHA challenges render properly on mobile */}
      <div ref={recaptchaContainerRef} className="fixed bottom-0 right-0 z-[120]" />

      <div className="w-full max-w-md flex items-center justify-between pt-1 pb-2 min-h-[32px]">
        {mode === 'signin' && signinStep === 'otp' ? (
          <button
            type="button"
            onClick={() => {
              clearError();
              setSigninStep('methods');
              setOtpDigits('');
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
        ) : mode === 'onboarding' && onboardStep === 'ready' ? (
          <button
            type="button"
            onClick={() => {
              clearError();
              setOnboardStep('profile');
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
        ) : (
          <span className="w-12" aria-hidden="true" />
        )}

        <StepDots activeStep={activeStepNumber} total={4} />

        {mode === 'onboarding' && onSwitchAccount ? (
          <button
            type="button"
            onClick={onSwitchAccount}
            className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-2 py-1 rounded-lg cursor-pointer"
          >
            Switch
          </button>
        ) : (
          <span className="w-12" aria-hidden="true" />
        )}
      </div>

      <div className="glass-panel max-w-md w-full rounded-3xl p-5 sm:p-6 space-y-4 my-auto view-enter">
        {/* STEP 1: 3-Way Simple Sign-In */}
        {mode === 'signin' && signinStep === 'methods' && (
          <>
            <div className="text-center space-y-2 pb-1">
              <ApnaAutoLogo size="xl" paceMix={paceMix} className="mx-auto" />
              <h1 className="flex justify-center pt-0.5">
                <span className="sr-only">APNA AUTO</span>
                <ApnaAutoWordmark className="h-5 sm:h-6 w-auto" />
              </h1>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Welcome to Apna Auto
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose how you want to sign in — simple &amp; fast
              </p>
            </div>

            {errorInfo && renderErrorBanner(errorInfo)}

            <div className="space-y-2.5">{orderedCards}</div>

            <PWAInstallButton variant="full" />

            <p className="text-center text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Your fleet records stay synced across devices and work offline too.
            </p>
          </>
        )}

        {/* STEP 2: Phone SMS OTP Verification */}
        {mode === 'signin' && signinStep === 'otp' && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-lime-400/35 bg-lime-500/15 text-lime-700 dark:text-lime-300">
              <Smartphone className="h-6 w-6" />
            </div>

            <div className="space-y-1">
              <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Verify Phone
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                We sent a {OTP_LENGTH}-digit SMS code to{' '}
                <span className="font-semibold font-mono text-slate-800 dark:text-slate-200">
                  {sentPhoneE164 || `+91 ${formatIndianPhoneDisplay(phoneDigits)}`}
                </span>
              </p>
            </div>

            {/* Hidden real input supports SMS auto-fill & hardware keyboard */}
            <input
              ref={otpInputRef}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={OTP_LENGTH}
              value={otpDigits}
              onChange={(e) => {
                clearError();
                setOtpDigits(e.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH));
              }}
              className="sr-only"
              aria-label="SMS OTP code"
            />

            <div
              onClick={() => otpInputRef.current?.focus()}
              className="flex items-center justify-center gap-2 py-1 cursor-text"
            >
              {Array.from({ length: OTP_LENGTH }).map((_, idx) => {
                const digit = otpDigits[idx] || '';
                const isActive = idx === otpDigits.length && otpDigits.length < OTP_LENGTH;
                return (
                  <div
                    key={idx}
                    className={`h-12 w-10 sm:w-11 rounded-xl border flex items-center justify-center text-lg font-extrabold font-mono transition-all ${
                      digit
                        ? 'border-lime-400/70 bg-lime-500/15 text-slate-900 dark:text-white shadow-[0_0_12px_var(--pace-accent-glow)]'
                        : isActive
                          ? 'border-lime-400 bg-white/80 dark:bg-white/10 text-lime-500'
                          : 'border-slate-900/15 dark:border-white/15 bg-white/50 dark:bg-white/[0.04] text-slate-400'
                    }`}
                  >
                    {digit || (isActive ? <span className="h-5 w-0.5 bg-lime-400 animate-pulse" /> : '')}
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5 px-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-mono">
                  {resendTimer > 0 ? (
                    <>
                      <Clock className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400" />
                      <span>Resend in 00:{String(resendTimer).padStart(2, '0')}</span>
                    </>
                  ) : (
                    <span>Didn&apos;t get the SMS?</span>
                  )}
                </span>
                <button
                  type="button"
                  disabled={resendTimer > 0 || busyProvider !== null}
                  onClick={() => void handleSendPhoneOtp(true)}
                  className="font-bold text-lime-700 dark:text-lime-300 hover:underline disabled:opacity-40 cursor-pointer"
                >
                  {resendTimer > 0 ? `Wait ${resendTimer}s` : 'Resend SMS'}
                </button>
              </div>
              {resendTimer > 0 && cooldownTotal > 0 && (
                <div className="h-1 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                  <div
                    className="h-full rounded-full bg-lime-400 transition-[width] duration-500 ease-linear"
                    style={{
                      width: `${Math.min(100, Math.max(0, (resendTimer / cooldownTotal) * 100))}%`,
                    }}
                  />
                </div>
              )}
            </div>

            {errorInfo && renderErrorBanner(errorInfo)}

            <button
              type="button"
              disabled={busyProvider !== null || otpDigits.length !== OTP_LENGTH}
              onClick={() => void handleVerifyOtp()}
              className="glass-btn-accent inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-[#0c1206] disabled:opacity-50 cursor-pointer"
            >
              {busyProvider === 'phone' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verifying…</span>
                </>
              ) : (
                <>
                  <span>Verify &amp; Continue</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            {/* Built-in touch numeric keypad matching reference */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleOtpPadDigit(d)}
                  className="h-11 rounded-xl border border-slate-900/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.05] text-base font-bold text-slate-900 dark:text-white active:scale-95 transition-transform cursor-pointer"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setOtpDigits('')}
                className="h-11 rounded-xl border border-slate-900/10 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] text-xs font-semibold text-slate-500 dark:text-slate-400 active:scale-95 transition-transform cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => handleOtpPadDigit('0')}
                className="h-11 rounded-xl border border-slate-900/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.05] text-base font-bold text-slate-900 dark:text-white active:scale-95 transition-transform cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleOtpBackspace}
                aria-label="Backspace"
                className="h-11 rounded-xl border border-slate-900/10 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-95 transition-transform cursor-pointer"
              >
                <Delete className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Confirm Profile / Enter Name (Strictly NO DP / NO Photo!) */}
        {mode === 'onboarding' && onboardStep === 'profile' && (
          <div className="space-y-4">
            <div className="text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-lime-400/35 bg-lime-500/15 text-lime-700 dark:text-lime-300">
                {authMethod === 'apple' ? (
                  <AppleGlyph className="h-5 w-5" />
                ) : authMethod === 'phone' ? (
                  <UserIcon className="h-5 w-5" />
                ) : (
                  <Mail className="h-5 w-5" />
                )}
              </div>

              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {authMethod === 'phone'
                  ? 'Tell Us Your Name'
                  : `Welcome, ${firstName}!`}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {authMethod === 'phone'
                  ? 'Just enter your name to finish setting up your account.'
                  : authMethod === 'apple'
                    ? `Signed in securely with Apple ID${user?.email ? ` (${user.email})` : ''}`
                    : `Connected via Gmail${user?.email ? `: ${user.email}` : ''}`}
              </p>
            </div>

            <div className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-lime-400/30 bg-lime-500/10 px-3 py-2 text-[11px] font-semibold text-lime-800 dark:text-lime-200">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>
                {authMethod === 'phone'
                  ? `Verified mobile: ${user?.phoneNumber || '+91'}`
                  : authMethod === 'apple'
                    ? 'Apple ID verified automatically'
                    : 'Google account verified automatically'}
              </span>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5 text-left">
                <label
                  htmlFor="onboard-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  {authMethod === 'phone' ? 'Your Name' : 'Full Name'}
                </label>
                <input
                  id="onboard-name"
                  type="text"
                  autoFocus={authMethod === 'phone'}
                  maxLength={60}
                  value={profileName}
                  onChange={(e) => {
                    clearError();
                    setProfileName(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmProfile();
                  }}
                  placeholder="Enter your name"
                  className="w-full rounded-xl border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/25 px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-lime-400"
                />
              </div>

              {authMethod !== 'phone' && user?.email && (
                <div className="space-y-1.5 text-left">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {authMethod === 'apple' ? 'Apple Email' : 'Gmail'}
                  </label>
                  <div className="w-full rounded-xl border border-slate-900/10 dark:border-white/10 bg-slate-900/5 dark:bg-white/[0.04] px-3.5 py-2.5 text-sm text-slate-600 dark:text-slate-300 truncate">
                    {user.email}
                  </div>
                </div>
              )}

              {authMethod !== 'phone' && (
                <div className="space-y-1.5 text-left">
                  <label
                    htmlFor="onboard-phone"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Mobile Number <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <div className="flex items-center rounded-xl border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/25 px-3 py-2.5 focus-within:border-lime-400">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300 pr-2 border-r border-slate-900/10 dark:border-white/15">
                      +91
                    </span>
                    <input
                      id="onboard-phone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={profilePhone}
                      onChange={(e) =>
                        setProfilePhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      placeholder="For alerts & contact"
                      className="flex-1 bg-transparent pl-2.5 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {errorInfo && renderErrorBanner(errorInfo)}

            <button
              type="button"
              onClick={handleConfirmProfile}
              className="glass-btn-accent inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-[#0c1206] cursor-pointer"
            >
              <span>
                {authMethod === 'phone' ? 'Continue' : 'Confirm & Continue'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* STEP 4: Setup Complete + Simple Step-by-Step Quick Guide */}
        {mode === 'onboarding' && onboardStep === 'ready' && (
          <div className="space-y-4">
            <div className="text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-lime-400/45 bg-lime-500/20 text-lime-700 dark:text-lime-300 shadow-[0_0_24px_var(--pace-accent-glow)]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Setup Complete!
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Welcome, <span className="font-bold text-slate-900 dark:text-white">{profileName.trim() || 'User'}</span>
              </p>
            </div>

            <div className="flex items-center gap-2.5 rounded-2xl border border-lime-400/30 bg-lime-500/10 px-3.5 py-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-lime-600 dark:text-lime-300" />
              <div className="min-w-0 text-left">
                <p className="text-[11px] font-semibold text-lime-800 dark:text-lime-200">
                  {authMethod === 'phone'
                    ? 'Verified with Mobile OTP'
                    : authMethod === 'apple'
                      ? 'Verified with Apple ID'
                      : 'Connected with Gmail'}
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
                  {authMethod === 'phone'
                    ? user?.phoneNumber || `+91 ${formatIndianPhoneDisplay(profilePhone)}`
                    : user?.email || profileName.trim()}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-left">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                Quick Start Guide
              </p>

              <div className="flex items-start gap-3 rounded-xl border border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-white/[0.04] p-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-lime-500/15 text-lime-700 dark:text-lime-300">
                  <LayoutDashboard className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    1. Open Dashboard
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Available sections stay at the top. Locked sections appear at the bottom.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-white/[0.04] p-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-lime-500/15 text-lime-700 dark:text-lime-300">
                  <FileCheck2 className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    2. View &amp; Track Records
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Check Maintenance, Due List, and mParivahan documents anytime.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-white/[0.04] p-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-lime-500/15 text-lime-700 dark:text-lime-300">
                  <WifiOff className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    3. Live Sync &amp; Offline Ready
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Everything updates automatically across devices when you are online.
                  </p>
                </div>
              </div>
            </div>

            {errorInfo && renderErrorBanner(errorInfo)}

            <button
              type="button"
              disabled={savingProfile}
              onClick={() => void handleFinishOnboarding()}
              className="glass-btn-accent inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-[#0c1206] disabled:opacity-60 cursor-pointer"
            >
              {savingProfile ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Opening Dashboard…</span>
                </>
              ) : (
                <>
                  <span>Let&apos;s Get Started</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        )}
      </div>

      <OfflineIndicator pendingSyncCount={offlinePendingCount} syncing={syncingOutbox} />
    </div>
  );
}
