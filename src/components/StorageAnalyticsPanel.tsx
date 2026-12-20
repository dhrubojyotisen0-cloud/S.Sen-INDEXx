import React, { useMemo, useState } from 'react';
import {
  Activity,
  Database,
  HardDrive,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { AppState, FleetBackupSnapshot, FleetMemberRecord } from '../types/fleet';
import {
  computeBackendStorageBreakdown,
  formatBytes,
  formatCompactDateTime,
  formatGbExact,
  formatRelativeTime,
  getDailyUsageSeries,
  getUsageTrackingStartDate,
  measureLocalStorageBreakdown,
} from '../utils/usageTracker';

interface StorageAnalyticsPanelProps {
  state: AppState;
  snapshots: FleetBackupSnapshot[];
  members: FleetMemberRecord[];
}

type DailyChartMetric = 'requests' | 'bytesSent' | 'bytesReceived';

const ROLE_LABELS: Record<FleetMemberRecord['role'], string> = {
  owner: 'Owner',
  manager: 'Manager',
  viewer: 'View Only',
};

export function StorageAnalyticsPanel({
  state,
  snapshots,
  members,
}: StorageAnalyticsPanelProps) {
  const [refreshTick, setRefreshTick] = useState(0);
  const [dailyMetric, setDailyMetric] = useState<DailyChartMetric>('requests');
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(6);

  const backend = useMemo(
    () => computeBackendStorageBreakdown(state, snapshots, members),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, snapshots, members, refreshTick]
  );

  const localStats = useMemo(
    () => measureLocalStorageBreakdown(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshots, refreshTick]
  );

  const dailySeries = useMemo(
    () => getDailyUsageSeries(7),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, snapshots, refreshTick]
  );

  const trackingStarted = useMemo(
    () => getUsageTrackingStartDate(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refreshTick]
  );

  const todayBucket = dailySeries[dailySeries.length - 1];
  const activeDay = dailySeries[selectedDayIdx] || todayBucket;

  // User activity summary from real member timestamps
  const userSummary = useMemo(() => {
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();
    const sevenDaysMs = now - 7 * 24 * 60 * 60 * 1000;

    let activeToday = 0;
    let active7d = 0;
    for (const m of members) {
      const ts = m.lastActiveAt || 0;
      if (ts >= todayMs) activeToday += 1;
      if (ts >= sevenDaysMs) active7d += 1;
    }

    const sorted = [...members].sort(
      (a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0)
    );
    return {
      total: members.length,
      activeToday,
      active7d,
      sorted,
    };
  }, [members]);

  // SVG Donut math for Backend Storage Quota (1.00 GiB)
  const ringRadius = 56;
  const ringStroke = 14;
  const ringCirc = 2 * Math.PI * ringRadius;
  // Build honest stacked segments showing share inside the quota;
  // if total used is tiny (<0.5%), render a hairline 2px visual tick without misstating %
  const usedFractionRaw = Math.max(0, Math.min(1, backend.totalBytes / backend.quotaBytes));
  const usedArcLength =
    backend.totalBytes === 0
      ? 0
      : Math.max(3, usedFractionRaw * ringCirc);
  const usedPercentLabel =
    backend.totalBytes === 0
      ? '0%'
      : backend.usedPercent < 0.01
        ? '< 0.01%'
        : `${backend.usedPercent.toFixed(2)}%`;

  // Daily bar chart scale
  const metricValues = dailySeries.map((d) =>
    dailyMetric === 'requests'
      ? d.totalRequests
      : dailyMetric === 'bytesSent'
        ? d.bytesSent
        : d.bytesReceived
  );
  const maxMetric = Math.max(1, ...metricValues);
  const sevenDayTotalRequests = dailySeries.reduce((s, d) => s + d.totalRequests, 0);
  const sevenDayBytesSent = dailySeries.reduce((s, d) => s + d.bytesSent, 0);
  const sevenDayBytesRecv = dailySeries.reduce((s, d) => s + d.bytesReceived, 0);

  return (
    <section className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Storage &amp; Backend Usage
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Live measured size, daily requests, remaining quota, and team activity.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRefreshTick((t) => t + 1)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Top 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Database className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
            <span>Backend Used</span>
          </div>
          <p className="mt-2 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBytes(backend.totalBytes)}
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {formatGbExact(backend.totalBytes)} · {usedPercentLabel}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <HardDrive className="h-3.5 w-3.5 text-lime-500 shrink-0" />
            <span>Space Remaining</span>
          </div>
          <p className="mt-2 text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatBytes(backend.remainingBytes)}
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            of 1.00 GB free quota
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Activity className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            <span>Requests Today</span>
          </div>
          <p className="mt-2 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {todayBucket?.totalRequests ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            Sent {formatBytes(todayBucket?.bytesSent ?? 0)} · In {formatBytes(todayBucket?.bytesReceived ?? 0)}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Users className="h-3.5 w-3.5 text-teal-500 shrink-0" />
            <span>Active Users</span>
          </div>
          <p className="mt-2 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {userSummary.activeToday}
            <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-400">
              today
            </span>
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {userSummary.active7d} in 7d · {userSummary.total} total
          </p>
        </div>
      </div>

      {/* 2-Column Storage Charts: Quota Ring + Collection Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Quota Ring */}
        <div className="glass-panel rounded-2xl p-5 lg:col-span-5 flex flex-col justify-between gap-4">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Backend Quota (1.00 GB Free Tier)
            </h4>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Stored cloud data vs remaining free capacity.
            </p>
          </div>

          <div className="flex items-center justify-center py-1">
            <div className="relative flex items-center justify-center">
              <svg
                width="148"
                height="148"
                viewBox="0 0 148 148"
                className="outline-none focus:outline-none select-none"
                role="img"
                aria-label={`Backend storage used ${usedPercentLabel}`}
              >
                <circle
                  cx="74"
                  cy="74"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={ringStroke}
                  className="text-slate-200 dark:text-slate-800"
                />
                {usedArcLength > 0 && (
                  <circle
                    cx="74"
                    cy="74"
                    r={ringRadius}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth={ringStroke}
                    strokeLinecap="round"
                    strokeDasharray={`${usedArcLength} ${ringCirc}`}
                    transform="rotate(-90 74 74)"
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {usedPercentLabel}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  used
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/80 dark:border-slate-800/80 text-xs">
            <div>
              <span className="block text-slate-500 dark:text-slate-400">Live Data</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBytes(backend.liveDataBytes)}
              </span>
            </div>
            <div>
              <span className="block text-slate-500 dark:text-slate-400">
                Cloud Backups ({backend.cloudBackupCount})
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBytes(backend.cloudBackupsBytes)}
              </span>
            </div>
          </div>
        </div>

        {/* Collection Breakdown Horizontal Bars */}
        <div className="glass-panel rounded-2xl p-5 lg:col-span-7 flex flex-col gap-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Data Stored in Backend by Section
              </h4>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Measured UTF-8 size including embedded document &amp; odometer previews.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
              {formatBytes(backend.totalBytes)}
            </span>
          </div>

          <div className="space-y-3">
            {backend.collections.map((col) => {
              const barWidth =
                col.bytes === 0 ? 0 : Math.max(2, Math.min(100, col.percentOfUsed));
              return (
                <div key={col.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`h-2 w-2 rounded-full shrink-0 ${col.colorClass}`} />
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {col.label}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {col.count} {col.countUnit}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {col.percentOfUsed.toFixed(col.percentOfUsed >= 10 ? 0 : 1)}%
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 min-w-[58px] text-right">
                        {formatBytes(col.bytes)}
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${col.colorClass}`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Daily Requests & Data Flow Chart (Last 7 Days) */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Daily Backend Activity (Last 7 Days)
            </h4>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Tracking since <span className="font-mono">{trackingStarted}</span> on this device. Earlier days show zero.
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950/60 p-0.5 text-xs">
            {(
              [
                { id: 'requests', label: 'Requests' },
                { id: 'bytesSent', label: 'Sent' },
                { id: 'bytesReceived', label: 'Synced In' },
              ] as Array<{ id: DailyChartMetric; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDailyMetric(opt.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dailyMetric === opt.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 7-Day Bar Chart */}
        <div className="grid grid-cols-7 gap-2 pt-2 items-end h-36 border-b border-slate-200/80 dark:border-slate-800 pb-2">
          {dailySeries.map((day, idx) => {
            const val =
              dailyMetric === 'requests'
                ? day.totalRequests
                : dailyMetric === 'bytesSent'
                  ? day.bytesSent
                  : day.bytesReceived;
            const pct = val > 0 ? Math.max(8, Math.round((val / maxMetric) * 100)) : 0;
            const isSelected = idx === selectedDayIdx;
            const barColor =
              dailyMetric === 'requests'
                ? 'bg-emerald-500'
                : dailyMetric === 'bytesSent'
                  ? 'bg-amber-500'
                  : 'bg-teal-500';
            const displayVal =
              dailyMetric === 'requests' ? String(val) : formatBytes(val);

            return (
              <button
                key={day.date}
                type="button"
                onClick={() => setSelectedDayIdx(idx)}
                className="flex flex-col items-center justify-end gap-1.5 h-full group cursor-pointer focus:outline-none"
                title={`${day.date}: ${displayVal}`}
              >
                <span
                  className={`text-[11px] font-mono tabular-nums transition-colors ${
                    isSelected
                      ? 'font-bold text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {val > 0 ? displayVal : day.isTracked ? '0' : '—'}
                </span>
                <div className="w-full max-w-[38px] flex-1 flex items-end rounded-md bg-slate-100 dark:bg-slate-800/60 overflow-hidden">
                  {pct > 0 && (
                    <div
                      className={`w-full rounded-t-md transition-all duration-300 ${barColor} ${
                        isSelected ? 'opacity-100' : 'opacity-75 group-hover:opacity-95'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  )}
                </div>
                <div className="text-center leading-tight">
                  <span
                    className={`block text-[11px] font-medium ${
                      isSelected
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {day.label}
                  </span>
                  <span className="block text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    {day.shortDate}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Day Breakdown + 7-Day Totals */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white font-sans">
              {activeDay?.isToday ? 'Today' : activeDay?.date}:
            </span>
            <span>Writes: {activeDay?.writes ?? 0}</span>
            <span>Backups: {activeDay?.backups ?? 0}</span>
            <span>Sync reads: {activeDay?.reads ?? 0}</span>
            <span>Sent: {formatBytes(activeDay?.bytesSent ?? 0)}</span>
          </div>
          <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
            7d total: {sevenDayTotalRequests} req · {formatBytes(sevenDayBytesSent)} sent ·{' '}
            {formatBytes(sevenDayBytesRecv)} in
          </div>
        </div>
      </div>

      {/* This Device Storage (localStorage) */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              This Device Local Storage
            </h4>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Browser cache, local backups ({backend.localBackupCount}), and device lock data vs ~5 MB typical cap.
            </p>
          </div>
          <div className="text-right font-mono tabular-nums">
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              {formatBytes(localStats.totalBytes)}
            </span>
            <span className="ml-1.5 text-xs text-slate-500 dark:text-slate-400">
              / {formatBytes(localStats.quotaBytes)}
            </span>
          </div>
        </div>

        {/* Stacked Bar */}
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
          {localStats.categories.map((cat) => {
            if (cat.bytes <= 0) return null;
            return (
              <div
                key={cat.id}
                className={`${cat.colorClass} h-full transition-all duration-300`}
                style={{ width: `${Math.max(0.8, cat.percentOfQuota)}%` }}
                title={`${cat.label}: ${formatBytes(cat.bytes)}`}
              />
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          {localStats.categories.map((cat) => (
            <div key={cat.id} className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full shrink-0 ${cat.colorClass}`} />
              <span className="text-slate-600 dark:text-slate-300">{cat.label}:</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBytes(cat.bytes)}
              </span>
            </div>
          ))}
          <div className="flex items-center gap-1.5 ml-auto text-slate-500 dark:text-slate-400">
            <span>Free:</span>
            <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatBytes(localStats.remainingBytes)}
            </span>
          </div>
        </div>
      </div>

      {/* Team Members & Last Active Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Users &amp; Recent Activity
            </h4>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Real last-seen timestamps from synced team accounts.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {userSummary.total} {userSummary.total === 1 ? 'user' : 'users'}
          </span>
        </div>

        {userSummary.sorted.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No synced team member records yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-800/70 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5">User</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Last Active</th>
                  <th className="py-2.5 px-5 hidden sm:table-cell">Last Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {userSummary.sorted.map((member) => (
                  <tr
                    key={member.uid}
                    className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-2.5 px-5">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                        {member.displayName || member.email || 'User'}
                      </div>
                      {member.email && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {member.email}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300 font-medium">
                      {ROLE_LABELS[member.role] || member.role}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums">
                      <div className="text-slate-900 dark:text-slate-100">
                        {formatRelativeTime(member.lastActiveAt)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatCompactDateTime(member.lastActiveAt)}
                      </div>
                    </td>
                    <td className="py-2.5 px-5 hidden sm:table-cell text-slate-600 dark:text-slate-400 max-w-[240px] truncate">
                      {member.lastAction || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Honest Footnote */}
      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed px-1">
        Storage sizes are measured directly from live synced data. Daily request and byte counts are tracked locally on this device from {trackingStarted}; official server totals and billing live in your Firebase Console.
      </p>
    </section>
  );
}
