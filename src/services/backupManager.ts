import { applyHistoricalImports, getLocalDateStr } from '../data/seed';
import type {
  AppState,
  BackupSource,
  BackupSummaryCounts,
  BackupTrigger,
  FleetBackupMeta,
  FleetBackupSnapshot,
} from '../types/fleet';

const LOCAL_SNAPSHOTS_KEY = 'va_backup_snapshots_v1';
const LOCAL_AUTO_BACKUP_KEY = 'va_auto_backup_2am_v1';
const LOCAL_LAST_UPDATED_KEY = 'va_last_updated_ms_v1';
const MAX_LOCAL_SNAPSHOTS = 10;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function formatIstDateTime(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) {
    return 'Not recorded yet';
  }
  try {
    const formatted = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ms));
    return `${formatted} IST`;
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function getIstParts(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateStr: string;
} {
  const istShifted = new Date(now.getTime() + IST_OFFSET_MS);
  const year = istShifted.getUTCFullYear();
  const month = istShifted.getUTCMonth() + 1;
  const day = istShifted.getUTCDate();
  const hour = istShifted.getUTCHours();
  const minute = istShifted.getUTCMinutes();
  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, minute, dateStr };
}

export function getLatest2AmIstSlot(now: Date = new Date()): {
  slotKey: string;
  scheduledAtMs: number;
} {
  const parts = getIstParts(now);
  const today2AmMs =
    Date.UTC(parts.year, parts.month - 1, parts.day, 2, 0, 0, 0) - IST_OFFSET_MS;
  if (now.getTime() >= today2AmMs) {
    return { slotKey: parts.dateStr, scheduledAtMs: today2AmMs };
  }
  const yesterday2AmMs = today2AmMs - 24 * 60 * 60 * 1000;
  const yParts = getIstParts(new Date(yesterday2AmMs));
  return { slotKey: yParts.dateStr, scheduledAtMs: yesterday2AmMs };
}

export function getNext2AmIstInfo(now: Date = new Date()): {
  nextAtMs: number;
  delayMs: number;
  label: string;
} {
  const parts = getIstParts(now);
  const today2AmMs =
    Date.UTC(parts.year, parts.month - 1, parts.day, 2, 0, 0, 0) - IST_OFFSET_MS;
  const isToday = now.getTime() < today2AmMs;
  const nextAtMs = isToday ? today2AmMs : today2AmMs + 24 * 60 * 60 * 1000;
  return {
    nextAtMs,
    delayMs: Math.max(1000, nextAtMs - now.getTime()),
    label: isToday ? 'Today, 02:00 AM IST' : 'Tomorrow, 02:00 AM IST',
  };
}

export function computeBackupSummary(state: AppState): BackupSummaryCounts {
  const vehicles = (state.veh || []).filter((v) => v && v.n && v.n !== 'Other').length;
  const incEntries = Object.entries(state.inc || {});
  let incomeMonths = 0;
  let totalIncome = 0;
  for (const [, monthMap] of incEntries) {
    const vals = Object.values(monthMap || {});
    if (vals.length > 0) incomeMonths += 1;
    for (const val of vals) {
      totalIncome += Number(val) || 0;
    }
  }
  const maintenance = (state.mt || []).length;
  const dueEntries = Object.values(state.dr || {}).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0
  );
  const docs = Object.keys(state.docs || {}).length;
  return {
    vehicles,
    incomeMonths,
    maintenance,
    dueEntries,
    docs,
    totalIncome: Math.round(totalIncome),
  };
}

export function compactStateForSnapshot(state: AppState): AppState {
  const cleanInc: Record<string, Record<string, number>> = {};
  for (const [ym, map] of Object.entries(state.inc || {})) {
    if (!/^\d{4}-\d{2}$/.test(ym) || !map) continue;
    const cleanMap: Record<string, number> = {};
    for (const [k, v] of Object.entries(map)) {
      const num = Number(v);
      if (Number.isFinite(num) && num >= 0) {
        cleanMap[k] = num;
      }
    }
    if (Object.keys(cleanMap).length > 0) {
      cleanInc[ym] = cleanMap;
    }
  }

  const cleanMt = (state.mt || []).slice(0, 1000).map((row) => ({
    ...(row.id ? { id: row.id } : {}),
    v: String(row.v || ''),
    d: String(row.d || ''),
    p: Number(row.p) || 0,
    c: Number(row.c) || 0,
    b: String(row.b || ''),
    l: Number(row.l) || 5000,
    lm: Math.max(1, Math.min(60, Math.round(Number(row.lm) || 2))),
    g: String(row.g || ''),
    k: Number(row.k) || 0,
    y: row.y === 'Yes' ? ('Yes' as const) : ('No' as const),
    ph: '', // Strip large base64 odometer photos so cloud & local snapshots remain fast and under size limits
  }));

  const cleanDr: Record<string, AppState['dr'][string]> = {};
  for (const [driver, list] of Object.entries(state.dr || {})) {
    cleanDr[driver] = (list || []).map((entry) => ({
      ...(entry.id ? { id: entry.id } : {}),
      d: String(entry.d || ''),
      du: Number(entry.du) || 0,
      re: Number(entry.re) || 0,
      r: String(entry.r || ''),
      ok: Boolean(entry.ok),
    }));
  }

  const cleanDocs: NonNullable<AppState['docs']> = {};
  for (const [key, rec] of Object.entries(state.docs || {})) {
    if (!rec) continue;
    cleanDocs[key] = {
      vehicle: String(rec.vehicle || key),
      ...(rec.detectedNumber ? { detectedNumber: rec.detectedNumber } : {}),
      ...(rec.rcStatus ? { rcStatus: rec.rcStatus } : {}),
      ...(rec.vehicleClass ? { vehicleClass: rec.vehicleClass } : {}),
      ...(rec.fuelType ? { fuelType: rec.fuelType } : {}),
      ...(rec.vehicleAge ? { vehicleAge: rec.vehicleAge } : {}),
      ...(rec.registrationDate ? { registrationDate: rec.registrationDate } : {}),
      updatedAt: String(rec.updatedAt || ''),
      ...(rec.hasImage === true ? { hasImage: true } : {}),
      ...(typeof rec.imageByteSize === 'number' && Number.isFinite(rec.imageByteSize) && rec.imageByteSize >= 0
        ? { imageByteSize: Math.round(rec.imageByteSize) }
        : {}),
      items: Array.isArray(rec.items) ? rec.items : [],
    };
  }

  return {
    target: Number(state.target) || 30000,
    targetHistory: state.targetHistory ? { ...state.targetHistory } : {},
    veh: (state.veh || []).map((v) => ({ ...v })),
    inc: cleanInc,
    mt: cleanMt,
    dr: cleanDr,
    docs: cleanDocs,
    qf: state.qf ? { v: [...state.qf.v], a: [...state.qf.a] } : { v: [], a: [] },
    set: state.set ? { ...state.set } : { theme: 'dark', fs: 15 },
  };
}

export function defaultLabelForTrigger(trigger: BackupTrigger): string {
  switch (trigger) {
    case 'auto_2am':
      return 'Daily Auto-Backup (2:00 AM IST)';
    case 'catchup':
      return 'Missed 2:00 AM Catch-up Snapshot';
    case 'pre_restore':
      return 'Pre-Restore Safety Snapshot';
    case 'pre_reset':
      return 'Pre-Reset Safety Snapshot';
    default:
      return 'Manual Snapshot';
  }
}

export function triggerBadgeLabel(trigger: BackupTrigger): string {
  switch (trigger) {
    case 'auto_2am':
      return '2:00 AM Auto';
    case 'catchup':
      return 'Catch-up';
    case 'pre_restore':
      return 'Pre-Restore';
    case 'pre_reset':
      return 'Pre-Reset';
    default:
      return 'Manual';
  }
}

export function buildBackupSnapshot(params: {
  state: AppState;
  trigger: BackupTrigger;
  source: BackupSource;
  label?: string;
  scheduleSlot?: string;
  createdBy: string;
  createdByName: string;
  nowMs?: number;
}): FleetBackupSnapshot {
  const nowMs = params.nowMs ?? Date.now();
  const invertedTs = String(Math.max(0, 9999999999999 - nowMs)).padStart(13, '0');
  const rand = Math.random().toString(36).slice(2, 7);
  const compact = compactStateForSnapshot(params.state);
  return {
    id: `bak_0_${invertedTs}_${rand}`,
    version: 1,
    label: (params.label || defaultLabelForTrigger(params.trigger)).slice(0, 120),
    trigger: params.trigger,
    source: params.source,
    scheduleSlot: (params.scheduleSlot || '').slice(0, 16),
    createdAtMs: nowMs,
    createdBy: params.createdBy.slice(0, 128),
    createdByName: (params.createdByName || 'Member').slice(0, 80),
    summary: computeBackupSummary(compact),
    data: compact,
  };
}

export function loadLocalSnapshots(): FleetBackupSnapshot[] {
  try {
    const raw = localStorage.getItem(LOCAL_SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FleetBackupSnapshot =>
          Boolean(item && typeof item === 'object' && item.id && item.data && item.createdAtMs)
      )
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

function persistLocalSnapshots(list: FleetBackupSnapshot[]): void {
  let trimmed = list.slice(0, MAX_LOCAL_SNAPSHOTS);
  while (trimmed.length > 0) {
    try {
      localStorage.setItem(LOCAL_SNAPSHOTS_KEY, JSON.stringify(trimmed));
      return;
    } catch {
      // Storage quota tight — drop oldest snapshot and retry
      trimmed = trimmed.slice(0, trimmed.length - 1);
    }
  }
}

export function saveLocalSnapshot(snapshot: FleetBackupSnapshot): FleetBackupSnapshot[] {
  const existing = loadLocalSnapshots().filter((s) => s.id !== snapshot.id);
  const next = [snapshot, ...existing].sort((a, b) => b.createdAtMs - a.createdAtMs);
  persistLocalSnapshots(next);
  touchLocalUpdatedAt(snapshot.createdAtMs);
  return loadLocalSnapshots();
}

export function deleteLocalSnapshot(id: string): FleetBackupSnapshot[] {
  const next = loadLocalSnapshots().filter((s) => s.id !== id);
  persistLocalSnapshots(next);
  return next;
}

export function loadLocalAutoBackup2Am(): boolean {
  try {
    const raw = localStorage.getItem(LOCAL_AUTO_BACKUP_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveLocalAutoBackup2Am(enabled: boolean): void {
  try {
    localStorage.setItem(LOCAL_AUTO_BACKUP_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage write errors
  }
}

export function getLastLocalUpdatedAt(): number | null {
  try {
    const raw = Number(localStorage.getItem(LOCAL_LAST_UPDATED_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  } catch {
    return null;
  }
}

export function touchLocalUpdatedAt(ms: number = Date.now()): void {
  try {
    localStorage.setItem(LOCAL_LAST_UPDATED_KEY, String(ms));
  } catch {
    // Ignore storage write errors
  }
}

export function mergeCloudAndLocalSnapshots(
  cloudSnaps: FleetBackupSnapshot[],
  localSnaps: FleetBackupSnapshot[]
): FleetBackupSnapshot[] {
  const byId = new Map<string, FleetBackupSnapshot>();
  for (const snap of localSnaps) {
    byId.set(snap.id, snap);
  }
  for (const snap of cloudSnaps) {
    byId.set(snap.id, { ...snap, source: 'cloud' });
  }
  return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function computeBackupHealthStatus(params: {
  cloudSnaps: FleetBackupSnapshot[];
  localSnaps: FleetBackupSnapshot[];
  cloudMeta: FleetBackupMeta;
  autoBackup2Am: boolean;
  now?: Date;
}): {
  latestBackupAt: number | null;
  latestUpdatedAt: number | null;
  latestSource: BackupSource | 'none';
  latestTrigger: BackupTrigger | null;
  latestSnapshot: FleetBackupSnapshot | null;
  missedScheduledRun: boolean;
  missedCloudRun: boolean;
  latest2AmSlotKey: string;
  next2AmLabel: string;
} {
  const now = params.now ?? new Date();
  const merged = mergeCloudAndLocalSnapshots(params.cloudSnaps, params.localSnaps);
  const newestMerged = merged[0] || null;
  const cloudMetaAt = params.cloudMeta.lastBackupAt;

  let latestBackupAt: number | null = newestMerged?.createdAtMs ?? null;
  let latestSource: BackupSource | 'none' = newestMerged ? newestMerged.source : 'none';
  let latestTrigger: BackupTrigger | null = newestMerged?.trigger ?? null;

  if (cloudMetaAt && (!latestBackupAt || cloudMetaAt >= latestBackupAt)) {
    latestBackupAt = cloudMetaAt;
    latestSource = 'cloud';
    latestTrigger = params.cloudMeta.lastBackupTrigger || latestTrigger;
  }

  const localUpdatedAt = getLastLocalUpdatedAt();
  const fleetUpdatedAt = params.cloudMeta.fleetUpdatedAt;
  const latestUpdatedAt =
    [fleetUpdatedAt, localUpdatedAt, latestBackupAt]
      .filter((v): v is number => typeof v === 'number' && v > 0)
      .sort((a, b) => b - a)[0] ?? null;

  const latestSlot = getLatest2AmIstSlot(now);
  const coveredCloud =
    params.cloudMeta.lastBackupSlot === latestSlot.slotKey ||
    params.cloudSnaps.some((s) => s.scheduleSlot === latestSlot.slotKey);
  const coveredLocal = params.localSnaps.some((s) => s.scheduleSlot === latestSlot.slotKey);
  const missedScheduledRun = params.autoBackup2Am && !coveredCloud && !coveredLocal;
  const missedCloudRun = params.autoBackup2Am && !coveredCloud;

  const nextInfo = getNext2AmIstInfo(now);

  return {
    latestBackupAt,
    latestUpdatedAt,
    latestSource,
    latestTrigger,
    latestSnapshot: newestMerged,
    missedScheduledRun,
    missedCloudRun,
    latest2AmSlotKey: latestSlot.slotKey,
    next2AmLabel: nextInfo.label,
  };
}

/** Computes a deterministic FNV-1a 32-bit hex integrity checksum for backup verification. */
export function computeBackupChecksum(data: unknown): string {
  const serialized = JSON.stringify(data) ?? '';
  let hash = 0x811c9dc5;
  for (let i = 0; i < serialized.length; i++) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function exportBackupAsJson(
  state: AppState,
  meta?: { label?: string; source?: BackupSource; createdAtMs?: number }
): void {
  const nowMs = meta?.createdAtMs ?? Date.now();
  const checksum = computeBackupChecksum(state);
  const payload = {
    schema: 'apna-auto-backup-v1',
    version: 1,
    exportedAtIso: new Date(nowMs).toISOString(),
    exportedAtIst: formatIstDateTime(nowMs),
    source: meta?.source || 'local',
    label: meta?.label || 'Manual JSON Export',
    checksum,
    summary: computeBackupSummary(state),
    data: state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `apna360-backup-${getLocalDateStr(new Date(nowMs))}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(raw: unknown): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function csvRow(cells: unknown[]): string {
  return cells.map(escapeCsvCell).join(',');
}

export function exportBackupAsCsv(state: AppState): void {
  const summary = computeBackupSummary(state);
  const nowMs = Date.now();
  const lines: string[] = [];

  lines.push(csvRow(['Apna360 BACKUP EXPORT', formatIstDateTime(nowMs)]));
  lines.push(
    csvRow([
      'Current Monthly Target (Rs)',
      state.target,
      'Vehicles',
      summary.vehicles,
      'Income Months',
      summary.incomeMonths,
      'Total Recorded Income (Rs)',
      summary.totalIncome,
      'Maintenance Logs',
      summary.maintenance,
      'Due Entries',
      summary.dueEntries,
      'mParivahan Records',
      summary.docs,
    ])
  );
  lines.push('');

  lines.push(csvRow(['[VEHICLES]']));
  lines.push(csvRow(['Vehicle', 'Daily Amount (Rs)', 'Status', 'Linked Gmail', 'Tracking URL']));
  for (const v of state.veh || []) {
    if (!v || !v.n || v.n === 'Other') continue;
    lines.push(
      csvRow([
        v.n,
        v.e,
        v.active === false ? 'Deactivated' : 'Active',
        v.linkedGmail || '',
        v.trackingUrl || '',
      ])
    );
  }
  lines.push('');

  if (state.targetHistory && Object.keys(state.targetHistory).length > 0) {
    lines.push(csvRow(['[MONTHLY TARGET HISTORY]']));
    lines.push(csvRow(['Effective Month', 'Target (Rs)']));
    for (const [ym, amt] of Object.entries(state.targetHistory).sort(([a], [b]) =>
      a.localeCompare(b)
    )) {
      lines.push(csvRow([ym, amt]));
    }
    lines.push('');
  }

  lines.push(csvRow(['[INCOME LEDGER]']));
  lines.push(csvRow(['Month (YYYY-MM)', 'Day', 'Vehicle', 'Amount (Rs)']));
  for (const ym of Object.keys(state.inc || {}).sort()) {
    const map = state.inc[ym] || {};
    const rows = Object.entries(map)
      .map(([k, val]) => {
        const [dStr, veh] = k.split('|');
        return { day: Number(dStr), veh: veh || '', amt: Number(val) || 0 };
      })
      .filter((r) => r.day > 0 && r.veh && r.veh !== 'Other')
      .sort((a, b) => (a.day !== b.day ? a.day - b.day : a.veh.localeCompare(b.veh)));
    for (const r of rows) {
      lines.push(csvRow([ym, r.day, r.veh, r.amt]));
    }
  }
  lines.push('');

  lines.push(csvRow(['[MAINTENANCE LOG]']));
  lines.push(
    csvRow([
      'Vehicle',
      'Date',
      'Past KM',
      'Current KM',
      'Oil Brand / Part',
      'Next Limit KM',
      'Next Limit (Months)',
      'Garage',
      'Cost (Rs)',
      'Oil Changed',
    ])
  );
  for (const m of state.mt || []) {
    lines.push(
      csvRow([m.v, m.d, m.p, m.c, m.b, m.l, m.lm || 2, m.g, m.k, m.y])
    );
  }
  lines.push('');

  lines.push(csvRow(['[DUE & RECOVERY LEDGER]']));
  lines.push(csvRow(['Driver / Ledger', 'Date', 'Due (Rs)', 'Recovery (Rs)', 'Remarks', 'Status']));
  for (const [driver, entries] of Object.entries(state.dr || {}).sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    for (const entry of entries || []) {
      lines.push(
        csvRow([
          driver,
          entry.d,
          entry.du,
          entry.re,
          entry.r,
          entry.ok ? 'Approved' : 'Pending',
        ])
      );
    }
  }
  lines.push('');

  lines.push(csvRow(['[MPARIVAHAN DOCUMENTS]']));
  lines.push(
    csvRow(['Plate Key', 'Vehicle', 'RC Status', 'Document Type', 'Valid Upto', 'Updated Date'])
  );
  for (const [key, rec] of Object.entries(state.docs || {})) {
    for (const item of rec.items || []) {
      lines.push(
        csvRow([
          key,
          rec.detectedNumber || rec.vehicle || key,
          rec.rcStatus || '',
          item.docType,
          item.validUpto,
          rec.updatedAt || '',
        ])
      );
    }
  }

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `apna360-ledger-${getLocalDateStr(new Date(nowMs))}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedBackupJson(rawText: string): {
  state: AppState;
  summary: BackupSummaryCounts;
  exportedAtIst: string | null;
} {
  const parsedRaw = JSON.parse(rawText) as Record<string, unknown>;
  const isEnvelope =
    parsedRaw &&
    typeof parsedRaw === 'object' &&
    !Array.isArray(parsedRaw) &&
    parsedRaw.schema === 'apna-auto-backup-v1' &&
    parsedRaw.data &&
    typeof parsedRaw.data === 'object';

  const candidate = (isEnvelope ? parsedRaw.data : parsedRaw) as Partial<AppState>;
  if (
    isEnvelope &&
    typeof parsedRaw.checksum === 'string' &&
    parsedRaw.checksum.startsWith('fnv1a_')
  ) {
    const actualChecksum = computeBackupChecksum(parsedRaw.data);
    if (actualChecksum !== parsedRaw.checksum) {
      throw new Error(
        'Backup integrity check failed (file may be corrupted or modified). Restore cancelled.'
      );
    }
  }
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    Array.isArray(candidate) ||
    !Array.isArray(candidate.veh) ||
    !candidate.inc ||
    typeof candidate.inc !== 'object' ||
    Array.isArray(candidate.inc)
  ) {
    throw new Error('Invalid backup JSON format. Select a valid Apna360 backup file.');
  }

  const validVehicles = candidate.veh.filter(
    (v) => v && typeof v === 'object' && typeof v.n === 'string' && v.n.trim() && v.n !== 'Other'
  );
  if (validVehicles.length === 0) {
    throw new Error('Backup file must include at least one valid vehicle.');
  }

  const cleanBackup: AppState = {
    target:
      Number.isFinite(Number(candidate.target)) && Number(candidate.target) >= 0
        ? Math.round(Number(candidate.target))
        : 30000,
    ...(candidate.targetHistory && typeof candidate.targetHistory === 'object'
      ? { targetHistory: candidate.targetHistory }
      : {}),
    veh: validVehicles,
    inc: candidate.inc,
    mt: Array.isArray(candidate.mt)
      ? candidate.mt.filter((row) => row && typeof row === 'object')
      : [],
    dr:
      candidate.dr && typeof candidate.dr === 'object' && !Array.isArray(candidate.dr)
        ? candidate.dr
        : {},
    docs:
      candidate.docs && typeof candidate.docs === 'object' && !Array.isArray(candidate.docs)
        ? candidate.docs
        : {},
    qf:
      candidate.qf && Array.isArray(candidate.qf.v) && Array.isArray(candidate.qf.a)
        ? candidate.qf
        : { v: validVehicles.map((v) => v.n), a: [200, 380, 400, 450] },
    set:
      candidate.set && typeof candidate.set === 'object'
        ? {
            theme: candidate.set.theme === 'light' ? 'light' : 'dark',
            fs:
              Number.isFinite(Number(candidate.set.fs)) &&
              Number(candidate.set.fs) >= 12 &&
              Number(candidate.set.fs) <= 20
                ? Number(candidate.set.fs)
                : 15,
          }
        : { theme: 'dark', fs: 15 },
  };

  applyHistoricalImports(cleanBackup);
  const summary = computeBackupSummary(cleanBackup);
  const exportedAtIst =
    isEnvelope && typeof parsedRaw.exportedAtIst === 'string'
      ? parsedRaw.exportedAtIst
      : null;

  return { state: cleanBackup, summary, exportedAtIst };
}
