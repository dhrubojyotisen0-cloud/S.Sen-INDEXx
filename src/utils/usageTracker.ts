import type { AppState, FleetBackupSnapshot, FleetMemberRecord } from '../types/fleet';

export const FIRESTORE_FREE_QUOTA_BYTES = 1024 * 1024 * 1024; // 1.00 GiB Spark free tier
export const LOCAL_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024; // ~5 MB typical browser cap
const USAGE_STORAGE_KEY = 'va_daily_usage_v1';
const MAX_TRACKED_DAYS = 14;

export interface DailyUsageBucket {
  date: string; // YYYY-MM-DD (local)
  reads: number;
  writes: number;
  backups: number;
  bytesSent: number;
  bytesReceived: number;
}

interface StoredUsageLog {
  startedAt: string; // YYYY-MM-DD
  days: Record<string, Omit<DailyUsageBucket, 'date'>>;
}

export interface DailyUsagePoint extends DailyUsageBucket {
  label: string; // e.g. "Mon" or "20 Dec"
  shortDate: string; // e.g. "20/12"
  totalRequests: number;
  isTracked: boolean; // false for days before tracking started
  isToday: boolean;
}

export interface CollectionSizeItem {
  id: 'docs' | 'maintenance' | 'backups' | 'income' | 'due' | 'config';
  label: string;
  bytes: number;
  count: number;
  countUnit: string;
  percentOfUsed: number;
  colorClass: string;
  strokeHex: string;
}

export interface BackendStorageBreakdown {
  totalBytes: number;
  liveDataBytes: number;
  cloudBackupsBytes: number;
  localBackupsBytes: number;
  cloudBackupCount: number;
  localBackupCount: number;
  remainingBytes: number;
  quotaBytes: number;
  usedPercent: number;
  collections: CollectionSizeItem[];
}

export interface LocalStorageCategory {
  id: 'app_cache' | 'local_backups' | 'settings_lock' | 'usage_log' | 'other';
  label: string;
  bytes: number;
  keys: number;
  percentOfQuota: number;
  colorClass: string;
}

export interface LocalStorageBreakdown {
  totalBytes: number;
  quotaBytes: number;
  remainingBytes: number;
  usedPercent: number;
  totalKeys: number;
  categories: LocalStorageCategory[];
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function measureUtf8Bytes(value: unknown): number {
  let str = '';
  if (typeof value === 'string') {
    str = value;
  } else if (value === undefined || value === null) {
    return 0;
  } else {
    try {
      str = JSON.stringify(value);
    } catch {
      return 0;
    }
  }
  if (!str) return 0;
  if (utf8Encoder) {
    return utf8Encoder.encode(str).length;
  }
  // Fallback for environments without TextEncoder
  return str.length * 2;
}

export function formatBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe < 1024) return `${Math.round(safe)} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${kb >= 100 ? kb.toFixed(0) : kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb >= 100 ? mb.toFixed(1) : mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatGbExact(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe === 0) return '0.0000 GB';
  const gb = safe / (1024 * 1024 * 1024);
  if (gb >= 0.1) return `${gb.toFixed(3)} GB`;
  if (gb >= 0.001) return `${gb.toFixed(4)} GB`;
  return `${gb.toFixed(6)} GB`;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readUsageLog(): StoredUsageLog {
  const today = getLocalDateKey();
  const empty: StoredUsageLog = { startedAt: today, days: {} };
  if (typeof window === 'undefined' || !window.localStorage) return empty;
  try {
    const raw = window.localStorage.getItem(USAGE_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<StoredUsageLog>;
    if (!parsed || typeof parsed !== 'object') return empty;
    const days: StoredUsageLog['days'] = {};
    if (parsed.days && typeof parsed.days === 'object') {
      for (const [key, val] of Object.entries(parsed.days)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !val || typeof val !== 'object') continue;
        days[key] = {
          reads: Math.max(0, Number(val.reads) || 0),
          writes: Math.max(0, Number(val.writes) || 0),
          backups: Math.max(0, Number(val.backups) || 0),
          bytesSent: Math.max(0, Number(val.bytesSent) || 0),
          bytesReceived: Math.max(0, Number(val.bytesReceived) || 0),
        };
      }
    }
    return {
      startedAt:
        typeof parsed.startedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.startedAt)
          ? parsed.startedAt
          : today,
      days,
    };
  } catch {
    return empty;
  }
}

function writeUsageLog(log: StoredUsageLog): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keys = Object.keys(log.days).sort();
    if (keys.length > MAX_TRACKED_DAYS) {
      const keep = new Set(keys.slice(-MAX_TRACKED_DAYS));
      const trimmed: StoredUsageLog['days'] = {};
      for (const k of keys) {
        if (keep.has(k)) trimmed[k] = log.days[k];
      }
      log.days = trimmed;
    }
    window.localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify(log));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function recordBackendUsage(params: {
  kind: 'read' | 'write' | 'backup';
  bytes?: number;
  count?: number;
}): void {
  try {
    const log = readUsageLog();
    const today = getLocalDateKey();
    const cur = log.days[today] || {
      reads: 0,
      writes: 0,
      backups: 0,
      bytesSent: 0,
      bytesReceived: 0,
    };
    const inc = Math.max(1, Math.round(params.count ?? 1));
    const safeBytes = Math.max(0, Math.round(params.bytes ?? 0));

    if (params.kind === 'read') {
      cur.reads += inc;
      cur.bytesReceived += safeBytes;
    } else if (params.kind === 'backup') {
      cur.backups += inc;
      cur.bytesSent += safeBytes;
    } else {
      cur.writes += inc;
      cur.bytesSent += safeBytes;
    }

    log.days[today] = cur;
    writeUsageLog(log);
  } catch {
    // Non-blocking telemetry
  }
}

export function getUsageTrackingStartDate(): string {
  return readUsageLog().startedAt;
}

export function getDailyUsageSeries(numDays: number = 7): DailyUsagePoint[] {
  const log = readUsageLog();
  const today = new Date();
  const todayKey = getLocalDateKey(today);
  const out: DailyUsagePoint[] = [];

  for (let i = numDays - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = getLocalDateKey(d);
    const bucket = log.days[key] || {
      reads: 0,
      writes: 0,
      backups: 0,
      bytesSent: 0,
      bytesReceived: 0,
    };
    const dayShort = d.toLocaleDateString('en-IN', { weekday: 'short' });
    const shortDate = `${d.getDate()}/${d.getMonth() + 1}`;
    const isTracked = key >= log.startedAt || Boolean(log.days[key]);
    out.push({
      date: key,
      label: i === 0 ? 'Today' : dayShort,
      shortDate,
      reads: bucket.reads,
      writes: bucket.writes,
      backups: bucket.backups,
      bytesSent: bucket.bytesSent,
      bytesReceived: bucket.bytesReceived,
      totalRequests: bucket.reads + bucket.writes + bucket.backups,
      isTracked,
      isToday: key === todayKey,
    });
  }

  return out;
}

export function computeBackendStorageBreakdown(
  state: AppState,
  snapshots: FleetBackupSnapshot[],
  members: FleetMemberRecord[]
): BackendStorageBreakdown {
  const docEntries = Object.values(state.docs || {});
  const separateDocImageBytes = docEntries.reduce((sum, rec) => {
    // Only add imageByteSize when the photo is NOT already inline in state.docs
    if (!rec?.screenshot && typeof rec?.imageByteSize === 'number' && rec.imageByteSize > 0) {
      return sum + rec.imageByteSize;
    }
    return sum;
  }, 0);
  const docsBytes = measureUtf8Bytes(state.docs || {}) + separateDocImageBytes;
  const mtBytes = measureUtf8Bytes(state.mt || []);
  const incBytes = measureUtf8Bytes(state.inc || {});
  const incEntryCount = Object.values(state.inc || {}).reduce(
    (sum, monthMap) => sum + Object.keys(monthMap || {}).length,
    0
  );
  const dueBytes = measureUtf8Bytes(state.dr || {});
  const dueEntryCount = Object.values(state.dr || {}).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0
  );

  const cloudSnapshots = (snapshots || []).filter((s) => s.source === 'cloud');
  const localSnapshots = (snapshots || []).filter((s) => s.source === 'local');
  const cloudBackupsBytes = measureUtf8Bytes(cloudSnapshots);
  const localBackupsBytes = measureUtf8Bytes(localSnapshots);

  const configPayload = {
    target: state.target,
    targetHistory: state.targetHistory || {},
    veh: state.veh || [],
    qf: state.qf || {},
    members: members || [],
  };
  const configBytes = measureUtf8Bytes(configPayload);
  const configItemCount = (state.veh?.length || 0) + (members?.length || 0);

  const liveDataBytes = docsBytes + mtBytes + incBytes + dueBytes + configBytes;
  const totalBytes = liveDataBytes + cloudBackupsBytes;
  const remainingBytes = Math.max(0, FIRESTORE_FREE_QUOTA_BYTES - totalBytes);
  const usedPercent = Math.min(100, (totalBytes / FIRESTORE_FREE_QUOTA_BYTES) * 100);

  const safeDenom = totalBytes > 0 ? totalBytes : 1;

  const rawCollections: CollectionSizeItem[] = [
    {
      id: 'docs',
      label: 'mParivahan Docs',
      bytes: docsBytes,
      count: docEntries.length,
      countUnit: docEntries.length === 1 ? 'vehicle' : 'vehicles',
      percentOfUsed: (docsBytes / safeDenom) * 100,
      colorClass: 'bg-emerald-500',
      strokeHex: '#10b981',
    },
    {
      id: 'maintenance',
      label: 'Maintenance',
      bytes: mtBytes,
      count: state.mt?.length || 0,
      countUnit: (state.mt?.length || 0) === 1 ? 'record' : 'records',
      percentOfUsed: (mtBytes / safeDenom) * 100,
      colorClass: 'bg-amber-500',
      strokeHex: '#f59e0b',
    },
    {
      id: 'backups',
      label: 'Cloud Backups',
      bytes: cloudBackupsBytes,
      count: cloudSnapshots.length,
      countUnit: cloudSnapshots.length === 1 ? 'snapshot' : 'snapshots',
      percentOfUsed: (cloudBackupsBytes / safeDenom) * 100,
      colorClass: 'bg-lime-500',
      strokeHex: '#84cc16',
    },
    {
      id: 'income',
      label: 'Income Months',
      bytes: incBytes,
      count: incEntryCount,
      countUnit: incEntryCount === 1 ? 'entry' : 'entries',
      percentOfUsed: (incBytes / safeDenom) * 100,
      colorClass: 'bg-teal-500',
      strokeHex: '#14b8a6',
    },
    {
      id: 'due',
      label: 'Due List',
      bytes: dueBytes,
      count: dueEntryCount,
      countUnit: dueEntryCount === 1 ? 'entry' : 'entries',
      percentOfUsed: (dueBytes / safeDenom) * 100,
      colorClass: 'bg-rose-500',
      strokeHex: '#f43f5e',
    },
    {
      id: 'config',
      label: 'Config & Team',
      bytes: configBytes,
      count: configItemCount,
      countUnit: 'items',
      percentOfUsed: (configBytes / safeDenom) * 100,
      colorClass: 'bg-slate-400 dark:bg-slate-500',
      strokeHex: '#94a3b8',
    },
  ];
  const collections: CollectionSizeItem[] = rawCollections.sort((a, b) => b.bytes - a.bytes);

  return {
    totalBytes,
    liveDataBytes,
    cloudBackupsBytes,
    localBackupsBytes,
    cloudBackupCount: cloudSnapshots.length,
    localBackupCount: localSnapshots.length,
    remainingBytes,
    quotaBytes: FIRESTORE_FREE_QUOTA_BYTES,
    usedPercent,
    collections,
  };
}

export function measureLocalStorageBreakdown(): LocalStorageBreakdown {
  const buckets: Record<
    LocalStorageCategory['id'],
    { label: string; bytes: number; keys: number; colorClass: string }
  > = {
    app_cache: {
      label: 'App Cache',
      bytes: 0,
      keys: 0,
      colorClass: 'bg-emerald-500',
    },
    local_backups: {
      label: 'Local Backups',
      bytes: 0,
      keys: 0,
      colorClass: 'bg-amber-500',
    },
    settings_lock: {
      label: 'Settings & Lock',
      bytes: 0,
      keys: 0,
      colorClass: 'bg-lime-500',
    },
    usage_log: {
      label: 'Usage Log',
      bytes: 0,
      keys: 0,
      colorClass: 'bg-teal-500',
    },
    other: {
      label: 'Other',
      bytes: 0,
      keys: 0,
      colorClass: 'bg-slate-400 dark:bg-slate-500',
    },
  };

  let totalBytes = 0;
  let totalKeys = 0;

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        const val = window.localStorage.getItem(key) || '';
        const size = measureUtf8Bytes(key) + measureUtf8Bytes(val);
        totalBytes += size;
        totalKeys += 1;

        const lower = key.toLowerCase();
        if (key === USAGE_STORAGE_KEY) {
          buckets.usage_log.bytes += size;
          buckets.usage_log.keys += 1;
        } else if (lower.includes('backup')) {
          buckets.local_backups.bytes += size;
          buckets.local_backups.keys += 1;
        } else if (
          lower.includes('lock') ||
          lower.includes('pin') ||
          lower.includes('theme') ||
          lower.includes('board_usage') ||
          lower.includes('pref') ||
          lower.includes('sound')
        ) {
          buckets.settings_lock.bytes += size;
          buckets.settings_lock.keys += 1;
        } else if (
          lower.startsWith('va_') ||
          lower.startsWith('apna') ||
          lower.startsWith('fleet') ||
          lower.includes('vehicle')
        ) {
          buckets.app_cache.bytes += size;
          buckets.app_cache.keys += 1;
        } else {
          buckets.other.bytes += size;
          buckets.other.keys += 1;
        }
      }
    } catch {
      // Ignore inaccessible localStorage
    }
  }

  const categories: LocalStorageCategory[] = (
    Object.entries(buckets) as Array<
      [LocalStorageCategory['id'], (typeof buckets)[LocalStorageCategory['id']]]
    >
  )
    .map(([id, info]) => ({
      id,
      label: info.label,
      bytes: info.bytes,
      keys: info.keys,
      percentOfQuota: Math.min(100, (info.bytes / LOCAL_STORAGE_QUOTA_BYTES) * 100),
      colorClass: info.colorClass,
    }))
    .filter((c) => c.bytes > 0 || c.id === 'app_cache' || c.id === 'local_backups');

  return {
    totalBytes,
    quotaBytes: LOCAL_STORAGE_QUOTA_BYTES,
    remainingBytes: Math.max(0, LOCAL_STORAGE_QUOTA_BYTES - totalBytes),
    usedPercent: Math.min(100, (totalBytes / LOCAL_STORAGE_QUOTA_BYTES) * 100),
    totalKeys,
    categories,
  };
}

export function formatRelativeTime(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return 'Never';
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'Just now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

export function formatCompactDateTime(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  try {
    return new Date(ms).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '—';
  }
}
