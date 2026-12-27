import { useEffect, useState, type SyntheticEvent } from 'react';
import {
  Zap,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Eye,
  EyeOff,
  Clock,
  Check,
  X,
  AlertTriangle,
  WifiOff,
  Lock,
  UserPlus,
} from 'lucide-react';
import type {
  AppState,
  FleetMemberRecord,
  FleetNotificationRecord,
  PageView,
  PendingIncomeSubmission,
  UserRole,
  VehicleLogRecord,
  ViewerBannerConfig,
} from '../types/fleet';
import {
  MONTHS,
  formatCurrency,
  getLocalYm,
  getTargetForMonth,
  ikey,
  maskCurrency,
} from '../data/seed';
import { getSortedVehicleDocAlerts } from '../utils/docStatus';
import { getMaintenanceAlerts } from '../utils/maintenanceStatus';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { resolveVehicleTrackingLink } from '../utils/trackingUrl';
import { computeTargetPaceMetrics, type TargetPaceMetrics } from '../utils/targetPaceColor';
import { ModuleLogo, type ModuleLogoVariant } from './ModuleLogo';
import { OdometerNumber } from './OdometerNumber';
import { ApnaAutoWordmark } from './ApnaAutoBrand';
import { PendingUsersModal } from './PendingUsersModal';
import { ViewerDashboardHero } from './ViewerDashboardHero';

interface DashboardViewProps {
  state: AppState;
  currentYm: string;
  isAdmin?: boolean;
  isViewer?: boolean;
  isManager?: boolean;
  canAccessAdmin?: boolean;
  adminCardLocked?: boolean;
  canQuickEntry: boolean;
  pace?: TargetPaceMetrics;
  privacyMode?: boolean;
  onTogglePrivacyMode?: () => void;
  pendingIncome?: PendingIncomeSubmission[];
  pendingMembers?: FleetMemberRecord[];
  offlinePendingCount?: number;
  syncingOutbox?: boolean;
  onApprovePendingIncome?: (sub: PendingIncomeSubmission) => void;
  onRejectPendingIncome?: (id: string) => void;
  onApproveMember?: (memberUid: string, displayName: string, role: UserRole) => void;
  onSetMemberBlockStatus?: (memberUid: string, displayName: string, blocked: boolean) => void;
  onRemoveMember?: (memberUid: string, displayName: string) => void;
  onNavigate: (
    page: PageView,
    options?: { ym?: string; event?: SyntheticEvent }
  ) => void;
  onPrefetchPage?: (page: PageView) => void;
  viewerName?: string;
  viewerEmail?: string;
  viewerUid?: string;
  assignedVehicle?: string;
  bannerConfig?: ViewerBannerConfig;
  onRegisterVehicleOnce?: (vehicleKey: string) => Promise<void> | void;
  vehicleLogs?: Record<string, VehicleLogRecord>;
  notifications?: FleetNotificationRecord[];
}

function formatPendingMonthDay(ym: string, day: number): string {
  const [yrStr, moStr] = ym.split('-');
  const mo = Number(moStr);
  const label = MONTHS[mo - 1]?.slice(0, 3) || moStr;
  return `${String(day).padStart(2, '0')} ${label} ${yrStr}`;
}

export function DashboardView({
  state,
  currentYm: _currentYm,
  isAdmin = false,
  isViewer = false,
  isManager = false,
  canAccessAdmin,
  adminCardLocked,
  canQuickEntry,
  pace: paceProp,
  privacyMode = false,
  onTogglePrivacyMode,
  pendingIncome = [],
  pendingMembers = [],
  offlinePendingCount = 0,
  syncingOutbox = false,
  onApprovePendingIncome,
  onRejectPendingIncome,
  onApproveMember,
  onSetMemberBlockStatus,
  onRemoveMember,
  onNavigate,
  onPrefetchPage,
  viewerName = 'User',
  viewerEmail = '',
  viewerUid = '',
  assignedVehicle,
  bannerConfig,
  onRegisterVehicleOnce,
  vehicleLogs = {},
  notifications = [],
}: DashboardViewProps) {
  const [pendingUsersOpen, setPendingUsersOpen] = useState(false);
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
  const combinedBadgeTitle = privacyMode
    ? `Target pace Day ${pace.dayOfMonth}: ${pace.pctVsExpected >= 0 ? '+' : ''}${pace.pctVsExpected.toFixed(1)}%`
    : [growthTitle, targetPaceNote].filter(Boolean).join(' · ');

  const isOnline = useOnlineStatus();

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

  const maintAlerts = getMaintenanceAlerts(state.mt);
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

  const isAdminPanelUnlocked = canAccessAdmin ?? isAdmin;
  const showLockedAdminCard = adminCardLocked ?? (isViewer || isManager);

  const vehicleCard = {
    id: 'vehicle' as const,
    title: 'Vehicle',
    stat: isViewer
      ? 'Check your driving days, half days, leave & extra total'
      : 'Driver attendance, current driver & extra total record',
    spanFull: false,
  };

  const rawModules: {
    id: PageView & ModuleLogoVariant;
    logoVariant?: ModuleLogoVariant;
    title: string;
    stat: string;
    statAlert?: 'danger' | 'warn';
    spanFull?: boolean;
    locked?: boolean;
  }[] = [
    ...(isViewer ? [vehicleCard] : []),
    ...(isAdminPanelUnlocked && !showLockedAdminCard
      ? [
          {
            id: 'admin' as const,
            title: 'Admin',
            stat:
              pendingIncome.length > 0
                ? `${pendingIncome.length} pending approval${pendingIncome.length > 1 ? 's' : ''} · ${state.veh.filter((v) => v.n !== 'Other' && v.active !== false).length} active vehicles`
                : `${state.veh.filter((v) => v.n !== 'Other' && v.active !== false).length} active vehicle${state.veh.filter((v) => v.n !== 'Other' && v.active !== false).length === 1 ? '' : 's'} · Fleet & Backups`,
            statAlert: pendingIncome.length > 0 ? ('warn' as const) : undefined,
            spanFull: true,
          },
        ]
      : []),
    ...(!isViewer
      ? [
          {
            id: 'inc' as const,
            logoVariant: 'rev' as const,
            title: 'Income',
            stat: privacyMode
              ? `${MONTHS[cm - 1]?.slice(0, 3)} ${cy}: ${maskCurrency(currentMonthTotal)}`
              : `${MONTHS[cm - 1]?.slice(0, 3)} ${cy}: Rs ${formatCurrency(currentMonthTotal)}`,
            locked: false,
          },
        ]
      : []),
    {
      id: 'mt',
      title: 'Maintenance',
      stat:
        maintAlerts.overdue.length > 0
          ? `${maintAlerts.overdue.length} overdue service alert${maintAlerts.overdue.length > 1 ? 's' : ''}`
          : maintAlerts.dueSoon.length > 0
            ? `${maintAlerts.dueSoon.length} service due within 7 days`
            : `${state.mt.length} service records logged`,
      statAlert:
        maintAlerts.overdue.length > 0
          ? 'danger'
          : maintAlerts.dueSoon.length > 0
            ? 'warn'
            : undefined,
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
      spanFull: false,
    },
    {
      id: 'due',
      title: 'Due List',
      stat:
        isAdmin && pendingDues > 0
          ? `${pendingDues} pending approval${pendingDues > 1 ? 's' : ''}`
          : `${Object.keys(state.dr).length} active driver ledgers`,
    },
    ...(!isViewer
      ? [
          {
            id: 'tracking' as const,
            title: 'Live Tracking',
            stat: `${linkedTrackingCount} Vehicle${linkedTrackingCount === 1 ? '' : 's'} Linked`,
          },
          { ...vehicleCard, spanFull: false },
        ]
      : []),
    ...(showLockedAdminCard && !isViewer
      ? [
          {
            id: 'admin' as const,
            title: 'Admin',
            stat: '',
            spanFull: true,
            locked: true,
          },
        ]
      : []),
  ];

  // Keep every unlocked card at the top and hide locked modules completely from Viewers
  const unlockedModules = rawModules.filter((m) => !m.locked);
  const lockedModules = isViewer ? [] : rawModules.filter((m) => m.locked);
  const modules = [...unlockedModules, ...lockedModules];

  // Count how many pending submissions share the same (ym, day, vehicle)
  const pendingCellCounts = pendingIncome.reduce<Record<string, number>>((acc, item) => {
    const k = `${item.ym}|${item.day}|${item.vehicle}`;
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {/* Olive-Lime Glass Hero Card + Quick Entry */}
      {isViewer ? (
        <ViewerDashboardHero
          state={state}
          vehicleLogs={vehicleLogs}
          notifications={notifications}
          viewerName={viewerName}
          viewerEmail={viewerEmail}
          uid={viewerUid}
          assignedVehicle={assignedVehicle}
          bannerConfig={bannerConfig}
          onRegisterVehicleOnce={onRegisterVehicleOnce}
          offlinePendingCount={offlinePendingCount}
          syncingOutbox={syncingOutbox}
          onNavigate={(p) => onNavigate(p)}
        />
      ) : (
      <div className="glass-hero card-stagger-in rounded-2xl p-5 sm:p-6 text-white space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0 space-y-2.5">
              <div className="flex items-center gap-3">
                <h2 className="leading-none shrink-0 flex items-center py-1">
                  <span className="sr-only">Apna360</span>
                  <ApnaAutoWordmark onDark className="h-[21px] sm:h-[24px] w-auto" />
                </h2>
                {pendingMembers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPendingUsersOpen(true)}
                    aria-label={`${pendingMembers.length} pending access request${pendingMembers.length > 1 ? 's' : ''}`}
                    title={`${pendingMembers.length} new user${pendingMembers.length > 1 ? 's' : ''} waiting for approval — tap to review`}
                    className="relative inline-flex h-8 w-8 items-center justify-center rounded-xl border border-amber-300/75 bg-amber-400/20 text-amber-200 hover:bg-amber-400/35 hover:text-white shadow-[0_0_16px_rgba(251,191,36,0.35)] transition-all cursor-pointer shrink-0"
                  >
                    <UserPlus className="h-4 w-4" />
                    <span className="absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold leading-none text-white ring-2 ring-[#11190c] tabular-nums">
                      {pendingMembers.length > 99 ? '99+' : pendingMembers.length}
                    </span>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isOnline ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/45 bg-amber-500/25 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100"
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-amber-300 live-dot-blink shrink-0"
                    />
                    <span className="tabular-nums">
                      {offlinePendingCount > 0
                        ? `Offline Mode · ${offlinePendingCount} ${offlinePendingCount === 1 ? 'entry' : 'entries'} held`
                        : 'Offline Mode · All data cached & ready'}
                    </span>
                  </div>
                ) : syncingOutbox && offlinePendingCount > 0 ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/45 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-100"
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-emerald-300 live-dot-blink shrink-0"
                    />
                    <span className="tabular-nums">
                      Syncing {offlinePendingCount} offline {offlinePendingCount === 1 ? 'entry' : 'entries'}…
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="glass-subtile inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white/90">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full bg-emerald-400 live-dot-blink shrink-0"
                      />
                      <span className="tabular-nums">{monthlyActiveCount} Active</span>
                    </div>
                    {offlinePendingCount > 0 && (
                      <div className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                        <WifiOff className="h-3 w-3 shrink-0" />
                        <span className="tabular-nums">{offlinePendingCount} Held</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {canQuickEntry && (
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
          )}
        </div>

        {/* Current Month Overview + Eye Privacy Toggle + Target Progress Bar */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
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

            {onTogglePrivacyMode && (
              <button
                type="button"
                onClick={onTogglePrivacyMode}
                aria-label={privacyMode ? 'Show sensitive figures' : 'Hide sensitive figures'}
                title={privacyMode ? 'Show sensitive numbers' : 'Hide sensitive numbers (Privacy Mode)'}
                className={`inline-flex h-8 w-8 items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  privacyMode
                    ? 'text-amber-200 hover:text-amber-100'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                {privacyMode ? (
                  <EyeOff className="h-4 w-4 shrink-0" />
                ) : (
                  <Eye className="h-4 w-4 shrink-0" />
                )}
              </button>
            )}
          </div>

          <div className="flex items-end justify-between gap-3">
            <span className="font-mono text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-white leading-none">
              {privacyMode ? maskCurrency(currentMonthTotal) : <OdometerNumber value={currentMonthTotal} />}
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
      )}

      {/* Owner Pending Income Approval & Dual-Entry Conflict Queue */}
      {isAdmin && !privacyMode && pendingIncome.length > 0 && (
        <div className="glass-panel rounded-2xl border-amber-500/40 bg-amber-500/8 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-300">
                <Clock className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Pending Income Approvals ({pendingIncome.length})
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Submissions wait here before showing on the official Dashboard. Approve the entry you want to publish.
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-950/50">
            {pendingIncome.map((sub) => {
              const existingAmt = state.inc[sub.ym]?.[ikey(sub.day, sub.vehicle)];
              const cellCount = pendingCellCounts[`${sub.ym}|${sub.day}|${sub.vehicle}`] || 1;
              const isConflict = existingAmt != null || cellCount > 1;
              return (
                <div
                  key={sub.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                        {sub.vehicle}
                      </span>
                      <span className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-300 tabular-nums">
                        Rs {formatCurrency(sub.amount)}
                      </span>
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {formatPendingMonthDay(sub.ym, sub.day)}
                      </span>
                      {sub.submittedOffline && (
                        <span className="inline-flex items-center gap-1 rounded bg-teal-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                          <WifiOff className="h-3 w-3" />
                          Offline Sync
                        </span>
                      )}
                      {isConflict && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                          <AlertTriangle className="h-3 w-3" />
                          {existingAmt != null
                            ? `Already Rs ${formatCurrency(existingAmt)} on Dashboard`
                            : `${cellCount} competing entries`}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Submitted by <strong className="text-slate-700 dark:text-slate-200">{sub.submittedByName}</strong> via {sub.source}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {onApprovePendingIncome && (
                      <button
                        type="button"
                        onClick={() => onApprovePendingIncome(sub)}
                        className="inline-flex items-center gap-1 rounded-lg glass-btn-accent px-3 py-1.5 text-xs font-semibold text-[#0c1206] cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                    )}
                    {onRejectPendingIncome && (
                      <button
                        type="button"
                        onClick={() => onRejectPendingIncome(sub.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-300/80 dark:border-red-900/60 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Dismiss</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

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
              onMouseEnter={() => !mod.locked && onPrefetchPage?.(mod.id)}
              onFocus={() => !mod.locked && onPrefetchPage?.(mod.id)}
              onTouchStart={() => !mod.locked && onPrefetchPage?.(mod.id)}
              className={`glass-panel glass-card-interactive card-stagger-in group text-left rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer ${
                mod.spanFull ? 'sm:col-span-2' : ''
              } ${mod.locked ? 'opacity-80' : ''}`}
            >
              <div className="flex items-start justify-between gap-4">
                <ModuleLogo
                  variant={mod.logoVariant || mod.id}
                  size="lg"
                  paceMix={pace.mix}
                  className={
                    mod.locked
                      ? 'opacity-80'
                      : 'transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-2'
                  }
                />
                {mod.locked ? (
                  <span
                    aria-label="Restricted"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/15 bg-slate-200/60 dark:bg-white/5 text-slate-600 dark:text-slate-300"
                  >
                    <Lock className="h-3.5 w-3.5" />
                  </span>
                ) : (
                  <ArrowRight className="h-4 w-4 text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-950 dark:text-white">
                  {mod.title}
                </h3>
              </div>
              {mod.stat && (
                <div
                  className={`border-t border-slate-200/80 dark:border-slate-700/70 pt-3 text-xs font-mono font-medium tabular-nums ${statClass}`}
                >
                  {mod.stat}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {pendingMembers.length > 0 || pendingUsersOpen ? (
        <PendingUsersModal
          open={pendingUsersOpen}
          onClose={() => setPendingUsersOpen(false)}
          pendingMembers={pendingMembers}
          onApproveMember={onApproveMember}
          onSetMemberBlockStatus={onSetMemberBlockStatus}
          onRemoveMember={onRemoveMember}
          onOpenUsersPage={() => onNavigate('users')}
        />
      ) : null}
    </div>
  );
}

