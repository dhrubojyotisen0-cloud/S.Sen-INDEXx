import { MONTHS, formatCurrency, getTargetForMonth, ikey } from '../data/seed';
import type { AppState, FleetNotificationRecord } from '../types/fleet';
import { getSortedVehicleDocAlerts, type FlattenedVehicleDoc } from './docStatus';

export interface TodayIncomeEntrySummary {
  vehicle: string;
  amount: number;
  actorName?: string;
}

export interface TodayIncomeStatus {
  todayStr: string;
  dateLabel: string;
  entered: TodayIncomeEntrySummary[];
  pendingVehicles: string[];
  totalToday: number;
}

export interface RevenuePaceAlert {
  currentYm: string;
  prevYm: string;
  dayOfMonth: number;
  currentMonthShort: string;
  prevMonthShort: string;
  currentToDate: number;
  prevToDate: number;
  monthTarget: number;
  expectedTargetToDate: number;
  diffFromPrev: number;
  pctDiffFromPrev: number | null;
  isSlow: boolean;
  severity: 'ok' | 'warn' | 'danger';
  headline: string;
  detail: string;
}

export interface MparivahanUrgentSummary {
  expiredCount: number;
  expiringCount: number;
  urgentItems: FlattenedVehicleDoc[];
}

function getOrdinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function getLocalYm(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function getLocalDateStr(date: Date): string {
  return `${getLocalYm(date)}-${String(date.getDate()).padStart(2, '0')}`;
}

function sumMonthToCutoff(
  monthMap: Record<string, number> | undefined,
  cutoffDay: number
): number {
  if (!monthMap) return 0;
  let sum = 0;
  for (const [key, rawVal] of Object.entries(monthMap)) {
    const [dayPart, vehPart] = key.split('|');
    if (!vehPart || vehPart === 'Other') continue;
    const dayNum = Number(dayPart);
    const val = Number(rawVal) || 0;
    if (dayNum >= 1 && dayNum <= cutoffDay && val > 0) {
      sum += val;
    }
  }
  return sum;
}

export function computeTodayIncomeStatus(
  state: AppState,
  notifications: FleetNotificationRecord[],
  now: Date = new Date()
): TodayIncomeStatus {
  const ym = getLocalYm(now);
  const day = now.getDate();
  const todayStr = getLocalDateStr(now);
  const monthShort = MONTHS[now.getMonth()]?.slice(0, 3) || '';
  const dateLabel = `${day} ${monthShort} ${now.getFullYear()}`;
  const monthMap = state.inc[ym] || {};

  const activeVehicles = state.veh
    .filter((v) => v.active !== false && v.n !== 'Other')
    .map((v) => v.n);

  const actorByVehicle = new Map<string, string>();
  for (const n of notifications) {
    if (n.kind === 'income' && n.dateStr === todayStr && n.vehicle && !actorByVehicle.has(n.vehicle)) {
      actorByVehicle.set(n.vehicle, n.actorName);
    }
  }

  const entered: TodayIncomeEntrySummary[] = [];
  const enteredSet = new Set<string>();
  const prefix = `${day}|`;

  for (const [k, rawVal] of Object.entries(monthMap)) {
    if (!k.startsWith(prefix)) continue;
    const veh = k.slice(prefix.length);
    const amt = Number(rawVal) || 0;
    if (veh && veh !== 'Other' && amt > 0) {
      entered.push({
        vehicle: veh,
        amount: amt,
        actorName: actorByVehicle.get(veh),
      });
      enteredSet.add(veh);
    }
  }

  // Also include active vehicles ordered nicely
  entered.sort((a, b) => a.vehicle.localeCompare(b.vehicle));
  const pendingVehicles = activeVehicles.filter((v) => !enteredSet.has(v));
  const totalToday = entered.reduce((s, item) => s + item.amount, 0);

  return {
    todayStr,
    dateLabel,
    entered,
    pendingVehicles,
    totalToday,
  };
}

export function computeRevenuePaceAlert(
  state: AppState,
  now: Date = new Date()
): RevenuePaceAlert {
  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  const dayOfMonth = now.getDate();
  const currentYm = getLocalYm(now);
  const prevDate = new Date(year, monthIndex - 1, 1);
  const prevYm = getLocalYm(prevDate);

  const daysInCurrentMonth = new Date(year, monthIndex + 1, 0).getDate();
  const daysInPrevMonth = new Date(prevDate.getFullYear(), prevDate.getMonth() + 1, 0).getDate();

  const currentMonthShort = MONTHS[monthIndex]?.slice(0, 3) || '';
  const prevMonthShort = MONTHS[prevDate.getMonth()]?.slice(0, 3) || '';

  const currentToDate = sumMonthToCutoff(state.inc[currentYm], dayOfMonth);
  const prevToDate = sumMonthToCutoff(
    state.inc[prevYm],
    Math.min(dayOfMonth, daysInPrevMonth)
  );

  const monthTarget = getTargetForMonth(currentYm, state.target, state.targetHistory);
  const expectedTargetToDate =
    monthTarget > 0 ? Math.round((monthTarget / daysInCurrentMonth) * dayOfMonth) : 0;

  const diffFromPrev = currentToDate - prevToDate;
  const pctDiffFromPrev =
    prevToDate > 0 ? Math.round((diffFromPrev / prevToDate) * 100) : null;

  const behindLastMonth = prevToDate > 0 && currentToDate < prevToDate;
  const behindTargetPace =
    prevToDate === 0 && expectedTargetToDate > 0 && currentToDate < expectedTargetToDate * 0.85;

  const isSlow = behindLastMonth || behindTargetPace;
  let severity: 'ok' | 'warn' | 'danger' = 'ok';
  if (behindLastMonth) {
    severity = pctDiffFromPrev !== null && pctDiffFromPrev <= -20 ? 'danger' : 'warn';
  } else if (behindTargetPace) {
    severity = currentToDate < expectedTargetToDate * 0.65 ? 'danger' : 'warn';
  }

  const ord = getOrdinal(dayOfMonth);

  let headline = `Revenue on track (${currentMonthShort} 1–${dayOfMonth})`;
  let detail = `Rs ${formatCurrency(currentToDate)} collected till ${ord} ${currentMonthShort}`;

  if (behindLastMonth && pctDiffFromPrev !== null) {
    const absDiff = Math.abs(diffFromPrev);
    const absPct = Math.abs(pctDiffFromPrev);
    const pctLabel = absPct === 0 ? '<1%' : `${absPct}%`;
    headline = `Slow Revenue Pace · ${pctLabel} behind ${prevMonthShort}`;
    detail = `Till ${ord} ${currentMonthShort}: Rs ${formatCurrency(currentToDate)} vs Rs ${formatCurrency(prevToDate)} till ${ord} ${prevMonthShort} (Rs ${formatCurrency(absDiff)} behind).`;
  } else if (behindTargetPace) {
    const gap = Math.max(0, expectedTargetToDate - currentToDate);
    headline = `Slow Revenue Pace · Behind Monthly Target`;
    detail = `Till ${ord} ${currentMonthShort}: Rs ${formatCurrency(currentToDate)} vs expected Rs ${formatCurrency(expectedTargetToDate)} (Rs ${formatCurrency(gap)} behind target pace).`;
  } else if (prevToDate > 0) {
    const aheadLabel =
      pctDiffFromPrev === null || pctDiffFromPrev === 0 ? '<1%' : `${pctDiffFromPrev}%`;
    headline =
      diffFromPrev > 0
        ? `Revenue ahead of ${prevMonthShort} (+${aheadLabel})`
        : `Revenue matching ${prevMonthShort} pace`;
    detail = `Till ${ord} ${currentMonthShort}: Rs ${formatCurrency(currentToDate)} vs Rs ${formatCurrency(prevToDate)} till ${ord} ${prevMonthShort}.`;
  }

  return {
    currentYm,
    prevYm,
    dayOfMonth,
    currentMonthShort,
    prevMonthShort,
    currentToDate,
    prevToDate,
    monthTarget,
    expectedTargetToDate,
    diffFromPrev,
    pctDiffFromPrev,
    isSlow,
    severity,
    headline,
    detail,
  };
}

export function computeMparivahanAlerts(
  docs: AppState['docs']
): MparivahanUrgentSummary {
  const summary = getSortedVehicleDocAlerts(docs);
  return {
    expiredCount: summary.expiredCount,
    expiringCount: summary.expiringCount,
    urgentItems: summary.urgentItems,
  };
}

export function formatEntryDateShort(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const mon = MONTHS[Number(parts[1]) - 1]?.slice(0, 3) || parts[1];
  return `${Number(parts[2])} ${mon}`;
}

export function summarizeVehicleAmounts(
  dayMap: Record<string, number | null>,
  ym: string,
  day: number,
  stateInc: AppState['inc']
): Array<{ vehicle: string; amount: number }> {
  const out: Array<{ vehicle: string; amount: number }> = [];
  for (const [vehicle, amt] of Object.entries(dayMap)) {
    if (typeof amt === 'number' && amt > 0) {
      const prevAmt = stateInc[ym]?.[ikey(day, vehicle)];
      if (prevAmt !== amt) {
        out.push({ vehicle, amount: amt });
      }
    }
  }
  return out;
}
