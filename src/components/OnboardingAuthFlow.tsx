import { useEffect, useState } from 'react';
import { signInWithPopup, type User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  LayoutDashboard,
  Loader2,
  Mail,
  ShieldCheck,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { appleProvider, auth, googleProvider, type AuthMethod } from '../firebase';
import {
  isUiSoundMuted,
  playSlideChime,
  playSoftTap,
  playSuccessChime,
  setUiSoundMuted,
  unlockUiAudio,
} from '../utils/uiSounds';
import { ApnaAutoWordmark } from './ApnaAutoBrand';
import { ModuleLogo, type ModuleLogoVariant } from './ModuleLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

interface AuthErrorInfo {
  message: string;
  code?: string;
  suggestGmailFallback?: boolean;
}

const ENTRANCE_MODULES: { variant: ModuleLogoVariant; label: string }[] = [
  { variant: 'rev', label: 'Income' },
  { variant: 'vehicle', label: 'Vehicle' },
  { variant: 'mt', label: 'Service' },
  { variant: 'docs', label: 'Papers' },
];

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

function parseFirebaseAuthError(err: unknown, provider: AuthMethod): AuthErrorInfo | null {
  const fbErr = err as { code?: string; message?: string } | null;
  const code = typeof fbErr?.code === 'string' ? fbErr.code : '';
  const rawMessage =
    typeof fbErr?.message === 'string'
      ? fbErr.message
      : err instanceof Error
        ? err.message
        : String(err ?? '');

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return null;
  }

  if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
    return {
      code,
      message:
        provider === 'apple'
          ? 'Apple Sign-In is temporarily unavailable right now. Please continue with Gmail.'
          : 'This sign-in option is temporarily unavailable. Please try again shortly.',
      suggestGmailFallback: provider === 'apple',
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      message: 'Network error. Please check your internet connection and try again.',
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      code,
      message: 'Pop-up was blocked by your browser. Please allow pop-ups and try again.',
    };
  }

  return {
    code: code || undefined,
    message: rawMessage || 'Sign-in failed. Please try again.',
    suggestGmailFallback: provider === 'apple',
  };
}

function StepDots({ activeStep, total = 4 }: { activeStep: number; total?: number }) {
  return (
    <div
      className="flex items-center justify-center gap-1.5"
      aria-label={`Step ${activeStep} of ${total}`}
    >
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
                  ? 'w-3 bg-[#10b981]/60'
                  : 'w-2 bg-white/15'
            }`}
          />
        );
      })}
    </div>
  );
}

interface OnboardingAuthFlowProps {
  mode: 'signin' | 'onboarding';
  paceMix?: number;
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
  paceMix = 0,
  offlinePendingCount,
  syncingOutbox,
  user,
  authMethod = 'google',
  onAuthStarted,
  onCompleteOnboarding,
  onSwitchAccount,
}: OnboardingAuthFlowProps) {
  // Sign-in 2-step flow: Step 1 = Get Started ('welcome'), Step 2 = Minimal Logo + Name + Gmail/Apple ('login')
  const [signinStep, setSigninStep] = useState<'welcome' | 'login'>('welcome');
  const [busyProvider, setBusyProvider] = useState<AuthMethod | null>(null);
  const [errorInfo, setErrorInfo] = useState<AuthErrorInfo | null>(null);
  const [muted, setMuted] = useState<boolean>(() => isUiSoundMuted());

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

  const toggleSound = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    setUiSoundMuted(nextMuted);
    if (!nextMuted) {
      unlockUiAudio();
      playSoftTap();
    }
  };

  const handleGetStarted = () => {
    playSlideChime();
    setErrorInfo(null);
    setSigninStep('login');
  };

  const handleBackToWelcome = () => {
    playSoftTap();
    setErrorInfo(null);
    setSigninStep('welcome');
  };

  const handleGoogleLogin = async () => {
    playSoftTap();
    setErrorInfo(null);
    setBusyProvider('google');
    onAuthStarted?.();
    try {
      await signInWithPopup(auth, googleProvider);
      playSuccessChime();
    } catch (err) {
      const parsed = parseFirebaseAuthError(err, 'google');
      if (parsed) setErrorInfo(parsed);
    } finally {
      setBusyProvider(null);
    }
  };

  const handleAppleLogin = async () => {
    playSoftTap();
    setErrorInfo(null);
    setBusyProvider('apple');
    onAuthStarted?.();
    try {
      await signInWithPopup(auth, appleProvider);
      playSuccessChime();
    } catch (err) {
      const parsed = parseFirebaseAuthError(err, 'apple');
      if (parsed) setErrorInfo(parsed);
    } finally {
      setBusyProvider(null);
    }
  };

  const handleConfirmProfile = () => {
    const trimmed = profileName.trim();
    if (!trimmed || trimmed.length < 2) {
      setErrorInfo({ message: 'Please enter your name to continue.' });
      return;
    }
    playSlideChime();
    setErrorInfo(null);
    setOnboardStep('ready');
  };

  const handleFinishOnboarding = async () => {
    if (!onCompleteOnboarding) return;
    const cleanPhone = profilePhone.replace(/\D/g, '').slice(-10);
    playSuccessChime();
    setSavingProfile(true);
    setErrorInfo(null);
    try {
      await onCompleteOnboarding({
        displayName: profileName.trim() || 'User',
        phone: user?.phoneNumber || (cleanPhone.length === 10 ? `+91${cleanPhone}` : undefined),
        authMethod,
      });
    } catch (err) {
      setErrorInfo({
        message: err instanceof Error ? err.message : 'Unable to save your profile right now.',
      });
      setSavingProfile(false);
    }
  };

  const firstName = (profileName.trim() || 'Friend').split(/\s+/)[0];
  const activeStepNumber =
    mode === 'signin'
      ? signinStep === 'welcome'
        ? 1
        : 2
      : onboardStep === 'profile'
        ? 3
        : 4;

  const renderErrorBanner = (info: AuthErrorInfo) => (
    <div className="rounded-2xl border border-[#ef4444]/40 bg-[#dc2626]/15 p-3 text-left space-y-2 text-rose-100">
      <div className="flex items-start gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#f87171]" />
        <p className="text-xs font-medium leading-relaxed">{info.message}</p>
      </div>
      {info.suggestGmailFallback && mode === 'signin' && (
        <button
          type="button"
          disabled={busyProvider !== null}
          onClick={() => void handleGoogleLogin()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
        >
          <GoogleGlyph className="h-3.5 w-3.5" />
          <span>Continue with Gmail Instead</span>
        </button>
      )}
    </div>
  );

  // ---------------------------------------------------------------------------
  // SCREEN 1: GET STARTED — dynamically uses live pace theme & official ModuleLogos
  // ---------------------------------------------------------------------------
  if (mode === 'signin' && signinStep === 'welcome') {
    return (
      <div className="relative glass-canvas min-h-screen min-h-[100svh] min-h-[100dvh] w-full flex flex-col justify-between bg-[#0b0e08] text-white overflow-hidden px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))]">
        {/* Top bar: step indicator + sound toggle */}
        <div className="relative z-10 w-full max-w-md mx-auto flex items-center justify-between min-h-[44px]">
          <StepDots activeStep={1} total={4} />
          <button
            type="button"
            onClick={toggleSound}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-white/85 hover:bg-white/10 cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {/* Main editorial content */}
        <main className="relative z-10 w-full max-w-md mx-auto flex-1 flex flex-col justify-between gap-6 py-4 view-enter">
          <div className="space-y-4">
            {/* Unified black-box 'A' + PNA360 brand lockup (no duplicate left logo) */}
            <div className="space-y-2">
              <h2 className="sr-only">Apna360</h2>
              <div className="py-1.5 flex items-center">
                <ApnaAutoWordmark onDark className="h-6 sm:h-7 w-auto" />
              </div>
              <p className="text-[11px] font-semibold pace-pct-label tracking-wide">
                Fleet &amp; Accounts
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <h1 className="text-[2.15rem] sm:text-[2.5rem] leading-[1.08] font-extrabold tracking-tight text-white">
                Manage Your Fleet{' '}
                <span className="bg-gradient-to-r from-[var(--pace-bar-to)] to-[var(--pace-bar-from)] bg-clip-text text-transparent">
                  Effortlessly
                </span>
                <span className="inline-block ml-1.5 h-2.5 w-2.5 rounded-full bg-[#ef4444] align-baseline" />
              </h1>
              <p className="text-[15px] leading-relaxed text-[#c3ccb2] max-w-sm">
                Everything from your dashboard synced live in one place.
              </p>
            </div>
          </div>

          {/* Compact Live Theme-Synced Strip using official ModuleLogo icons */}
          <div className="glass-hero rounded-2xl px-3.5 py-3 flex items-center justify-between gap-3 my-auto select-none">
            <div className="flex items-center gap-2 shrink-0">
              <span className="h-2 w-2 rounded-full bg-[#4ade80] live-dot-blink" aria-hidden="true" />
              <span className="text-[11px] font-semibold text-white/80">Live Sync</span>
            </div>

            <div className="flex items-center gap-2.5">
              {ENTRANCE_MODULES.map((item) => (
                <div
                  key={item.variant}
                  className="flex flex-col items-center gap-1"
                  title={item.label}
                >
                  <ModuleLogo variant={item.variant} size="xs" paceMix={paceMix} />
                  <span className="text-[10px] font-medium text-white/75 leading-none">
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom CTA */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGetStarted}
              className="glass-btn-accent inline-flex w-full h-14 items-center justify-center gap-2 rounded-2xl text-base font-extrabold cursor-pointer"
            >
              <span>Get Started</span>
              <ArrowRight className="h-5 w-5" />
            </button>

            <PWAInstallButton variant="full" />
          </div>
        </main>

        <OfflineIndicator pendingSyncCount={offlinePendingCount} syncing={syncingOutbox} />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // SCREEN 2: ULTRA-CLEAN SIGN-IN (ONLY App Logo, App Name, Gmail & Apple)
  // ---------------------------------------------------------------------------
  if (mode === 'signin' && signinStep === 'login') {
    return (
      <div className="relative min-h-screen min-h-[100svh] min-h-[100dvh] w-full flex flex-col justify-between bg-[#0b0e08] text-white overflow-hidden px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))]">
        {/* Top bar */}
        <div className="relative z-10 w-full max-w-md mx-auto flex items-center justify-between min-h-[44px]">
          <button
            type="button"
            onClick={handleBackToWelcome}
            className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white/85 hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
          <StepDots activeStep={2} total={4} />
          <button
            type="button"
            onClick={toggleSound}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-white hover:bg-white/10 cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {/* Center: ONLY App Logo + App Name */}
        <main className="relative z-10 w-full max-w-md mx-auto flex-1 flex flex-col items-center justify-between py-6 view-enter">
          <div className="flex-1 flex flex-col items-center justify-center gap-5 text-center">
            <div className="float-emblem relative flex items-center justify-center">
              <div className="absolute h-44 w-44 rounded-full bg-[radial-gradient(circle,rgba(163,230,53,0.22)_0%,rgba(220,38,38,0.14)_60%,transparent_78%)] blur-xl" />
              <img
                src="/aa-mark.png?v=4"
                alt="Apna360"
                draggable={false}
                className="relative h-32 w-32 object-contain drop-shadow-[0_18px_36px_rgba(0,0,0,0.8)] select-none"
              />
            </div>

            <h1 className="flex justify-center">
              <span className="sr-only">Apna360</span>
              <ApnaAutoWordmark onDark className="h-8 sm:h-9 w-auto" />
            </h1>
          </div>

          {/* Bottom: ONLY Apple & Gmail Connecting Buttons */}
          <div className="w-full space-y-3">
            {errorInfo && renderErrorBanner(errorInfo)}

            <button
              type="button"
              disabled={busyProvider !== null}
              onClick={() => void handleAppleLogin()}
              className="inline-flex w-full h-14 items-center justify-center gap-2.5 rounded-full border border-white/20 bg-white/[0.08] hover:bg-white/[0.14] text-white text-[15px] font-semibold disabled:opacity-60 cursor-pointer"
            >
              {busyProvider === 'apple' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Connecting iPhone / Apple ID…</span>
                </>
              ) : (
                <>
                  <AppleGlyph className="h-4 w-4" />
                  <span>Continue with Apple</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={busyProvider !== null}
              onClick={() => void handleGoogleLogin()}
              className="inline-flex w-full h-14 items-center justify-center gap-2.5 rounded-full bg-white hover:bg-[#f3f6ec] text-[#0b0e08] text-[15px] font-bold shadow-[0_14px_30px_-10px_rgba(0,0,0,0.65)] disabled:opacity-60 cursor-pointer"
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
        </main>

        <OfflineIndicator pendingSyncCount={offlinePendingCount} syncing={syncingOutbox} />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // STEPS 3 & 4: POST-SIGN-IN ONBOARDING (Confirm Name + Quick Start Guide)
  // ---------------------------------------------------------------------------
  return (
    <div className="relative min-h-screen min-h-[100svh] min-h-[100dvh] w-full flex flex-col items-center justify-between px-4 pt-5 pb-[max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))] bg-[#0b0e08] text-white overflow-x-hidden">
      <div className="w-full max-w-md flex items-center justify-between pt-1 pb-2 min-h-[44px]">
        {onboardStep === 'ready' ? (
          <button
            type="button"
            onClick={() => {
              playSoftTap();
              setErrorInfo(null);
              setOnboardStep('profile');
            }}
            className="inline-flex h-11 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-white/80 hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
        ) : (
          <span className="w-12" aria-hidden="true" />
        )}

        <StepDots activeStep={activeStepNumber} total={4} />

        {onSwitchAccount ? (
          <button
            type="button"
            onClick={() => {
              playSoftTap();
              onSwitchAccount();
            }}
            className="h-11 text-xs font-semibold text-[#8c957d] hover:text-white px-2 rounded-lg cursor-pointer"
          >
            Switch
          </button>
        ) : (
          <span className="w-12" aria-hidden="true" />
        )}
      </div>

      <div className="glass-panel max-w-md w-full rounded-3xl p-5 sm:p-6 space-y-4 my-auto view-enter">
        {onboardStep === 'profile' && (
          <div className="space-y-4">
            <div className="text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#a3e635]/35 bg-[#10b981]/15 text-[#a3e635]">
                {authMethod === 'apple' ? (
                  <AppleGlyph className="h-5 w-5" />
                ) : (
                  <Mail className="h-5 w-5" />
                )}
              </div>

              <h1 className="text-xl font-extrabold text-white">
                Welcome, {firstName}!
              </h1>
              <p className="text-xs text-[#8c957d]">
                {authMethod === 'apple'
                  ? `Signed in securely with Apple ID${user?.email ? ` (${user.email})` : ''}`
                  : `Connected via Gmail${user?.email ? `: ${user.email}` : ''}`}
              </p>
            </div>

            <div className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#a3e635]/28 bg-[#10b981]/12 px-3 py-2 text-[11px] font-semibold text-[#bef264]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>
                {authMethod === 'apple'
                  ? 'Apple ID verified automatically'
                  : 'Google account verified automatically'}
              </span>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5 text-left">
                <label
                  htmlFor="onboard-name"
                  className="block text-xs font-semibold text-[#dce3ce]"
                >
                  Full Name
                </label>
                <input
                  id="onboard-name"
                  type="text"
                  maxLength={60}
                  value={profileName}
                  onChange={(e) => {
                    setErrorInfo(null);
                    setProfileName(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmProfile();
                  }}
                  placeholder="Enter your name"
                  className="w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 text-sm font-medium text-white placeholder:text-[#666e59] outline-none focus:border-[#a3e635]"
                />
              </div>

              {user?.email && (
                <div className="space-y-1.5 text-left">
                  <label className="block text-xs font-semibold text-[#dce3ce]">
                    {authMethod === 'apple' ? 'Apple Email' : 'Gmail'}
                  </label>
                  <div className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-[#c3ccb2] truncate">
                    {user.email}
                  </div>
                </div>
              )}

              <div className="space-y-1.5 text-left">
                <label
                  htmlFor="onboard-phone"
                  className="block text-xs font-semibold text-[#dce3ce]"
                >
                  Mobile Number <span className="font-normal text-[#8c957d]">(Optional)</span>
                </label>
                <div className="flex items-center rounded-xl border border-white/15 bg-black/35 px-3 py-2.5 focus-within:border-[#a3e635]">
                  <span className="text-xs font-bold text-[#c3ccb2] pr-2 border-r border-white/15">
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
                    className="flex-1 bg-transparent pl-2.5 text-sm font-medium text-white placeholder:text-[#666e59] outline-none"
                  />
                </div>
              </div>
            </div>

            {errorInfo && renderErrorBanner(errorInfo)}

            <button
              type="button"
              onClick={handleConfirmProfile}
              className="glass-btn-accent inline-flex w-full h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold cursor-pointer"
            >
              <span>Confirm &amp; Continue</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {onboardStep === 'ready' && (
          <div className="space-y-4">
            <div className="text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#a3e635]/40 bg-[#10b981]/18 text-[#a3e635]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-extrabold text-white">Setup Complete!</h1>
              <p className="text-xs text-[#8c957d]">
                Welcome, <span className="font-bold text-white">{profileName.trim() || 'User'}</span>
              </p>
            </div>

            <div className="flex items-center gap-2.5 rounded-2xl border border-[#a3e635]/28 bg-[#10b981]/12 px-3.5 py-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#a3e635]" />
              <div className="min-w-0 text-left">
                <p className="text-[11px] font-semibold text-[#bef264]">
                  {authMethod === 'apple' ? 'Verified with Apple ID' : 'Connected with Gmail'}
                </p>
                <p className="text-xs text-[#dce3ce] truncate">
                  {user?.email || profileName.trim()}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-left">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#8c957d] px-1">
                Quick Start Guide
              </p>

              <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#10b981]/15 text-[#a3e635]">
                  <LayoutDashboard className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-white">1. Open Dashboard</p>
                  <p className="text-[11px] text-[#8c957d] leading-relaxed">
                    Available sections stay at the top. Locked sections appear at the bottom.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#dc2626]/18 text-[#f87171]">
                  <FileCheck2 className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-white">2. View &amp; Track Records</p>
                  <p className="text-[11px] text-[#8c957d] leading-relaxed">
                    Check Maintenance, Due List, and mParivahan documents anytime.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#10b981]/15 text-[#10b981]">
                  <WifiOff className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-white">3. Live Sync &amp; Offline Ready</p>
                  <p className="text-[11px] text-[#8c957d] leading-relaxed">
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
              className="glass-btn-accent inline-flex w-full h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold disabled:opacity-60 cursor-pointer"
            >
              {savingProfile ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Opening Dashboard…</span>
                </>
              ) : (
                <>
                  <span>Open Dashboard</span>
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
