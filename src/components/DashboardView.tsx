import { useEffect, useState, type SyntheticEvent } from 'react';
import { Zap, ArrowRight, Lock, TrendingUp, TrendingDown } from 'lucide-react';
import type { AppState, PageView } from '../types/fleet';
import { MONTHS, formatCurrency, getLocalYm, getTargetForMonth } from '../data/seed';
import { getSortedVehicleDocAlerts } from '../utils/docStatus';
import { resolveVehicleTrackingLink } from '../utils/trackingUrl';
import { computeTargetPaceMetrics, type TargetPaceMetrics } from '../utils/targetPaceColor';
import { ModuleLogo, type ModuleLogoVariant } from './ModuleLogo';
import { OdometerNumber } from './OdometerNumber';

interface DashboardViewProps {
  state: AppState;
  currentYm: string;
  isAdmin?: boolean;
  canQuickEntry: boolean;
  pace?: TargetPaceMetrics;
  onNavigate: (
    page: PageView,
    options?: { ym?: string; event?: SyntheticEvent }
  ) => void;
  onPrefetchPage?: (page: PageView) => void;
}

export function DashboardView({
  state,
  currentYm: _currentYm,
  isAdmin = false,
  canQuickEntry,
  pace: paceProp,
  onNavigate,
  onPrefetchPage,
}: DashboardViewProps) {
  const now = new Date();
  const activeYm = getLocalYm(now);
  const [cy, cm] = activeYm.split('-').map(Number);
  const currentMonthData = state.inc[activeYm] || {};
  const currentMonthTotal = Object.values(currentMonthData).reduce((sum, x) => sum + (+x || 0), 0);
  const activeTarget = getTargetForMonth(activeYm, state.target, state.targetHistory);

  // Count unique vehicles (excluding 'Other') that have income entries in the current month
  const monthlyActiveSet = new Set<string>();
  Object.entries(currentMonthData).forEach(([key, val]) => {
    const vehName = key.split('|')[1];
    if (vehName && vehName !== 'Other' && (+val || 0) > 0) {
      monthlyActiveSet.add(vehName);
    }
  });
  const monthlyActiveCount = monthlyActiveSet.size;

  // Target completion % for progress bar
  const targetPctRaw = activeTarget > 0 ? (currentMonthTotal / activeTarget) * 100 : 0;
  const targetProgressWidth = Math.min(100, Math.max(0, targetPctRaw));
  const targetPctLabel = `${targetPctRaw.toFixed(1)}%`;

  // Month-to-date pace comparison vs previous month (falls back to target pace if prev month is empty)
  const cutDay = Math.max(1, now.getDate());
  const daysInCurrentMonth = new Date(cy, cm, 0).getDate();
  const prevDate = new Date(cy, cm - 2, 1);
  const prevYm = getLocalYm(prevDate);
  const daysInPrevMonth = new Date(prevDate.getFullYear(), prevDate.getMonth() + 1, 0).getDate();
  const prevCutDay = Math.min(cutDay, daysInPrevMonth);
  const sumToCut = (data: Record<string, number> | undefined, cutoff: number) =>
    Object.entries(data || {}).reduce((acc, [key, val]) => {
      const dayNum = +key.split('|')[0];
      return dayNum >= 1 && dayNum <= cutoff ? acc + (+val || 0) : acc;
    }, 0);

  const prevMonthData = state.inc[prevYm];
  const prevSamePeriodTotal = sumToCut(prevMonthData, prevCutDay);
  const prevFullMonthTotal = Object.values(prevMonthData || {}).reduce(
    (sum, x) => sum + (+x || 0),
    0
  );
  const currDailyAvg = currentMonthTotal / cutDay;
  const expectedTargetToDate =
    activeTarget > 0 ? (activeTarget / daysInCurrentMonth) * cutDay : 0;

  let growthPct: number | null = null;
  let growthTitle = '';
  if (prevSamePeriodTotal > 0) {
    const prevDailyAvg = prevSamePeriodTotal / prevCutDay;
    growthPct = ((currDailyAvg - prevDailyAvg) / prevDailyAvg) * 100;
    growthTitle = `Compared to ${MONTHS[prevDate.getMonth()]?.slice(0, 3) || 'last month'} 1–${prevCutDay}: Rs ${formatCurrency(prevSamePeriodTotal)}`;
  } else if (prevFullMonthTotal > 0) {
    const prevDailyAvg = prevFullMonthTotal / daysInPrevMonth;
    growthPct = ((currDailyAvg - prevDailyAvg) / prevDailyAvg) * 100;
    growthTitle = `Compared to ${MONTHS[prevDate.getMonth()]?.slice(0, 3) || 'last month'} daily pace (Rs ${formatCurrency(prevFullMonthTotal)} total)`;
  } else if (expectedTargetToDate > 0) {
    growthPct = ((currentMonthTotal - expectedTargetToDate) / expectedTargetToDate) * 100;
    growthTitle = `Compared to monthly target pace till day ${cutDay}: Rs ${formatCurrency(Math.round(expectedTargetToDate))}`;
  }

  const pace = paceProp ?? computeTargetPaceMetrics(state, now);

  const normalizedGrowthPct =
    growthPct !== null && Math.abs(growthPct) < 0.05 ? 0 : growthPct;
  const isGrowthBehind = normalizedGrowthPct !== null && normalizedGrowthPct < 0;

  const badgeToneCls =
    isGrowthBehind || pace.zone === 'red'
      ? 'border-rose-400/50 bg-rose-500/20 text-rose-300'
      : pace.zone === 'amber'
      ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
      : pace.zone === 'warming'
      ? 'border-amber-300/40 bg-amber-500/15 text-amber-200'
      : 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300';

  const targetPaceNote =
    pace.expectedToDate > 0
      ? `Target pace Day ${pace.dayOfMonth}: Rs ${formatCurrency(pace.expectedToDate)} (${pace.pctVsExpected >= 0 ? '+' : ''}${pace.pctVsExpected.toFixed(1)}%)`
      : '';
  const combinedBadgeTitle = [growthTitle, targetPaceNote].filter(Boolean).join(' · ');

  // Animate progress bar smoothly from 0 -> targetProgressWidth on Dashboard open
  const [barMounted, setBarMounted] = useState(false);
  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setBarMounted(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, []);

  const overdueMaint = state.mt.filter((r) => r.l - (r.c - r.p) < 0);
  const pendingDues = Object.values(state.dr).reduce(
    (sum, entries) => sum + entries.filter((e) => !e.ok).length,
    0
  );

  const docSummary = getSortedVehicleDocAlerts(state.docs);
  const topUrgentDoc = docSummary.urgentItems[0];
  const nextValidDoc = docSummary.items.find((i) => i.status.kind === 'valid');
  const linkedTrackingCount = state.veh.filter(
    (v) => v.n !== 'Other' && Boolean(resolveVehicleTrackingLink(v))
  ).length;

  const docStatLine = (() => {
    if (docSummary.items.length === 0) {
      return 'No documents scanned yet';
    }
    if (docSummary.expiredCount > 0 || docSummary.expiringCount > 0) {
      const parts: string[] = [];
      if (docSummary.expiredCount > 0) {
        parts.push(`${docSummary.expiredCount} expired due`);
      }
      if (docSummary.expiringCount > 0) {
        parts.push(`${docSummary.expiringCount} expiring soon`);
      }
      const nextHint = topUrgentDoc
        ? ` · ${topUrgentDoc.vehicle} ${topUrgentDoc.item.docType} (${topUrgentDoc.status.sublabel})`
        : '';
      return `${parts.join(' · ')}${nextHint}`;
    }
    return nextValidDoc
      ? `All ${docSummary.items.length} Good Condition · Next: ${nextValidDoc.vehicle} ${nextValidDoc.item.docType} (${nextValidDoc.status.formattedDate})`
      : `All ${docSummary.items.length} documents in Good Condition`;
  })();

  const modules: {
    id: ModuleLogoVariant;
    title: string;
    stat: string;
    statAlert?: 'danger' | 'warn';
    spanFull?: boolean;
  }[] = [
    {
      id: 'inc',
      title: 'Income',
      stat: `${MONTHS[cm - 1]?.slice(0, 3)} ${cy}: Rs ${formatCurrency(currentMonthTotal)}`,
    },
    {
      id: 'rev',
      title: 'Revenue',
      stat: `Monthly target: Rs ${formatCurrency(activeTarget)}`,
    },
    {
      id: 'mt',
      title: 'Maintenance',
      stat:
        overdueMaint.length > 0
          ? `${overdueMaint.length} overdue service alert${overdueMaint.length > 1 ? 's' : ''}`
          : `${state.mt.length} service records logged`,
      statAlert: overdueMaint.length > 0 ? 'warn' : undefined,
    },
    {
      id: 'due',
      title: 'Due List',
      stat:
        isAdmin && pendingDues > 0
          ? `${pendingDues} pending approval${pendingDues > 1 ? 's' : ''}`
          : `${Object.keys(state.dr).length} active driver ledgers`,
    },
    {
      id: 'docs',
      title: 'mParivahan',
      stat: docStatLine,
      statAlert:
        docSummary.expiredCount > 0
          ? 'danger'
          : docSummary.expiringCount > 0
          ? 'warn'
          : undefined,
    },
    {
      id: 'tracking',
      title: 'Live Tracking',
      stat: `${linkedTrackingCount} Vehicle${linkedTrackingCount === 1 ? '' : 's'} Linked`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Olive-Lime Glass Hero Card + Quick Entry */}
      <div className="glass-hero card-stagger-in rounded-2xl p-5 sm:p-6 text-white space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="pace-zap-box flex h-12 w-12 shrink-0 items-center justify-center rounded-xl shadow-inner">
              <Zap className="h-6 w-6 fill-current/20" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white leading-none">
                APNA AUTO
              </h2>
              <div className="glass-subtile inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white/90">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-emerald-400 live-dot-blink shrink-0"
                />
                <span className="tabular-nums">{monthlyActiveCount} Active</span>
              </div>
            </div>
          </div>

          {canQuickEntry ? (
            <button
              type="button"
              onClick={(e) => onNavigate('quick', { event: e })}
              onMouseEnter={() => onPrefetchPage?.('quick')}
              onFocus={() => onPrefetchPage?.('quick')}
              onTouchStart={() => onPrefetchPage?.('quick')}
              className="glass-btn-accent group inline-flex items-center gap-2.5 rounded-xl px-4 sm:px-5 py-2.5 sm:py-3 text-sm sm:text-base font-semibold text-[#0c1206] transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Zap className="h-4 w-4 sm:h-5 sm:w-5 text-[#0c1206] shrink-0" />
              <span>Quick Entry</span>
              <ArrowRight className="h-4 w-4 sm:h-5 sm:w-5 text-[#0c1206]/80 group-hover:translate-x-0.5 transition-transform shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => onNavigate('quick', { event: e })}
              onMouseEnter={() => onPrefetchPage?.('quick')}
              onFocus={() => onPrefetchPage?.('quick')}
              onTouchStart={() => onPrefetchPage?.('quick')}
              className="inline-flex items-center gap-2.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-lime-100/90 hover:bg-white/15 transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Lock className="h-4 w-4 shrink-0" />
              <span>View Only Mode</span>
            </button>
          )}
        </div>

        {/* Current Month Overview + Growth + Target Progress Bar */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs sm:text-sm font-medium text-white/75">
              Current Month
            </span>
            {normalizedGrowthPct !== null && (
              <span
                title={combinedBadgeTitle}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums transition-colors duration-300 ${badgeToneCls}`}
              >
                {isGrowthBehind ? (
                  <TrendingDown className="h-3 w-3 shrink-0" />
                ) : (
                  <TrendingUp className="h-3 w-3 shrink-0" />
                )}
                <span>
                  {isGrowthBehind ? '-' : '+'}
                  {Math.abs(normalizedGrowthPct).toFixed(1)}%
                </span>
              </span>
            )}
          </div>

          <div className="flex items-end justify-between gap-3">
            <span className="font-mono text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-white leading-none">
              <OdometerNumber value={currentMonthTotal} />
            </span>
            <span className="pace-pct-label font-mono text-xs sm:text-sm font-semibold tabular-nums leading-none pb-0.5">
              {targetPctLabel}
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={Math.round(targetProgressWidth)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Monthly target completion ${targetPctLabel}`}
            className="h-2.5 w-full overflow-hidden rounded-full bg-white/12"
          >
            <div
              className="h-full rounded-full pace-progress-bar transition-[width] duration-700 ease-out"
              style={{ width: `${barMounted ? targetProgressWidth : 0}%` }}
            />
          </div>
        </div>
      </div>

      {/* Module Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {modules.map((mod, idx) => {
          const statClass =
            mod.statAlert === 'danger'
              ? 'text-rose-600 dark:text-rose-400 font-semibold'
              : mod.statAlert === 'warn'
              ? 'text-amber-600 dark:text-amber-400 font-semibold'
              : 'text-slate-700 dark:text-slate-300';
          return (
            <button
              key={mod.id}
              type="button"
              style={{ animationDelay: `${20 + idx * 25}ms` }}
              onClick={(e) =>
                onNavigate(
                  mod.id,
                  mod.id === 'inc' ? { ym: activeYm, event: e } : { event: e }
                )
              }
              onMouseEnter={() => onPrefetchPage?.(mod.id)}
              onFocus={() => onPrefetchPage?.(mod.id)}
              onTouchStart={() => onPrefetchPage?.(mod.id)}
              className={`glass-panel glass-card-interactive card-stagger-in group text-left rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer ${
                mod.spanFull ? 'sm:col-span-2' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <ModuleLogo
                  variant={mod.id}
                  size="lg"
                  paceMix={pace.mix}
                  className="transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-2"
                />
                <ArrowRight className="h-4 w-4 text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white group-hover:translate-x-0.5 transition-all" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-950 dark:text-white">
                  {mod.title}
                </h3>
              </div>
              <div
                className={`border-t border-slate-200/80 dark:border-slate-700/70 pt-3 text-xs font-mono font-medium tabular-nums ${statClass}`}
              >
                {mod.stat}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
