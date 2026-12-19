import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Zap, Clock, WifiOff } from 'lucide-react';
import type {
  AppState,
  OfflineOutboxItem,
  PendingIncomeSubmission,
} from '../types/fleet';
import { formatCurrency, ikey, maskCurrency } from '../data/seed';

interface QuickEntryViewProps {
  state: AppState;
  isAdmin: boolean;
  canQuickEntry: boolean;
  isOnline?: boolean;
  privacyMode?: boolean;
  pendingSubmissions?: PendingIncomeSubmission[];
  offlineIncomeItems?: Array<Extract<OfflineOutboxItem, { kind: 'income' }>>;
  onSubmitEntry: (dateStr: string, vehicle: string, amount: number) => boolean;
  onNotice: (msg: string) => void;
}

export function QuickEntryView({
  state,
  isAdmin,
  canQuickEntry,
  isOnline = true,
  privacyMode = false,
  pendingSubmissions = [],
  offlineIncomeItems = [],
  onSubmitEntry,
  onNotice,
}: QuickEntryViewProps) {
  const todayStr = (() => {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  })();

  const qf = state.qf || { v: ['4532', '8087', '9996', 'Rohit'], a: [200, 380, 400, 450] };

  const [date, setDate] = useState(todayStr);
  const [selectedVeh, setSelectedVeh] = useState<string>('');
  const [selectedPreset, setSelectedPreset] = useState<number | 'other' | null>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [lastSavedText, setLastSavedText] = useState<string | null>(null);

  const selectedDateEntries = useMemo(() => {
    if (!date || date.length < 10) return [];
    const targetYm = date.slice(0, 7);
    const dayNum = Number(date.slice(8, 10));
    const monthEntries = state.inc[targetYm] || {};
    const rows: Array<{
      id: string;
      vehicle: string;
      amount: number;
      status: 'approved' | 'pending' | 'offline';
    }> = [];

    const seenApproved = new Set<string>();
    qf.v.forEach((v) => {
      const val = monthEntries[ikey(dayNum, v)];
      if (val != null) {
        rows.push({ id: `app-${v}`, vehicle: v, amount: val, status: 'approved' });
        seenApproved.add(v);
      }
    });
    Object.entries(monthEntries).forEach(([k, val]) => {
      const [dPart, vPart] = k.split('|');
      if (Number(dPart) === dayNum && vPart && !seenApproved.has(vPart) && val != null) {
        rows.push({ id: `app-${vPart}`, vehicle: vPart, amount: val, status: 'approved' });
        seenApproved.add(vPart);
      }
    });

    pendingSubmissions
      .filter((p) => p.ym === targetYm && p.day === dayNum)
      .forEach((p) => {
        rows.push({
          id: `pend-${p.id}`,
          vehicle: p.vehicle,
          amount: p.amount,
          status: 'pending',
        });
      });

    offlineIncomeItems
      .filter((item) => item.ym === targetYm && item.day === dayNum && item.amount !== null)
      .forEach((item) => {
        rows.push({
          id: `off-${item.id}`,
          vehicle: item.vehicle,
          amount: Number(item.amount),
          status: 'offline',
        });
      });

    return rows;
  }, [date, state.inc, qf.v, pendingSubmissions, offlineIncomeItems]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canQuickEntry) {
      onNotice('View-only account: only a Manager or Owner can submit Quick Entries.');
      return;
    }
    if (!date) {
      onNotice('Select a date.');
      return;
    }
    if (!selectedVeh) {
      onNotice('Select a vehicle or driver.');
      return;
    }
    if (selectedPreset === null) {
      onNotice('Select an amount.');
      return;
    }

    const amount = selectedPreset === 'other' ? Number(customAmount) : selectedPreset;
    if (!amount || Number.isNaN(amount) || amount <= 0) {
      onNotice('Enter a valid amount.');
      return;
    }

    const ok = onSubmitEntry(date, selectedVeh, amount);
    if (ok) {
      const amtLabel = privacyMode ? maskCurrency(amount) : `Rs ${formatCurrency(amount)}`;
      if (!isOnline) {
        setLastSavedText(
          `Entry OK: ${selectedVeh} · ${amtLabel} (${date}) — Held on phone & will sync when online`
        );
      } else if (!isAdmin) {
        setLastSavedText(
          `Entry OK: ${selectedVeh} · ${amtLabel} (${date}) — Pending Owner approval`
        );
      } else {
        setLastSavedText(`Saved: ${selectedVeh} · ${amtLabel} (${date})`);
      }
      setSelectedVeh('');
      setSelectedPreset(null);
      setCustomAmount('');
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div className="glass-hero card-stagger-in rounded-2xl p-5 text-white flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 shadow-inner">
            <Zap className="h-5 w-5 text-emerald-300 fill-emerald-300/25" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-white">
              Quick Entry
            </h2>
            <p className="text-xs text-lime-100/75 truncate">
              {!isOnline
                ? 'Offline ready · Entries stay saved & auto-sync when online'
                : 'Fast single-tap daily income submission'}
            </p>
          </div>
        </div>
      </div>

      {!canQuickEntry && (
        <div className="glass-panel rounded-2xl border-amber-500/35 bg-amber-500/10 px-4 py-3.5 flex items-start gap-3">
          <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
            <span className="font-semibold">View-Only Access:</span> Your account currently has General (View Only) access. Ask an Owner to switch your role to <span className="font-semibold">Manager</span> or <span className="font-semibold">Owner</span> in the Users panel to submit Quick Entries.
          </div>
        </div>
      )}

      {lastSavedText && (
        <div className="glass-panel rounded-2xl border-emerald-500/40 bg-emerald-500/12 px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{lastSavedText}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className={`glass-panel rounded-2xl p-5 space-y-6 ${!canQuickEntry ? 'opacity-65 pointer-events-none select-none' : ''}`}
      >
        <div>
          <label
            htmlFor="quick-date"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2"
          >
            Entry Date
          </label>
          <input
            id="quick-date"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setLastSavedText(null);
            }}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-lime-500 focus:outline-none"
          />
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2.5">
            Vehicle / Driver
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {qf.v.map((v) => {
              const active = selectedVeh === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSelectedVeh(v)}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-3 text-sm font-semibold transition-colors min-h-[44px] ${
                    active
                      ? 'border-lime-400 bg-lime-400 text-[#0c1206]'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {active && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  <span className="truncate">{v}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2.5">
            Amount (Rs)
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {qf.a.map((amt) => {
              const active = selectedPreset === amt;
              return (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setSelectedPreset(amt)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-3 text-sm font-mono font-semibold tabular-nums transition-colors min-h-[44px] ${
                    active
                      ? 'border-lime-400 bg-lime-400 text-[#0c1206]'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Rs {formatCurrency(amt)}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedPreset('other')}
              className={`px-4 py-2.5 rounded-lg border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                selectedPreset === 'other'
                  ? 'border-lime-400 bg-lime-400 text-[#0c1206]'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Other Amount
            </button>
            <input
              type="number"
              min="1"
              placeholder="Custom Rs"
              value={customAmount}
              onFocus={() => setSelectedPreset('other')}
              onChange={(e) => {
                setSelectedPreset('other');
                setCustomAmount(e.target.value);
              }}
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-lime-500 focus:outline-none min-h-[44px]"
            />
          </div>
        </div>

        <button
          type="submit"
          className="glass-btn-accent w-full rounded-xl py-3 px-4 text-sm font-semibold text-[#0c1206] min-h-[46px]"
        >
          Submit Entry
        </button>
      </form>

      {/* Serial Summary of Saved / Held / Pending Entries on Selected Date */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Entries on {date}
          </h3>
          <span className="font-mono text-xs font-semibold text-lime-700 dark:text-lime-300">
            {selectedDateEntries.length} saved ·{' '}
            {privacyMode
              ? maskCurrency(selectedDateEntries.reduce((s, r) => s + r.amount, 0))
              : `Rs ${formatCurrency(selectedDateEntries.reduce((s, r) => s + r.amount, 0))}`}
          </span>
        </div>

        {selectedDateEntries.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No entries recorded yet for {date}.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {selectedDateEntries.map((row) => (
              <div
                key={row.id}
                className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                  row.status === 'offline'
                    ? 'border-sky-400/45 bg-sky-500/10'
                    : row.status === 'pending'
                    ? 'border-amber-400/45 bg-amber-500/10'
                    : 'border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/60'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                    {row.vehicle}
                  </span>
                  {row.status === 'offline' && (
                    <span className="inline-flex items-center gap-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300 whitespace-nowrap">
                      <WifiOff className="h-2.5 w-2.5" />
                      Held Offline
                    </span>
                  )}
                  {row.status === 'pending' && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                      <Clock className="h-2.5 w-2.5" />
                      Pending Approval
                    </span>
                  )}
                </div>
                <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {privacyMode ? maskCurrency(row.amount) : `Rs ${formatCurrency(row.amount)}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

