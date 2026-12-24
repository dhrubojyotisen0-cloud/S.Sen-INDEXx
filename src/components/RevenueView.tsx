import { useEffect, useState, type SyntheticEvent } from 'react';
import { TrendingUp, TrendingDown, BarChart3, Wallet } from 'lucide-react';
import type { AppState } from '../types/fleet';
import {
  MONTHS,
  formatCurrency,
  getTargetForMonth,
  getYearOptions,
  maskCurrency,
  maskDigits,
} from '../data/seed';
import { computeRevenuePaceAlert } from '../utils/fleetAlerts';
import { lerpHex } from '../utils/targetPaceColor';
import { DonutChart } from './Charts';
import { OdometerNumber } from './OdometerNumber';

interface RevenueViewProps {
  state: AppState;
  year: number;
  privacyMode?: boolean;
  paceMix?: number;
  onChangeYear: (year: number) => void;
  onOpenMonth: (ym: string, event?: SyntheticEvent) => void;
  onOpenIncome?: (event?: SyntheticEvent) => void;
}

const DONUT_GREEN_PALETTE = [
  '#10b981',
  '#84cc16',
  '#22c55e',
  '#14b8a6',
  '#4ade80',
  '#059669',
];

const DONUT_AMBER_PALETTE = [
  '#f59e0b',
  '#eab308',
  '#fb923c',
  '#facc15',
  '#f97316',
  '#d97706',
];

const DONUT_RED_PALETTE = [
  '#dc2626',
  '#ef4444',
  '#e11d48',
  '#f43f5e',
  '#b91c1c',
  '#fb7185',
];

function lerpThemeRamp(green: string, amber: string, red: string, t: number): string {
  const k = Math.min(1, Math.max(0, t));
  return k <= 0.5 ? lerpHex(green, amber, k * 2) : lerpHex(amber, red, (k - 0.5) * 2);
}

export function RevenueView({
  state,
  year,
  privacyMode = false,
  paceMix = 0,
  onChangeYear,
  onOpenMonth,
  onOpenIncome,
}: RevenueViewProps) {
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number | null>(null);
  const [barsMounted, setBarsMounted] = useState(false);

  useEffect(() => {
    setSelectedMonthIdx(null);
    setBarsMounted(false);
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setBarsMounted(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [year]);

  const monthlyTotals = Array.from({ length: 12 }, (_, idx) => {
    const key = `${year}-${String(idx + 1).padStart(2, '0')}`;
    const data = state.inc[key] || {};
    return Object.values(data).reduce((sum, x) => sum + (+x || 0), 0);
  });

  const monthlyTargets = Array.from({ length: 12 }, (_, idx) => {
    const key = `${year}-${String(idx + 1).padStart(2, '0')}`;
    return getTargetForMonth(key, state.target, state.targetHistory);
  });

  const yearTotal = monthlyTotals.reduce((sum, x) => sum + x, 0);
  const latestPopulatedIdx = monthlyTotals.reduce((acc, v, i) => (v > 0 ? i : acc), -1);
  const inspectedMonthIdx = selectedMonthIdx !== null ? selectedMonthIdx : latestPopulatedIdx;
  const inspectedAmount = inspectedMonthIdx >= 0 ? monthlyTotals[inspectedMonthIdx] : 0;
  const inspectedTarget =
    inspectedMonthIdx >= 0 ? monthlyTargets[inspectedMonthIdx] : monthlyTargets[11];
  const inspectedPct =
    inspectedTarget > 0 && inspectedMonthIdx >= 0
      ? ((inspectedAmount / inspectedTarget) * 100).toFixed(1)
      : '0.0';
  const maxVal = Math.max(...monthlyTargets, ...monthlyTotals, 1);
  const targetLineBottomPct = Math.min(100, Math.max(0, (inspectedTarget / maxVal) * 100));

  const vehicleYearStats = (() => {
    const totals: Record<string, number> = {};
    const days: Record<string, number> = {};

    state.veh
      .filter((v) => v.active !== false && v.n !== 'Other')
      .forEach((v) => {
        totals[v.n] = 0;
        days[v.n] = 0;
      });

    for (let idx = 0; idx < 12; idx++) {
      const key = `${year}-${String(idx + 1).padStart(2, '0')}`;
      const data = state.inc[key] || {};
      Object.entries(data).forEach(([k, val]) => {
        const vehPart = k.split('|')[1];
        const amt = Number(val) || 0;
        if (vehPart && vehPart !== 'Other' && amt > 0) {
          totals[vehPart] = (totals[vehPart] || 0) + amt;
          days[vehPart] = (days[vehPart] || 0) + 1;
        }
      });
    }

    return Object.keys(totals).map((name) => {
      const vehTotal = totals[name] || 0;
      const vehDays = days[name] || 0;
      const cfg = state.veh.find((v) => v.n === name);
      return {
        name,
        total: vehTotal,
        days: vehDays,
        avg: vehDays > 0 ? Math.round(vehTotal / vehDays) : 0,
        sharePct: yearTotal > 0 ? ((vehTotal / yearTotal) * 100).toFixed(1) : '0.0',
        active: cfg ? cfg.active !== false : true,
      };
    });
  })();

  const now = new Date();
  const isCurrentYear = year === now.getFullYear();
  const revenuePace = isCurrentYear ? computeRevenuePaceAlert(state, now) : null;

  // Theme-synced bar & legend colors (green/lime on track -> yellow/orange warming -> red behind target)
  const metBarColor = lerpThemeRamp('#10b981', '#f59e0b', '#dc2626', paceMix);
  const metBarSelectedColor = lerpThemeRamp('#34d399', '#fbbf24', '#ef4444', paceMix);
  const belowBarColor = lerpThemeRamp('#a3e635', '#fb923c', '#f87171', paceMix);
  const belowBarSelectedColor = lerpThemeRamp('#bef264', '#fdba74', '#fb7185', paceMix);

  return (
    <div className="space-y-5">
      {revenuePace && revenuePace.isSlow && (
        <div
          className={`rounded-2xl border px-4 py-3.5 flex items-start gap-3 ${
            revenuePace.severity === 'danger'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
          }`}
        >
          <TrendingDown className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm">
            <p className="font-bold">
              {revenuePace.headline}
            </p>
            <p className="mt-0.5 opacity-90">
              {privacyMode
                ? `Till ${revenuePace.dayOfMonth} ${revenuePace.currentMonthShort}: ${maskCurrency(revenuePace.currentToDate)} vs ${maskCurrency(revenuePace.prevToDate > 0 ? revenuePace.prevToDate : revenuePace.expectedTargetToDate)}`
                : revenuePace.detail}
            </p>
          </div>
        </div>
      )}

      {/* Deep Green Glass Hero Top KPIs & Year Filter */}
      <div className="glass-hero rounded-2xl p-5 sm:p-6 text-white space-y-5">
        {onOpenIncome && (
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
            <div className="inline-flex items-center rounded-xl border border-lime-300/20 bg-black/30 p-1 backdrop-blur-sm">
              <button
                type="button"
                onClick={(e) => onOpenIncome(e)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-lime-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>Income</span>
              </button>
              <button
                type="button"
                aria-current="page"
                className="inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-[#0c1206] cursor-default"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>Revenue</span>
              </button>
            </div>
            <span className="hidden sm:inline text-xs font-mono font-medium text-lime-100/65">
              {year} Overview
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <label
              htmlFor="rev-year"
              className="block text-xs font-medium text-lime-100/75 mb-1.5"
            >
              Fiscal Year
            </label>
            <select
              id="rev-year"
              value={year}
              onChange={(e) => onChangeYear(Number(e.target.value))}
              className="rounded-xl border border-lime-300/25 bg-black/30 px-3.5 py-2 text-sm font-mono font-semibold text-white focus:border-lime-400 focus:outline-none backdrop-blur-sm min-w-[120px] cursor-pointer"
            >
              {getYearOptions(year).map((y) => (
                <option key={y} value={y} className="bg-[#141810] text-white">
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-6 sm:gap-8">
            <div>
              <span className="block text-xs font-medium text-lime-100/75">
                Year Total
              </span>
              <span className="mt-1.5 inline-flex items-baseline gap-1.5 font-mono text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-white leading-none">
                <span className="text-lg sm:text-xl font-semibold text-lime-200/90">Rs</span>
                {privacyMode ? maskDigits(yearTotal) : <OdometerNumber key={`rev-year-total-${year}`} value={yearTotal} />}
              </span>
            </div>
            <div className="sm:border-l sm:border-lime-300/20 sm:pl-8">
              <span className="block text-xs font-medium text-lime-100/75">
                {inspectedMonthIdx >= 0 ? `Target (${MONTHS[inspectedMonthIdx].slice(0, 3)})` : 'Monthly Target'}
              </span>
              <span className="mt-1.5 inline-flex items-baseline gap-1.5 font-mono text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-lime-200 leading-none">
                <span className="text-lg sm:text-xl font-semibold text-lime-300/85">Rs</span>
                {privacyMode ? maskDigits(inspectedTarget) : <OdometerNumber key={`rev-target-${year}`} value={inspectedTarget} />}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Table + Graphs (Light Green Glass Panels) */}
      <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-5 items-start">
        <div
          className="glass-panel card-stagger-in rounded-2xl overflow-hidden"
          style={{ animationDelay: '25ms' }}
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-4 text-left font-semibold">Month</th>
                  <th className="py-3 px-4 text-right font-semibold">Income</th>
                  <th className="py-3 px-4 text-right font-semibold">Target %</th>
                  <th className="py-3 px-4 text-right font-semibold">MoM Growth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {monthlyTotals.map((amt, idx) => {
                  const prev = idx > 0 ? monthlyTotals[idx - 1] : 0;
                  const growth = idx > 0 && prev > 0 ? ((amt - prev) / prev) * 100 : null;
                  const rowTarget = monthlyTargets[idx];
                  const targetPct = rowTarget > 0 ? ((amt / rowTarget) * 100).toFixed(1) : '0.0';
                  const ymKey = `${year}-${String(idx + 1).padStart(2, '0')}`;

                  return (
                    <tr
                      key={MONTHS[idx]}
                      onClick={(e) => onOpenMonth(ymKey, e)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-medium text-slate-800 dark:text-slate-200">
                        {MONTHS[idx]}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {amt > 0 ? (privacyMode ? maskCurrency(amt) : `Rs ${formatCurrency(amt)}`) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {`${targetPct}%`}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {growth === null || amt === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span
                            className={`inline-flex items-center justify-end gap-1 font-medium ${
                              growth >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {growth >= 0 ? (
                              <TrendingUp className="h-3.5 w-3.5" />
                            ) : (
                              <TrendingDown className="h-3.5 w-3.5" />
                            )}
                            {Math.abs(growth).toFixed(1)}%
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4">
          <div
            className="glass-panel card-stagger-in rounded-2xl p-5"
            style={{ animationDelay: '45ms' }}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Monthly Graph
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {privacyMode ? `Target: ${maskCurrency(inspectedTarget)}` : `Target: Rs ${formatCurrency(inspectedTarget)}`}
              </span>
            </div>

            {inspectedMonthIdx >= 0 ? (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3 py-2 text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {MONTHS[inspectedMonthIdx]} {year}
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {privacyMode
                    ? `${maskCurrency(inspectedAmount)} (${inspectedPct}%)`
                    : `Rs ${formatCurrency(inspectedAmount)} (${inspectedPct}%)`}
                </span>
              </div>
            ) : (
              <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
                No revenue entries recorded for {year} yet.
              </p>
            )}

            <div className="relative h-44 pt-2 pb-6">
              {inspectedTarget > 0 && (
                <div
                  className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-slate-400/70 dark:border-slate-500/70"
                  style={{ bottom: `calc(1.5rem + ${targetLineBottomPct}% * 0.82)` }}
                />
              )}
              <div className="relative z-10 grid grid-cols-12 items-end gap-1.5 h-full">
                {monthlyTotals.map((val, idx) => {
                  const heightPct = val > 0 ? Math.max(4, (val / maxVal) * 100) : 0;
                  const barTarget = monthlyTargets[idx];
                  const metTarget = barTarget > 0 && val >= barTarget;
                  const isSelected = inspectedMonthIdx === idx;
                  return (
                    <button
                      key={MONTHS[idx]}
                      type="button"
                      onClick={() => setSelectedMonthIdx(idx)}
                      title={privacyMode ? MONTHS[idx] : `${MONTHS[idx]}: Rs ${formatCurrency(val)}`}
                      className="group flex flex-col items-center justify-end h-full focus:outline-none"
                    >
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t transition-[height,opacity,background-color] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                            val === 0
                              ? 'bg-slate-100 dark:bg-slate-800/60 h-[3px]'
                              : isSelected
                              ? 'opacity-100'
                              : 'opacity-75 group-hover:opacity-100'
                          }`}
                          style={
                            val > 0
                              ? {
                                  height: `${barsMounted ? heightPct : 0}%`,
                                  transitionDelay: `${idx * 25}ms`,
                                  backgroundColor: metTarget
                                    ? isSelected
                                      ? metBarSelectedColor
                                      : metBarColor
                                    : isSelected
                                    ? belowBarSelectedColor
                                    : belowBarColor,
                                }
                              : undefined
                          }
                        />
                      </div>
                      <span
                        className={`mt-1.5 text-[11px] font-mono ${
                          isSelected
                            ? 'font-bold text-slate-900 dark:text-slate-100'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {MONTHS[idx].slice(0, 1)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-xs transition-colors duration-500"
                  style={{ backgroundColor: metBarColor }}
                />
                Target met
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-xs transition-colors duration-500"
                  style={{ backgroundColor: belowBarColor }}
                />
                Below target
              </span>
            </div>
          </div>

          <div
            className="glass-panel card-stagger-in rounded-2xl p-5"
            style={{ animationDelay: '65ms' }}
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
              Monthly Share (%)
            </h3>
            <DonutChart
              privacyMode={privacyMode}
              showLegend={false}
              totalLabel={`${year} Total`}
              segmentActionLabel="Show more"
              onSegmentAction={(seg, event) => {
                if (seg.id) {
                  onOpenMonth(seg.id, event);
                }
              }}
              segments={monthlyTotals
                .map((val, idx) => {
                  const paletteIdx = idx % DONUT_GREEN_PALETTE.length;
                  const color = lerpThemeRamp(
                    DONUT_GREEN_PALETTE[paletteIdx],
                    DONUT_AMBER_PALETTE[paletteIdx],
                    DONUT_RED_PALETTE[paletteIdx],
                    paceMix
                  );
                  return {
                    id: `${year}-${String(idx + 1).padStart(2, '0')}`,
                    label: MONTHS[idx].slice(0, 3),
                    fullLabel: MONTHS[idx],
                    value: val,
                    color,
                  };
                })
                .filter((s) => s.value > 0)}
            />
          </div>
        </div>
      </div>

      {/* Vehicle-wise Annual Revenue Breakdown */}
      <div
        className="glass-panel card-stagger-in rounded-2xl overflow-hidden"
        style={{ animationDelay: '85ms' }}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Vehicle-wise Revenue ({year})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {vehicleYearStats.length} vehicles
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                <th className="py-2.5 px-4 text-left font-semibold">Vehicle</th>
                <th className="py-2.5 px-4 text-right font-semibold">Year Total</th>
                <th className="py-2.5 px-4 text-right font-semibold">Share %</th>
                <th className="py-2.5 px-4 text-right font-semibold">Active Days</th>
                <th className="py-2.5 px-4 text-right font-semibold">Avg / Day</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {vehicleYearStats.map((row) => (
                <tr
                  key={row.name}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {row.name}
                    {!row.active && (
                      <span className="ml-2 text-[11px] font-sans font-normal text-slate-400">
                        (Inactive)
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {privacyMode ? maskCurrency(row.total) : `Rs ${formatCurrency(row.total)}`}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {`${row.sharePct}%`}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {row.days}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">
                    {privacyMode ? maskCurrency(row.avg) : `Rs ${formatCurrency(row.avg)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
