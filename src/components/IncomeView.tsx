import React, { useMemo, useState, type SyntheticEvent } from 'react';
import { Plus, TrendingUp, TrendingDown, Clock, WifiOff, Check, X, BarChart3, Wallet } from 'lucide-react';
import type {
  AppState,
  OfflineOutboxItem,
  PendingIncomeSubmission,
  Vehicle,
} from '../types/fleet';
import {
  DAYS,
  MONTHS,
  formatCurrency,
  getLatestPopulatedMonth,
  getLocalYm,
  getTargetForMonth,
  getYearOptions,
  ikey,
  maskCurrency,
  maskDigits,
} from '../data/seed';
import { DonutChart, HorizontalBarChart } from './Charts';
import { Modal } from './Modal';

interface IncomeViewProps {
  state: AppState;
  ym: string;
  isAdmin: boolean;
  privacyMode?: boolean;
  pendingSubmissions?: PendingIncomeSubmission[];
  offlineIncomeItems?: Array<Extract<OfflineOutboxItem, { kind: 'income' }>>;
  onApprovePendingIncome?: (sub: PendingIncomeSubmission) => void;
  onRejectPendingIncome?: (id: string) => void;
  onChangeYm: (ym: string) => void;
  onSetEntry: (ym: string, day: number, vehicle: string, amount: number | null) => void;
  onSetDayEntries: (ym: string, day: number, updates: Record<string, number | null>) => void;
  onOpenRevenue?: (event?: SyntheticEvent) => void;
  onNotice: (msg: string) => void;
}

const CHART_COLORS = ['#a3e635', '#22c55e', '#eab308', '#14b8a6', '#f97316'];

export function IncomeView({
  state,
  ym,
  isAdmin,
  privacyMode = false,
  pendingSubmissions = [],
  offlineIncomeItems = [],
  onApprovePendingIncome,
  onRejectPendingIncome,
  onChangeYm,
  onSetEntry,
  onSetDayEntries,
  onOpenRevenue,
  onNotice,
}: IncomeViewProps) {
  const [y, m] = ym.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const monthData = state.inc[ym] || {};
  const monthPending = useMemo(
    () => pendingSubmissions.filter((p) => p.ym === ym),
    [pendingSubmissions, ym]
  );
  const monthOffline = useMemo(
    () => offlineIncomeItems.filter((item) => item.ym === ym),
    [offlineIncomeItems, ym]
  );

  const activeVehicles = useMemo(
    () => state.veh.filter((v) => v.active !== false && v.n !== 'Other'),
    [state.veh]
  );

  // Active vehicles + historical vehicles (excluding 'Other') that have recorded entries in this month
  const vehicles: Vehicle[] = useMemo(() => {
    const extraNames = Array.from(
      new Set(
        Object.entries(monthData)
          .filter(([, val]) => +val > 0)
          .map(([k]) => k.split('|')[1])
      )
    ).filter(
      (n) =>
        Boolean(n) &&
        n !== 'Other' &&
        !activeVehicles.some((v) => v.n === n)
    );
    const extraVehicles = extraNames.map((n) => {
      const configured = state.veh.find((v) => v.n === n);
      return configured ? configured : { n, e: 0 };
    });
    return [...activeVehicles, ...extraVehicles];
  }, [monthData, activeVehicles, state.veh]);

  const [newEntryOpen, setNewEntryOpen] = useState(false);
  const [editCell, setEditCell] = useState<{ day: number; vehicle: string; value: string } | null>(null);
  const [editDay, setEditDay] = useState<{ day: number; values: Record<string, string> } | null>(null);

  // New Entry Modal State
  const now = new Date();
  const [neDay, setNeDay] = useState(now.getDate());
  const [neMonth, setNeMonth] = useState(now.getMonth() + 1);
  const [neYear, setNeYear] = useState(now.getFullYear());
  const [neVeh, setNeVeh] = useState(activeVehicles[0]?.n || '');
  const [neAmt, setNeAmt] = useState('');

  const getAmt = (d: number, v: string) => +(monthData[ikey(d, v)] || 0);

  const stats = useMemo(() => {
    let total = 0;
    const activeDaysSet = new Set<number>();
    const vehTotals: Record<string, number> = {};
    const vehDays: Record<string, number> = {};

    vehicles.forEach((v) => {
      vehTotals[v.n] = 0;
      vehDays[v.n] = 0;
      for (let d = 1; d <= daysInMonth; d++) {
        const val = +(monthData[ikey(d, v.n)] || 0);
        if (val > 0) {
          vehTotals[v.n] += val;
          vehDays[v.n]++;
          activeDaysSet.add(d);
        }
      }
      total += vehTotals[v.n];
    });

    const target = getTargetForMonth(ym, state.target, state.targetHistory);
    const pct = target > 0 ? ((total / target) * 100).toFixed(1) : '0.0';
    const pending = Math.max(0, target - total);
    const avgActive = activeDaysSet.size > 0 ? Math.round(total / activeDaysSet.size) : 0;

    // Avg/Day till current date (if current month) vs previous month
    const todayYm = getLocalYm(now);
    const cut = ym === todayYm ? now.getDate() : daysInMonth;
    const prevDate = new Date(y, m - 2, 1);
    const prevYm = getLocalYm(prevDate);
    const daysInPrevMonth = new Date(
      prevDate.getFullYear(),
      prevDate.getMonth() + 1,
      0
    ).getDate();
    const prevCut = Math.min(cut, daysInPrevMonth);
    const sumToCut = (data: Record<string, number> | undefined, cutoff: number) =>
      Object.entries(data || {}).reduce((acc, [key, val]) => {
        const [dStr, vName] = key.split('|');
        const dayNum = +dStr;
        if (!vName || vName === 'Other') return acc;
        return dayNum >= 1 && dayNum <= cutoff ? acc + (+val || 0) : acc;
      }, 0);

    const currDailyAvg = sumToCut(monthData, cut) / cut;
    const prevDailyAvg = sumToCut(state.inc[prevYm], prevCut) / prevCut;
    const avgChangePct = prevDailyAvg > 0 ? ((currDailyAvg - prevDailyAvg) / prevDailyAvg) * 100 : null;

    return {
      total,
      target,
      pct,
      pending,
      activeDays: activeDaysSet.size,
      vehTotals,
      vehDays,
      avgActive,
      currDailyAvg,
      avgChangePct,
      cut,
    };
  }, [vehicles, daysInMonth, monthData, state.target, state.targetHistory, state.inc, ym, y, m]);

  const latestPopulated = getLatestPopulatedMonth(state.inc);
  const isMonthEmpty = stats.total === 0;

  const handleCreateEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedVeh =
      neVeh && neVeh !== 'Other' ? neVeh : activeVehicles[0]?.n || '';
    if (!resolvedVeh) {
      onNotice('No active vehicle available. Add a vehicle in Admin Panel first.');
      return;
    }
    const amount = Number(neAmt);
    if (!Number.isFinite(amount) || amount <= 0) {
      onNotice('Enter a valid positive amount.');
      return;
    }
    const maxD = new Date(neYear, neMonth, 0).getDate();
    if (neDay < 1 || neDay > maxD) {
      onNotice('Invalid date for the selected month.');
      return;
    }
    const targetYm = `${neYear}-${String(neMonth).padStart(2, '0')}`;
    onSetEntry(targetYm, neDay, resolvedVeh, Math.round(amount));
    setNewEntryOpen(false);
    setNeAmt('');
    onChangeYm(targetYm);
  };

  const handleSaveCell = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCell) return;
    const trimmed = editCell.value.trim();
    if (trimmed === '') {
      onSetEntry(ym, editCell.day, editCell.vehicle, null);
    } else {
      const num = Number(trimmed);
      if (!Number.isFinite(num) || num < 0) {
        onNotice('Enter a valid non-negative amount.');
        return;
      }
      onSetEntry(ym, editCell.day, editCell.vehicle, num === 0 ? null : Math.round(num));
    }
    setEditCell(null);
  };

  const handleSaveDay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDay) return;
    const updates: Record<string, number | null> = {};
    for (const v of vehicles) {
      const raw = (editDay.values[v.n] ?? '').trim();
      if (raw === '') {
        updates[v.n] = null;
      } else {
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0) {
          onNotice(`Enter a valid non-negative amount for vehicle ${v.n}.`);
          return;
        }
        updates[v.n] = num === 0 ? null : Math.round(num);
      }
    }
    onSetDayEntries(ym, editDay.day, updates);
    setEditDay(null);
  };

  return (
    <div className="space-y-5">
      {/* Deep Green Glass Hero Filter Toolbar */}
      <div className="glass-hero rounded-2xl p-5 text-white space-y-4">
        {onOpenRevenue && (
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
            <div className="inline-flex items-center rounded-xl border border-lime-300/20 bg-black/30 p-1 backdrop-blur-sm">
              <button
                type="button"
                aria-current="page"
                className="inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-[#0c1206] cursor-default"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>Income</span>
              </button>
              <button
                type="button"
                onClick={(e) => onOpenRevenue(e)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-lime-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>Revenue</span>
              </button>
            </div>
            <span className="hidden sm:inline text-xs font-medium text-lime-100/65">
              {MONTHS[m - 1]} {y}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="income-month"
                className="block text-xs font-medium text-lime-100/75 mb-1.5"
              >
                Month
              </label>
              <select
                id="income-month"
                value={m}
                onChange={(e) =>
                  onChangeYm(`${y}-${String(e.target.value).padStart(2, '0')}`)
                }
                className="rounded-xl border border-lime-300/25 bg-black/30 px-3.5 py-2 text-sm font-semibold text-white focus:border-lime-400 focus:outline-none backdrop-blur-sm min-w-[140px] cursor-pointer"
              >
                {MONTHS.map((label, idx) => (
                  <option key={label} value={idx + 1} className="bg-[#141810] text-white">
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="income-year"
                className="block text-xs font-medium text-lime-100/75 mb-1.5"
              >
                Year
              </label>
              <select
                id="income-year"
                value={y}
                onChange={(e) =>
                  onChangeYm(`${e.target.value}-${String(m).padStart(2, '0')}`)
                }
                className="rounded-xl border border-lime-300/25 bg-black/30 px-3.5 py-2 text-sm font-mono font-semibold text-white focus:border-lime-400 focus:outline-none backdrop-blur-sm min-w-[100px] cursor-pointer"
              >
                {getYearOptions(y).map((yr) => (
                  <option key={yr} value={yr} className="bg-[#141810] text-white">
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {isMonthEmpty && latestPopulated !== ym && (
              <button
                type="button"
                onClick={() => onChangeYm(latestPopulated)}
                className="px-3.5 py-2 text-sm font-medium rounded-xl border border-lime-300/35 bg-white/10 text-lime-100 hover:bg-white/18 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                View Latest ({latestPopulated})
              </button>
            )}
            {isAdmin && !privacyMode && (
              <button
                type="button"
                onClick={() => {
                  const todayNow = new Date();
                  const currentYmNow = getLocalYm(todayNow);
                  setNeYear(y);
                  setNeMonth(m);
                  setNeDay(
                    ym === currentYmNow
                      ? todayNow.getDate()
                      : Math.min(neDay, daysInMonth)
                  );
                  setNeVeh(activeVehicles[0]?.n || '');
                  setNewEntryOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl glass-btn-accent px-4 py-2 text-sm font-semibold text-[#0c1206] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>New Entry</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Held Offline & Pending Approval Strip for Selected Month */}
      {!privacyMode && (monthOffline.length > 0 || monthPending.length > 0) && (
        <div className="glass-panel rounded-2xl border-amber-500/40 bg-amber-500/8 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
            <span>
              {monthOffline.length + monthPending.length} Pending / Held {monthOffline.length + monthPending.length === 1 ? 'Entry' : 'Entries'} in {MONTHS[m - 1]} {y}
            </span>
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
              Counts in official totals only after Owner approval
            </span>
          </div>
          <div className="space-y-2">
            {monthOffline.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-400/40 bg-teal-500/10 px-3.5 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {item.vehicle}
                  </span>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                    {item.amount !== null ? `Rs ${formatCurrency(item.amount)}` : 'Clear Cell'}
                  </span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    Day {String(item.day).padStart(2, '0')}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded bg-teal-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                    <WifiOff className="h-3 w-3" />
                    Held Offline · Syncs automatically
                  </span>
                </div>
              </div>
            ))}
            {monthPending.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {sub.vehicle}
                  </span>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                    Rs {formatCurrency(sub.amount)}
                  </span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    Day {String(sub.day).padStart(2, '0')}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                    <Clock className="h-3 w-3" />
                    Pending Approval ({sub.submittedByName})
                  </span>
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onApprovePendingIncome && (
                      <button
                        type="button"
                        onClick={() => onApprovePendingIncome(sub)}
                        className="inline-flex items-center gap-1 rounded-lg glass-btn-accent px-2.5 py-1 text-[11px] font-semibold text-[#0c1206] cursor-pointer"
                      >
                        <Check className="h-3 w-3" />
                        <span>Approve</span>
                      </button>
                    )}
                    {onRejectPendingIncome && (
                      <button
                        type="button"
                        onClick={() => onRejectPendingIncome(sub.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-900 px-2 py-1 text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="glass-panel rounded-2xl p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
          {MONTHS[m - 1]} {y} — Monthly Income Dashboard
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="border-b sm:border-b-0 sm:border-r border-slate-100 dark:border-slate-800 pb-3 sm:pb-0 sm:pr-4">
            <span className="block text-xs text-slate-500 dark:text-slate-400">Total</span>
            <span className="mt-1 block font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {privacyMode ? maskCurrency(stats.total) : `Rs ${formatCurrency(stats.total)}`}
            </span>
          </div>
          <div className="border-b sm:border-b-0 lg:border-r border-slate-100 dark:border-slate-800 pb-3 sm:pb-0 sm:pr-4">
            <span className="block text-xs text-slate-500 dark:text-slate-400">Completed</span>
            <span className="mt-1 block font-mono text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {`${stats.pct}%`}
            </span>
          </div>
          <div className="border-b sm:border-b-0 sm:border-r border-slate-100 dark:border-slate-800 pb-3 sm:pb-0 sm:pr-4">
            <span className="block text-xs text-slate-500 dark:text-slate-400">Target</span>
            <span className="mt-1 block font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {privacyMode ? maskCurrency(stats.target) : `Rs ${formatCurrency(stats.target)}`}
            </span>
          </div>
          <div className="border-b sm:border-b-0 lg:border-r border-slate-100 dark:border-slate-800 pb-3 sm:pb-0 sm:pr-4">
            <span className="block text-xs text-slate-500 dark:text-slate-400">Active Days</span>
            <span className="mt-1 block font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {stats.activeDays}/{daysInMonth}
            </span>
          </div>
          <div className="border-b sm:border-b-0 sm:border-r border-slate-100 dark:border-slate-800 pb-3 sm:pb-0 sm:pr-4">
            <span className="block text-xs text-slate-500 dark:text-slate-400">Pending</span>
            <span className="mt-1 block font-mono text-xl font-semibold tabular-nums text-red-600 dark:text-red-400">
              {privacyMode ? maskCurrency(stats.pending) : `Rs ${formatCurrency(stats.pending)}`}
            </span>
          </div>
          <div>
            <span className="block text-xs text-slate-500 dark:text-slate-400">Avg / Day</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {privacyMode
                  ? maskCurrency(Math.round(stats.currDailyAvg))
                  : `Rs ${formatCurrency(Math.round(stats.currDailyAvg))}`}
              </span>
              {stats.avgChangePct !== null && (
                <span
                  className={`inline-flex items-center gap-0.5 text-xs font-mono tabular-nums font-medium ${
                    stats.avgChangePct >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {stats.avgChangePct >= 0 ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {Math.abs(stats.avgChangePct).toFixed(1)}%
                </span>
              )}
            </div>
            <span className="block text-[11px] text-slate-400 dark:text-slate-500">
              till {stats.cut} {MONTHS[m - 1].slice(0, 3)} vs prev month
            </span>
          </div>
        </div>
      </div>

      {/* Main Ledger + Analytics Split */}
      <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-5 items-start">
        {/* Daily Ledger Table */}
        <div className="glass-panel rounded-2xl overflow-hidden">
          {isAdmin && !privacyMode && (
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-600 dark:text-slate-400">
              Admin mode active: tap any date cell to edit the full day, or tap an amount cell to edit/clear it.
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Date</th>
                  {vehicles.map((v) => (
                    <th
                      key={v.n}
                      className="py-2.5 px-3 text-right font-mono font-semibold whitespace-nowrap"
                    >
                      {v.n}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                  const dt = new Date(y, m - 1, d);
                  const isSunday = dt.getDay() === 0;
                  const dateLabel = `${String(d).padStart(2, '0')} ${MONTHS[m - 1].slice(0, 3)} ${DAYS[dt.getDay()]}`;

                  return (
                    <tr
                      key={d}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td
                        onClick={() => {
                          if (!isAdmin || privacyMode) return;
                          const vals: Record<string, string> = {};
                          vehicles.forEach((v) => {
                            const val = getAmt(d, v.n);
                            vals[v.n] = val ? String(val) : '';
                          });
                          setEditDay({ day: d, values: vals });
                        }}
                        className={`py-2 px-3 font-mono text-left whitespace-nowrap ${
                          isSunday
                            ? 'text-amber-600 dark:text-amber-400 font-semibold'
                            : 'text-slate-700 dark:text-slate-300'
                        } ${isAdmin && !privacyMode ? 'cursor-pointer hover:underline' : ''}`}
                      >
                        {dateLabel}
                      </td>
                      {vehicles.map((v) => {
                        const x = getAmt(d, v.n);
                        const partialCutoff = v.e <= 100 ? v.e / 2 : 200;
                        let cellTone = 'text-slate-400 dark:text-slate-600';
                        if (x > 0) {
                          cellTone =
                            x <= partialCutoff
                              ? 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 font-semibold'
                              : 'bg-emerald-500/15 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 font-semibold';
                        }
                        return (
                          <td
                            key={v.n}
                            onClick={() => {
                              if (!isAdmin || privacyMode) return;
                              setEditCell({
                                day: d,
                                vehicle: v.n,
                                value: x ? String(x) : '',
                              });
                            }}
                            className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap border-l border-slate-100 dark:border-slate-800 ${cellTone} ${
                              isAdmin && !privacyMode ? 'cursor-pointer hover:ring-1 hover:ring-inset hover:ring-lime-500' : ''
                            }`}
                          >
                            {x > 0 ? (privacyMode ? maskDigits(x) : x) : ''}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 font-semibold">
                  <td className="py-2.5 px-3 text-left text-slate-900 dark:text-slate-100">Total</td>
                  {vehicles.map((v) => (
                    <td
                      key={v.n}
                      className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 border-l border-slate-200 dark:border-slate-700"
                    >
                      {privacyMode ? maskDigits(stats.vehTotals[v.n]) : formatCurrency(stats.vehTotals[v.n])}
                    </td>
                  ))}
                </tr>
                <tr className="border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <td className="py-2 px-3 text-left">Active Days</td>
                  {vehicles.map((v) => (
                    <td
                      key={v.n}
                      className="py-2 px-3 text-right font-mono tabular-nums border-l border-slate-100 dark:border-slate-800"
                    >
                      {stats.vehDays[v.n]}/{daysInMonth}
                    </td>
                  ))}
                </tr>
                <tr className="border-t border-slate-200 dark:border-slate-700 bg-lime-500/12 dark:bg-lime-400/15 font-semibold">
                  <td className="py-2.5 px-3 text-left text-slate-900 dark:text-slate-100">
                    Grand Total
                  </td>
                  <td
                    colSpan={vehicles.length}
                    className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  >
                    {privacyMode ? maskCurrency(stats.total) : `Rs ${formatCurrency(stats.total)}`}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Right Column Analytics */}
        <div className="space-y-4">
          <div className="glass-panel rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3.5">
              Income by Vehicle
            </h3>
            <HorizontalBarChart
              privacyMode={privacyMode}
              items={vehicles.map((v, idx) => ({
                label: v.n,
                value: stats.vehTotals[v.n] || 0,
                color: CHART_COLORS[idx % CHART_COLORS.length],
              }))}
            />
          </div>

          <div className="glass-panel rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
              Contribution Share
            </h3>
            <DonutChart
              privacyMode={privacyMode}
              totalLabel="Month Total"
              segments={vehicles.map((v, idx) => ({
                label: v.n,
                value: stats.vehTotals[v.n] || 0,
                color: CHART_COLORS[idx % CHART_COLORS.length],
              }))}
            />
          </div>

          <div className="glass-panel rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Vehicle Performance
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3.5">
              Fleet daily average:{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {privacyMode ? maskCurrency(stats.avgActive) : `Rs ${formatCurrency(stats.avgActive)}`}
              </span>
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {vehicles
                .filter((v) => v.e > 0)
                .map((v) => {
                  const days = stats.vehDays[v.n] || 0;
                  const av = days > 0 ? stats.vehTotals[v.n] / days : 0;
                  const ratio = v.e > 0 ? av / v.e : 0;
                  let rating = '—';
                  let ratingCls = 'text-slate-400';
                  if (days > 0) {
                    if (ratio >= 0.9) {
                      rating = 'Good';
                      ratingCls = 'text-emerald-600 dark:text-emerald-400 font-semibold';
                    } else if (ratio >= 0.7) {
                      rating = 'Average';
                      ratingCls = 'text-amber-600 dark:text-amber-400 font-semibold';
                    } else {
                      rating = 'Low';
                      ratingCls = 'text-red-600 dark:text-red-400 font-semibold';
                    }
                  }
                  return (
                    <div
                      key={v.n}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {v.n}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {privacyMode
                          ? `Avg ${maskCurrency(Math.round(av))}`
                          : `Avg Rs ${formatCurrency(Math.round(av))}`}
                      </span>
                      <span className={ratingCls}>{rating}</span>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>

      {/* New Entry Modal */}
      <Modal
        open={newEntryOpen}
        onClose={() => setNewEntryOpen(false)}
        title="Income — New Entry"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleCreateEntry} className="space-y-4">
          <div>
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Date
            </span>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={neDay}
                onChange={(e) => setNeDay(Number(e.target.value))}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              >
                {Array.from(
                  { length: new Date(neYear, neMonth, 0).getDate() },
                  (_, i) => i + 1
                ).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                value={neMonth}
                onChange={(e) => {
                  const nextM = Number(e.target.value);
                  const maxDay = new Date(neYear, nextM, 0).getDate();
                  setNeMonth(nextM);
                  if (neDay > maxDay) setNeDay(maxDay);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {MONTHS.map((label, idx) => (
                  <option key={label} value={idx + 1}>
                    {label.slice(0, 3)}
                  </option>
                ))}
              </select>
              <select
                value={neYear}
                onChange={(e) => {
                  const nextY = Number(e.target.value);
                  const maxDay = new Date(nextY, neMonth, 0).getDate();
                  setNeYear(nextY);
                  if (neDay > maxDay) setNeDay(maxDay);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              >
                {getYearOptions(neYear).map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Vehicle
            </label>
            <select
              value={neVeh}
              onChange={(e) => setNeVeh(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {activeVehicles.map((v) => (
                <option key={v.n} value={v.n}>
                  {v.n}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Amount (Rs)
            </label>
            <input
              type="number"
              min="1"
              value={neAmt}
              onChange={(e) => setNeAmt(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-lime-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewEntryOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
            >
              Submit
            </button>
          </div>
        </form>
      </Modal>

      {/* Admin Edit Cell Modal */}
      <Modal
        open={Boolean(editCell)}
        onClose={() => setEditCell(null)}
        title={
          editCell
            ? `Edit — Vehicle ${editCell.vehicle} (${editCell.day}/${m}/${y})`
            : ''
        }
        maxWidthClass="max-w-sm"
      >
        {editCell && (
          <form onSubmit={handleSaveCell} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Amount (Rs)
              </label>
              <input
                type="number"
                autoFocus
                value={editCell.value}
                onChange={(e) => setEditCell({ ...editCell, value: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-lime-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  onSetEntry(ym, editCell.day, editCell.vehicle, null);
                  setEditCell(null);
                }}
                className="px-3.5 py-2 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                Clear
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditCell(null)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
                >
                  Save
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Admin Edit Day Modal */}
      <Modal
        open={Boolean(editDay)}
        onClose={() => setEditDay(null)}
        title={editDay ? `Edit Day — ${editDay.day}/${m}/${y}` : ''}
        maxWidthClass="max-w-sm"
      >
        {editDay && (
          <form onSubmit={handleSaveDay} className="space-y-3.5">
            {vehicles.map((v) => (
              <div key={v.n}>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Vehicle {v.n}
                </label>
                <input
                  type="number"
                  value={editDay.values[v.n] ?? ''}
                  onChange={(e) =>
                    setEditDay({
                      ...editDay,
                      values: { ...editDay.values, [v.n]: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-lime-500 focus:outline-none"
                />
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditDay(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
              >
                Save All
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
