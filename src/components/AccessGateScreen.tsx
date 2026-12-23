import { useEffect, useState } from 'react';
import {
  Clock,
  Loader2,
  LogOut,
  Send,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { AccountApprovalStatus } from '../types/fleet';
import { ApnaAutoLogo, ApnaAutoWordmark } from './ApnaAutoBrand';

const APPROVAL_WINDOW_MS = 24 * 60 * 60 * 1000; // 24-hour countdown

function formatCountdown(remainingMs: number): { h: string; m: string; s: string } {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return {
    h: String(h).padStart(2, '0'),
    m: String(m).padStart(2, '0'),
    s: String(s).padStart(2, '0'),
  };
}

interface AccessGateScreenProps {
  status: Exclude<AccountApprovalStatus, 'approved'>;
  userName: string;
  contactLabel: string;
  requestedAtMs?: number | null;
  needsReRequest?: boolean;
  requestingApproval?: boolean;
  onRequestApproval?: () => void;
  paceMix: number;
  onSignOut: () => void;
}

export function AccessGateScreen({
  status,
  userName,
  contactLabel,
  requestedAtMs,
  needsReRequest = false,
  requestingApproval = false,
  onRequestApproval,
  paceMix,
  onSignOut,
}: AccessGateScreenProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (status !== 'pending' || needsReRequest) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [status, needsReRequest]);

  const startMs = requestedAtMs && requestedAtMs > 0 ? requestedAtMs : nowMs;
  const deadlineMs = startMs + APPROVAL_WINDOW_MS;
  const remainingMs = Math.max(0, deadlineMs - nowMs);
  const progressPct = Math.min(
    100,
    Math.max(0, ((APPROVAL_WINDOW_MS - remainingMs) / APPROVAL_WINDOW_MS) * 100)
  );
  const timer = formatCountdown(remainingMs);
  const isExpired = remainingMs === 0;

  return (
    <div className="relative glass-canvas min-h-screen min-h-[100svh] min-h-[100dvh] w-full flex flex-col items-center justify-center px-4 py-8 text-slate-900 dark:text-slate-100 overflow-x-hidden">
      <div className="glass-panel max-w-md w-full rounded-3xl p-6 sm:p-7 space-y-5 text-center view-enter">
        <div className="flex flex-col items-center gap-2">
          <ApnaAutoLogo size="md" paceMix={paceMix} />
          <ApnaAutoWordmark className="h-4.5 w-auto" />
        </div>

        {status === 'pending' ? (
          <>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-600 dark:text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.22)]">
              <Clock className="h-7 w-7" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {needsReRequest ? 'Approval Required' : 'Waiting for Admin Approval'}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {needsReRequest ? (
                  <>
                    Hello <span className="font-bold text-slate-900 dark:text-white">{userName}</span>, your account has been removed from <span className="font-bold text-slate-900 dark:text-white">APNA AUTO</span>. You need fresh Admin approval before entering the app again.
                  </>
                ) : (
                  <>
                    Hello <span className="font-bold text-slate-900 dark:text-white">{userName}</span>, your request has been sent to the Admin. You will get access as soon as your account role is approved.
                  </>
                )}
              </p>
            </div>

            {needsReRequest ? (
              onRequestApproval ? (
                <button
                  type="button"
                  disabled={requestingApproval}
                  onClick={onRequestApproval}
                  className="glass-btn-accent inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-[#0c1206] transition-all cursor-pointer disabled:opacity-60"
                >
                  {requestingApproval ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>{requestingApproval ? 'Sending Request...' : 'Request Approval Again'}</span>
                </button>
              ) : null
            ) : (
              /* Live 24-Hour Countdown Timer */
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 space-y-3">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  <span>Approval Window</span>
                  <span>{isExpired ? 'Pending Review' : '24 Hours'}</span>
                </div>

                {isExpired ? (
                  <p className="text-sm font-bold text-amber-800 dark:text-amber-200 py-1">
                    Still waiting for Admin review
                  </p>
                ) : (
                  <div className="flex items-center justify-center gap-2 font-mono">
                    <div className="min-w-[58px] rounded-xl border border-amber-400/25 bg-white/75 dark:bg-black/30 py-2">
                      <div className="text-2xl font-extrabold text-slate-900 dark:text-white leading-none">
                        {timer.h}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-1">
                        Hrs
                      </div>
                    </div>
                    <span className="text-lg font-extrabold text-amber-500">:</span>
                    <div className="min-w-[58px] rounded-xl border border-amber-400/25 bg-white/75 dark:bg-black/30 py-2">
                      <div className="text-2xl font-extrabold text-slate-900 dark:text-white leading-none">
                        {timer.m}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-1">
                        Min
                      </div>
                    </div>
                    <span className="text-lg font-extrabold text-amber-500">:</span>
                    <div className="min-w-[58px] rounded-xl border border-amber-400/25 bg-white/75 dark:bg-black/30 py-2">
                      <div className="text-2xl font-extrabold text-slate-900 dark:text-white leading-none">
                        {timer.s}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-1">
                        Sec
                      </div>
                    </div>
                  </div>
                )}

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-all duration-700"
                    style={{ width: `${Math.max(4, progressPct)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-white/[0.04] px-3.5 py-2.5 text-left flex items-center gap-2.5">
              <UserCheck className="h-4 w-4 shrink-0 text-lime-600 dark:text-lime-300" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Signed in as
                </p>
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {contactLabel || userName}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-lime-600 dark:text-lime-300 shrink-0" />
              <span>This screen unlocks automatically after Admin approval.</span>
            </div>
          </>
        ) : (
          /* Blocked Users See App Under Maintenance (NO timer, NO block mention) */
          <>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.22)]">
              <Wrench className="h-7 w-7" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                App Under Maintenance
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                We&apos;re currently fixing a temporary system issue and updating <span className="font-bold text-slate-900 dark:text-white">APNA AUTO</span>. The app is temporarily closed during this maintenance period.
              </p>
            </div>

            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2">
              <div className="inline-flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0"
                />
                <span>Maintenance Period Active</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Services are temporarily unavailable right now. Please check back later once maintenance is complete.
              </p>
            </div>

            <div className="rounded-xl border border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-white/[0.04] px-3.5 py-2.5 text-left">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Account
              </p>
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate mt-0.5">
                {contactLabel || userName}
              </p>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-900/15 dark:border-white/15 bg-white/70 dark:bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out / Switch Account</span>
        </button>
      </div>
    </div>
  );
}
