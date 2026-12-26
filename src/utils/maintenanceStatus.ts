import type { FleetNotificationRecord, MaintenanceEntry } from '../types/fleet';
import { formatDocDate, parseIsoDateLocal } from './docStatus';
import { getLocalDateStr } from '../data/seed';

export const DEFAULT_MAINTENANCE_LIMIT_KM = 5000;
export const DEFAULT_MAINTENANCE_LIMIT_MONTHS = 2;
export const MAINTENANCE_WARN_DAYS = 7;

export type MaintenanceAlertStatus = 'overdue' | 'soon' | 'ok';

export interface MaintenanceStatusEval {
  status: MaintenanceAlertStatus;
  limitKm: number;
  limitMonths: number;
  nextDueKm: number;
  nextDueDate: string | null;
  nextDueDateLabel: string;
  daysLeft: number | null;
  drivenKm: number;
  kmReached: boolean;
  label: string;
  detail: string;
}

export interface MaintenanceAlertItem {
  entry: MaintenanceEntry;
  eval: MaintenanceStatusEval;
}

export interface MaintenanceAlertsSummary {
  overdue: MaintenanceAlertItem[];
  dueSoon: MaintenanceAlertItem[];
  urgent: MaintenanceAlertItem[];
  byVehicle: Map<string, MaintenanceStatusEval>;
  latestByVehicleKey: Map<string, MaintenanceEntry>;
  latestEntryIds: Set<string>;
}

/**
 * Adds calendar months to a YYYY-MM-DD date string with safe month-end clamping
 * (e.g., 2026-12-31 + 2 months -> 2027-02-28).
 */
export function addMonthsClamped(isoDate: string, months: number): string | null {
  const base = parseIsoDateLocal(isoDate);
  if (!base) return null;
  const safeMonths = Math.max(1, Math.min(60, Math.round(months) || DEFAULT_MAINTENANCE_LIMIT_MONTHS));
  const origDay = base.getDate();
  const targetYear = base.getFullYear() + Math.floor((base.getMonth() + safeMonths) / 12);
  const targetMonth = (base.getMonth() + safeMonths) % 12;
  const lastDayOfTarget = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(origDay, lastDayOfTarget);
  const yyyy = String(targetYear);
  const mm = String(targetMonth + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Returns whole calendar days from `fromIso` to `toIso` (DST-safe via UTC midnight).
 */
export function getCalendarDaysDiff(fromIso: string, toIso: string): number | null {
  const from = parseIsoDateLocal(fromIso);
  const to = parseIsoDateLocal(toIso);
  if (!from || !to) return null;
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUtc - fromUtc) / 86400000);
}

export function getNormalizedLimitKm(entry: Pick<MaintenanceEntry, 'l'>): number {
  const n = Number(entry.l);
  return Number.isFinite(n) && n >= 100 ? Math.round(n) : DEFAULT_MAINTENANCE_LIMIT_KM;
}

export function getNormalizedLimitMonths(entry: Pick<MaintenanceEntry, 'lm'>): number {
  const n = Number(entry.lm);
  return Number.isFinite(n) && n >= 1 && n <= 60 ? Math.round(n) : DEFAULT_MAINTENANCE_LIMIT_MONTHS;
}

export function evaluateMaintenanceEntry(
  entry: MaintenanceEntry,
  todayStr: string = getLocalDateStr()
): MaintenanceStatusEval {
  const limitKm = getNormalizedLimitKm(entry);
  const limitMonths = getNormalizedLimitMonths(entry);
  const currentKm = Math.max(0, Number(entry.c) || 0);
  const pastKm = Math.max(0, Number(entry.p) || 0);
  const drivenKm = Math.max(0, currentKm - pastKm);
  const nextDueKm = currentKm + limitKm;
  const nextDueDate = addMonthsClamped(entry.d, limitMonths);
  const nextDueDateLabel = nextDueDate ? formatDocDate(nextDueDate) : '—';
  const daysLeft = nextDueDate ? getCalendarDaysDiff(todayStr, nextDueDate) : null;
  const kmReached = pastKm > 0 && drivenKm >= limitKm;

  let status: MaintenanceAlertStatus = 'ok';
  let label = 'OK';
  let detail = '';

  const kmText = `${nextDueKm.toLocaleString('en-IN')} km`;

  if (daysLeft !== null && daysLeft < 0) {
    const overdueDays = Math.abs(daysLeft);
    status = 'overdue';
    label = `Overdue by ${overdueDays}d`;
    detail = `Was due ${nextDueDateLabel} · or ${kmText}`;
  } else if (daysLeft !== null && daysLeft <= MAINTENANCE_WARN_DAYS) {
    status = 'soon';
    label = daysLeft === 0 ? 'Due today' : `Due in ${daysLeft}d`;
    detail = `${nextDueDateLabel} · or ${kmText}`;
  } else if (nextDueDate) {
    label = `Due ${nextDueDateLabel}`;
    detail = `${daysLeft !== null ? `${daysLeft}d left · ` : ''}or ${kmText}`;
  } else {
    label = `Next ${kmText}`;
    detail = `Every ${limitKm.toLocaleString('en-IN')} km or ${limitMonths}m`;
  }

  return {
    status,
    limitKm,
    limitMonths,
    nextDueKm,
    nextDueDate,
    nextDueDateLabel,
    daysLeft,
    drivenKm,
    kmReached,
    label,
    detail,
  };
}

/**
 * Picks the latest maintenance entry per vehicle by date (`d`), tie-breaking on highest KM (`c`).
 */
export function getLatestMaintenanceByVehicle(
  entries: MaintenanceEntry[]
): Map<string, MaintenanceEntry> {
  const latest = new Map<string, MaintenanceEntry>();
  for (const r of entries) {
    if (!r || !r.v) continue;
    const prev = latest.get(r.v);
    if (!prev || r.d > prev.d || (r.d === prev.d && r.c >= prev.c)) {
      latest.set(r.v, r);
    }
  }
  return latest;
}

/**
 * Builds active maintenance reminder alerts using ONLY the latest service entry per vehicle.
 * Triggers Yellow ('soon') starting 7 days before the month limit (default 2 months),
 * and Red ('overdue') once past the due date.
 */
export function getMaintenanceAlerts(
  entries: MaintenanceEntry[],
  todayStr: string = getLocalDateStr()
): MaintenanceAlertsSummary {
  const latestByVehicleKey = getLatestMaintenanceByVehicle(entries);
  const byVehicle = new Map<string, MaintenanceStatusEval>();
  const latestEntryIds = new Set<string>();
  const overdue: MaintenanceAlertItem[] = [];
  const dueSoon: MaintenanceAlertItem[] = [];

  for (const [veh, entry] of latestByVehicleKey.entries()) {
    const ev = evaluateMaintenanceEntry(entry, todayStr);
    byVehicle.set(veh, ev);
    if (entry.id) {
      latestEntryIds.add(entry.id);
    }
    if (ev.status === 'overdue') {
      overdue.push({ entry, eval: ev });
    } else if (ev.status === 'soon') {
      dueSoon.push({ entry, eval: ev });
    }
  }

  const byDaysAsc = (a: MaintenanceAlertItem, b: MaintenanceAlertItem) =>
    (a.eval.daysLeft ?? 9999) - (b.eval.daysLeft ?? 9999);

  overdue.sort(byDaysAsc);
  dueSoon.sort(byDaysAsc);

  return {
    overdue,
    dueSoon,
    urgent: [...overdue, ...dueSoon],
    byVehicle,
    latestByVehicleKey,
    latestEntryIds,
  };
}

/**
 * Converts active maintenance due/overdue reminders into virtual in-app notifications
 * so the top bell shows them with zero extra Firestore writes.
 */
export function buildMaintenanceAlertNotifications(
  alerts: MaintenanceAlertsSummary,
  todayStr: string = getLocalDateStr()
): FleetNotificationRecord[] {
  const nowMs = Date.now();
  return alerts.urgent.map((item, idx) => {
    const isOverdue = item.eval.status === 'overdue';
    const v = item.entry.v;
    const title = isOverdue
      ? `${v} · Engine Oil Overdue`
      : `${v} · Engine Oil Due Soon`;
    const body = `${item.eval.label} (${item.eval.nextDueDateLabel}) or ${item.eval.nextDueKm.toLocaleString('en-IN')} km`;
    return {
      id: `mt_due_${v.replace(/[^a-zA-Z0-9_-]/g, '_')}_${item.eval.status}_${item.entry.d}_${todayStr}`,
      fleetId: 'main',
      kind: 'maintenance' as const,
      title,
      body,
      actorUid: '',
      actorName: 'Service Reminder',
      vehicle: v,
      dateStr: item.eval.nextDueDate || item.entry.d,
      createdAt: nowMs - idx * 1000,
    };
  });
}
