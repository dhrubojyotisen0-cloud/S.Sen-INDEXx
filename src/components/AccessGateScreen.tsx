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
import { ApnaAutoWordmark } from './ApnaAutoBrand';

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
  onSignOut,
}: AccessGateScreenProps) {
  const [fallbackStartMs] = useState(() => Date.now());
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (status !== 'pending' || needsReRequest) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [status, needsReRequest]);

  // Use server-persisted request timestamp when available; fall back to a stable mount timestamp so timer always ticks down.
  const startMs = requestedAtMs && requestedAtMs > 0 ? requestedAtMs : fallbackStartMs;
  const deadlineMs = startMs + APPROVAL_WINDOW_MS;
  const remainingMs = Math.max(0, deadlineMs - nowMs);
  const elapsedPct = Math.min(
    100,
    Math.max(0, ((APPROVAL_WINDOW_MS - remainingMs) / APPROVAL_WINDOW_MS) * 100)
  );
  const timer = formatCountdown(remainingMs);
  const isExpired = remainingMs === 0;

  return (
    <div className="relative glass-canvas min-h-screen min-h-[100svh] min-h-[100dvh] w-full flex flex-col items-center justify-between bg-[#0b0e08] px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))] text-white overflow-x-hidden">
      {/* Top Step Dots (Step 3 of 3 for pending approval) */}
      <div className="w-full max-w-md flex items-center justify-center min-h-[36px]">
        {status === 'pending' && (
          <div className="flex items-center gap-1.5" aria-label="Step 3 of 3">
            <span className="h-1.5 w-1.5 rounded-full bg-white/30" />
            <span className="h-1.5 w-1.5 rounded-full bg-white/30" />
            <span className="h-1.5 w-6 rounded-full bg-[#a3e635]" />
          </div>
        )}
      </div>

      {/* Main Clean Centered Card */}
      <div className="glass-panel max-w-md w-full rounded-3xl p-6 sm:p-7 space-y-5 text-center my-auto border border-white/10 bg-[#12160d]/90 shadow-[0_24px_60px_-18px_rgba(0,0,0,0.85)] view-enter">
        <div className="flex flex-col items-center py-0.5">
          <ApnaAutoWordmark onDark className="h-6 w-auto" />
        </div>

        {status === 'pending' ? (
          <>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-300 shadow-[0_0_28px_rgba(245,158,11,0.25)]">
              <Clock className="h-7 w-7" />
            </div>

            <div className="space-y-2">
              <h1 className="text-xl sm:text-[1.4rem] font-extrabold tracking-tight text-white">
                {needsReRequest ? 'Approval Required' : 'Please Wait for Admin Approval'}
              </h1>
              <p className="text-xs sm:text-[13px] text-[#b9c2aa] leading-relaxed">
                {needsReRequest
                  ? 'Your account needs fresh Admin approval before entering Apna360.'
                  : 'Admin has 24 hours to approve your access. This app opens automatically once approved.'}
              </p>
            </div>

            {needsReRequest ? (
              onRequestApproval ? (
                <button
                  type="button"
                  disabled={requestingApproval}
                  onClick={onRequestApproval}
                  className="glass-btn-accent inline-flex w-full h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-[#0c1206] transition-all cursor-pointer disabled:opacity-60"
                >
                  {requestingApproval ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>{requestingApproval ? 'Sending Request…' : 'Request Approval Again'}</span>
                </button>
              ) : null
            ) : (
              /* Auto-started 24-Hour Live Countdown Timer */
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 space-y-3">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-amber-400 animate-pulse"
                    />
                    <span>{isExpired ? 'Pending Review' : 'Approval Timer'}</span>
                  </span>
                  <span>24 Hours</span>
                </div>

                {isExpired ? (
                  <p className="text-sm font-bold text-amber-200 py-2">
                    24 hours completed — still waiting for Admin review
                  </p>
                ) : (
                  <div className="flex items-center justify-center gap-2 font-mono">
                    <div className="min-w-[64px] rounded-xl border border-amber-400/25 bg-black/45 py-2.5">
                      <div className="text-2xl sm:text-[1.75rem] font-extrabold text-white leading-none tabular-nums">
                        {timer.h}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#9aa38c] mt-1">
                        Hrs
                      </div>
                    </div>
                    <span className="text-xl font-extrabold text-amber-400">:</span>
                    <div className="min-w-[64px] rounded-xl border border-amber-400/25 bg-black/45 py-2.5">
                      <div className="text-2xl sm:text-[1.75rem] font-extrabold text-white leading-none tabular-nums">
                        {timer.m}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#9aa38c] mt-1">
                        Min
                      </div>
                    </div>
                    <span className="text-xl font-extrabold text-amber-400">:</span>
                    <div className="min-w-[64px] rounded-xl border border-amber-400/25 bg-black/45 py-2.5">
                      <div className="text-2xl sm:text-[1.75rem] font-extrabold text-white leading-none tabular-nums">
                        {timer.s}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#9aa38c] mt-1">
                        Sec
                      </div>
                    </div>
                  </div>
                )}

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-[#a3e635] transition-all duration-700"
                    style={{ width: `${Math.max(4, elapsedPct)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-left flex items-center gap-2.5">
              <UserCheck className="h-4 w-4 shrink-0 text-[#a3e635]" />
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8c957d]">
                  Selected Account
                </p>
                <p className="text-xs font-bold text-white truncate">
                  {contactLabel || userName}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#9aa38c]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#a3e635] shrink-0" />
              <span>Unlocks automatically after Admin approves</span>
            </div>
          </>
        ) : (
          /* Blocked Users See App Under Maintenance (NO timer, NO block mention) */
          <>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/15 text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.22)]">
              <Wrench className="h-7 w-7" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-white">
                App Under Maintenance
              </h1>
              <p className="text-xs text-[#b9c2aa] leading-relaxed">
                We&apos;re currently fixing a temporary system issue and updating{' '}
                <span className="font-bold text-white">Apna360</span>. The app is temporarily closed during this maintenance period.
              </p>
            </div>

            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2">
              <div className="inline-flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0"
                />
                <span>Maintenance Period Active</span>
              </div>
              <p className="text-[11px] text-[#c3ccb2] leading-relaxed">
                Services are temporarily unavailable right now. Please check back later once maintenance is complete.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-left">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8c957d]">
                Account
              </p>
              <p className="text-xs font-bold text-white truncate mt-0.5">
                {contactLabel || userName}
              </p>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex w-full h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 text-sm font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out / Switch Account</span>
        </button>
      </div>

      <div className="h-4" aria-hidden="true" />
    </div>
  );
}
