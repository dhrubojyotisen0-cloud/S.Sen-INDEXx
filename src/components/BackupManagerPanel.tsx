import React, { useState } from 'react';
import {
  Cloud,
  HardDrive,
  Download,
  Upload,
  RotateCcw,
  Trash2,
  ShieldCheck,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  FileJson,
} from 'lucide-react';
import type {
  AppState,
  BackupSource,
  BackupSummaryCounts,
  BackupTrigger,
  FleetBackupSnapshot,
} from '../types/fleet';
import { formatCurrency } from '../data/seed';
import {
  exportBackupAsCsv,
  exportBackupAsJson,
  formatIstDateTime,
  parseImportedBackupJson,
  triggerBadgeLabel,
} from '../services/backupManager';
import { Modal } from './Modal';

interface BackupManagerPanelProps {
  state: AppState;
  snapshots: FleetBackupSnapshot[];
  latestBackupAt: number | null;
  latestUpdatedAt: number | null;
  latestSource: BackupSource | 'none';
  latestTrigger: BackupTrigger | null;
  autoBackup2Am: boolean;
  missedScheduledRun: boolean;
  next2AmLabel: string;
  isAdmin: boolean;
  busy?: boolean;
  onToggleAutoBackup2Am: () => void;
  onCreateSnapshot: () => void;
  onRestoreState: (nextState: AppState, label: string) => void;
  onDeleteSnapshot: (snapshot: FleetBackupSnapshot) => void;
  onNotice: (msg: string) => void;
}

type PendingRestoreState =
  | {
      kind: 'snapshot';
      snapshot: FleetBackupSnapshot;
      summary: BackupSummaryCounts;
      title: string;
      timeIst: string;
    }
  | {
      kind: 'file';
      state: AppState;
      summary: BackupSummaryCounts;
      title: string;
      timeIst: string;
    };

export function BackupManagerPanel({
  state,
  snapshots,
  latestBackupAt,
  latestUpdatedAt,
  latestSource,
  latestTrigger,
  autoBackup2Am,
  missedScheduledRun,
  next2AmLabel,
  isAdmin,
  busy = false,
  onToggleAutoBackup2Am,
  onCreateSnapshot,
  onRestoreState,
  onDeleteSnapshot,
  onNotice,
}: BackupManagerPanelProps) {
  const [pendingRestore, setPendingRestore] = useState<PendingRestoreState | null>(null);
  const [pendingDelete, setPendingDelete] = useState<FleetBackupSnapshot | null>(null);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseImportedBackupJson(String(reader.result));
        setPendingRestore({
          kind: 'file',
          state: parsed.state,
          summary: parsed.summary,
          title: file.name,
          timeIst: parsed.exportedAtIst || 'Imported JSON file',
        });
      } catch (err) {
        onNotice(err instanceof Error ? err.message : 'Could not read backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmRestore = () => {
    if (!pendingRestore) return;
    if (pendingRestore.kind === 'snapshot') {
      onRestoreState(
        pendingRestore.snapshot.data,
        `Snapshot (${formatIstDateTime(pendingRestore.snapshot.createdAtMs)})`
      );
    } else {
      onRestoreState(pendingRestore.state, `File (${pendingRestore.title})`);
    }
    setPendingRestore(null);
  };

  const syncBadge =
    latestSource === 'cloud'
      ? {
          icon: Cloud,
          label: 'Cloud-synced',
          cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
        }
      : latestSource === 'local'
      ? {
          icon: HardDrive,
          label: 'Local-only',
          cls: 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300',
        }
      : {
          icon: Clock,
          label: 'No snapshot yet',
          cls: 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
        };
  const SyncIcon = syncBadge.icon;

  return (
    <section className="glass-panel rounded-2xl p-5 space-y-5">
      {/* Header & Last Backup / Updated Status */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-lime-600 dark:text-lime-400" />
              <span>Automated &amp; Safe Backup System</span>
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${syncBadge.cls}`}
            >
              <SyncIcon className="h-3 w-3 shrink-0" />
              <span>{syncBadge.label}</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Versioned snapshots protect income, targets, vehicles, maintenance alerts, due ledgers, and settings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCreateSnapshot}
            className="inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-3.5 py-2 text-xs font-semibold text-[#0c1206] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{busy ? 'Saving…' : 'Backup Snapshot Now'}</span>
          </button>
        </div>
      </div>

      {/* IST Timestamps + 2:00 AM Auto-Backup Toggle */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-1">
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Last Backup (IST)
          </span>
          <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatIstDateTime(latestBackupAt)}
          </p>
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
            {latestTrigger ? `Trigger: ${triggerBadgeLabel(latestTrigger)}` : 'Create first snapshot anytime'}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-1">
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Last Updated (IST)
          </span>
          <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatIstDateTime(latestUpdatedAt)}
          </p>
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
            Workspace &amp; local data timestamp
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Daily Auto-Backup at 2:00 AM
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoBackup2Am}
              aria-label="Daily Auto-Backup at 2:00 AM"
              onClick={onToggleAutoBackup2Am}
              className={`box-border relative inline-flex h-[22px] w-[42px] shrink-0 items-center rounded-full p-[3px] transition-colors duration-250 ease-out cursor-pointer ${
                autoBackup2Am
                  ? 'bg-emerald-500'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`block h-[16px] w-[16px] rounded-full bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] will-change-transform ${
                  autoBackup2Am ? 'translate-x-[20px]' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span
              className={`font-medium ${
                missedScheduledRun
                  ? 'text-amber-600 dark:text-amber-400'
                  : autoBackup2Am
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {!autoBackup2Am
                ? 'Paused'
                : missedScheduledRun
                ? 'Missed 2:00 AM slot — running catch-up'
                : `Active · Next: ${next2AmLabel}`}
            </span>
          </div>
        </div>
      </div>

      {/* Manual Export (JSON / CSV) + Safe File Restore */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-4 py-3">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Manual Export &amp; File Recovery
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              exportBackupAsJson(state, {
                label: 'Manual JSON Export',
                source: latestSource === 'cloud' ? 'cloud' : 'local',
              });
              onNotice('Exported full JSON backup file.');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <FileJson className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportBackupAsCsv(state);
              onNotice('Exported full fleet ledger as CSV.');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Export CSV</span>
          </button>

          {isAdmin && (
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="h-3.5 w-3.5 text-amber-500" />
              <span>Restore / Import JSON</span>
              <input
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="sr-only"
              />
            </label>
          )}
        </div>
      </div>

      {/* Versioned Snapshots History */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Versioned Snapshots ({snapshots.length})
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Auto-creates a safety snapshot before every restore
          </span>
        </div>

        {snapshots.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No snapshots stored yet. Click <strong>Backup Snapshot Now</strong> to save your first recovery point.
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-200/80 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-slate-50/80 dark:hover:bg-slate-800/35"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {snap.label}
                    </span>
                    <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      {triggerBadgeLabel(snap.trigger)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        snap.source === 'cloud'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {snap.source === 'cloud' ? (
                        <Cloud className="h-2.5 w-2.5" />
                      ) : (
                        <HardDrive className="h-2.5 w-2.5" />
                      )}
                      {snap.source === 'cloud' ? 'Cloud-synced' : 'Local-only'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{formatIstDateTime(snap.createdAtMs)}</span>
                    <span>·</span>
                    <span>
                      {snap.summary.vehicles} veh · {snap.summary.incomeMonths} mo ·{' '}
                      {snap.summary.maintenance} maint · {snap.summary.dueEntries} due · Rs{' '}
                      {formatCurrency(snap.summary.totalIncome)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      exportBackupAsJson(snap.data, {
                        label: snap.label,
                        source: snap.source,
                        createdAtMs: snap.createdAtMs,
                      });
                      onNotice(`Downloaded snapshot JSON (${formatIstDateTime(snap.createdAtMs)}).`);
                    }}
                    title="Download snapshot as JSON"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="h-3 w-3" />
                    <span>JSON</span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingRestore({
                          kind: 'snapshot',
                          snapshot: snap,
                          summary: snap.summary,
                          title: snap.label,
                          timeIst: formatIstDateTime(snap.createdAtMs),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-lime-500/40 bg-lime-500/12 px-2.5 py-1.5 text-[11px] font-semibold text-lime-700 dark:text-lime-300 hover:bg-lime-500/22 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Restore</span>
                    </button>
                  )}

                  {(isAdmin || snap.source === 'local') && (
                    <button
                      type="button"
                      onClick={() => setPendingDelete(snap)}
                      title="Delete snapshot"
                      className="inline-flex items-center gap-1 rounded-lg border border-red-300/70 dark:border-red-900/60 px-2 py-1.5 text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal Before Destructive Restore */}
      <Modal
        open={Boolean(pendingRestore)}
        onClose={() => setPendingRestore(null)}
        title="Confirm Snapshot Restore"
        maxWidthClass="max-w-md"
      >
        {pendingRestore && (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed space-y-1">
                <p className="font-bold">
                  Restoring replaces current Income, Targets, Vehicles, Maintenance, and Due records.
                </p>
                <p>
                  A <strong>Pre-Restore Safety Snapshot</strong> of your current data will be saved automatically before restoring, so nothing is permanently lost.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {pendingRestore.title}
              </p>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {pendingRestore.timeIst}
              </p>
              <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300 tabular-nums pt-1">
                {pendingRestore.summary.vehicles} vehicles · {pendingRestore.summary.incomeMonths}{' '}
                months · {pendingRestore.summary.maintenance} maintenance ·{' '}
                {pendingRestore.summary.dueEntries} due entries · Total Rs{' '}
                {formatCurrency(pendingRestore.summary.totalIncome)}
              </p>
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
              >
                Create Safety Point &amp; Restore
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirmation Modal Before Snapshot Delete */}
      <Modal
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title="Delete Backup Snapshot"
        maxWidthClass="max-w-sm"
      >
        {pendingDelete && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Delete snapshot <strong>{pendingDelete.label}</strong> (
              <span className="font-mono text-xs">{formatIstDateTime(pendingDelete.createdAtMs)}</span>
              )? This only removes this saved snapshot, not your live ledger.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteSnapshot(pendingDelete);
                  setPendingDelete(null);
                }}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                Delete Snapshot
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
