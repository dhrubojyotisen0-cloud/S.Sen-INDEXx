import { useEffect, useState } from 'react';
import {
  Loader2,
  LogOut,
  Send,
  Wrench,
} from 'lucide-react';
import type { AccountApprovalStatus } from '../types/fleet';
import { ApnaAutoWordmark } from './ApnaAutoBrand';

const APPROVAL_WINDOW_MS = 24 * 60 * 60 * 1000; // 24-hour countdown

function formatCountdown(remainingMs: number): {
  h: string;
  m: string;
  s: string;
  ms: string;
} {
  const safeMs = Math.max(0, Math.floor(remainingMs));
  const h = Math.floor(safeMs / 3_600_000);
  const m = Math.floor((safeMs % 3_600_000) / 60_000);
  const s = Math.floor((safeMs % 60_000) / 1000);
  const ms = safeMs % 1000;
  return {
    h: String(h).padStart(2, '0'),
    m: String(m).padStart(2, '0'),
    s: String(s).padStart(2, '0'),
    ms: String(ms).padStart(3, '0'),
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
    const t = window.setInterval(() => setNowMs(Date.now()), 47);
    return () => window.clearInterval(t);
  }, [status, needsReRequest]);

  // Use server-persisted request timestamp when available; fall back to mount timestamp so timer always ticks live.
  const startMs = requestedAtMs && requestedAtMs > 0 ? requestedAtMs : fallbackStartMs;
  const remainingMs = Math.max(0, startMs + APPROVAL_WINDOW_MS - nowMs);
  const timer = formatCountdown(remainingMs);
  const isExpired = remainingMs === 0;

  return (
    <div className="relative glass-canvas min-h-screen min-h-[100svh] min-h-[100dvh] w-full flex flex-col items-center justify-center bg-[#0b0e08] px-5 py-8 text-white overflow-x-hidden">
      <div className="glass-panel max-w-md w-full rounded-3xl p-6 sm:p-8 space-y-6 text-center border border-white/10 bg-[#12160d]/90 shadow-[0_24px_60px_-18px_rgba(0,0,0,0.85)] view-enter">
        <div className="flex flex-col items-center">
          <ApnaAutoWordmark onDark className="h-6 sm:h-7 w-auto" />
        </div>

        {status === 'pending' ? (
          <>
            {needsReRequest ? (
              <div className="space-y-4">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                  Please wait for Admin approval
                </h1>
                {onRequestApproval ? (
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
                    <span>{requestingApproval ? 'Sending…' : 'Send Request Again'}</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-5">
                {/* Top: Minimal 24-Hour Live Timer (Hours : Minutes : Seconds : Milliseconds) */}
                {isExpired ? (
                  <div className="font-mono text-2xl sm:text-3xl font-extrabold text-amber-300 tabular-nums py-2">
                    00 : 00 : 00 . 000
                  </div>
                ) : (
                  <div
                    className="grid grid-cols-4 gap-2 font-mono"
                    aria-label={`Remaining time ${timer.h} hours ${timer.m} minutes ${timer.s} seconds ${timer.ms} milliseconds`}
                  >
                    <div className="rounded-2xl border border-amber-400/30 bg-black/50 py-3 px-1">
                      <div className="text-2xl sm:text-[1.75rem] font-extrabold text-white leading-none tabular-nums">
                        {timer.h}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90 mt-1.5">
                        Hr
                      </div>
                    </div>
                    <div className="rounded-2xl border border-amber-400/30 bg-black/50 py-3 px-1">
                      <div className="text-2xl sm:text-[1.75rem] font-extrabold text-white leading-none tabular-nums">
                        {timer.m}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90 mt-1.5">
                        Min
                      </div>
                    </div>
                    <div className="rounded-2xl border border-amber-400/30 bg-black/50 py-3 px-1">
                      <div className="text-2xl sm:text-[1.75rem] font-extrabold text-white leading-none tabular-nums">
                        {timer.s}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90 mt-1.5">
                        Sec
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[#a3e635]/30 bg-black/50 py-3 px-1">
                      <div className="text-xl sm:text-[1.5rem] font-extrabold text-[#a3e635] leading-[1.15] tabular-nums">
                        {timer.ms}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#a3e635]/90 mt-1.5">
                        Ms
                      </div>
                    </div>
                  </div>
                )}

                {/* Bottom of Timer: Exact Clear Heading */}
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                  Please wait for Admin approval
                </h1>
              </div>
            )}

            <p className="text-xs font-medium text-[#9aa38c] truncate">
              {contactLabel || userName}
            </p>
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
    </div>
  );
}
