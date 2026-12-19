import { useState } from 'react';
import { Check, X, Clock, ShieldAlert, Loader2 } from 'lucide-react';
import type { PendingAdminActionType, PendingAdminChange } from '../types/fleet';

interface PendingAdminChangesPanelProps {
  items: PendingAdminChange[];
  isOwner: boolean;
  onApprove: (item: PendingAdminChange) => Promise<void>;
  onReject: (item: PendingAdminChange) => Promise<void>;
}

const ACTION_CATEGORY_LABEL: Record<PendingAdminActionType, string> = {
  update_target: 'Target',
  delete_target_milestone: 'Target',
  onboard_vehicle: 'Vehicle',
  exchange_vehicle: 'Vehicle',
  save_vehicle_tracking: 'Tracking',
  toggle_vehicle_active: 'Vehicle',
  delete_vehicle: 'Vehicle',
  set_income_cell: 'Income',
  clear_income_month: 'Income',
  add_maintenance: 'Maintenance',
  update_maintenance: 'Maintenance',
  delete_maintenance: 'Maintenance',
  add_due_entry: 'Due List',
  update_due_entry: 'Due List',
  approve_due_entry: 'Due List',
  delete_due_entry: 'Due List',
  add_driver: 'Driver',
  rename_driver: 'Driver',
  delete_driver: 'Driver',
  delete_doc_record: 'mParivahan',
  update_quick_entry: 'Quick Entry',
};

function formatRequestTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function PendingAdminChangesPanel({
  items,
  isOwner,
  onApprove,
  onReject,
}: PendingAdminChangesPanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (items.length === 0) {
    if (isOwner) return null;
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-500" />
        <span>
          Any change you make in Admin Panel will be sent to the Owner for approval first. Live data will not change until approved.
        </span>
      </div>
    );
  }

  const handleAction = async (
    item: PendingAdminChange,
    kind: 'approve' | 'reject'
  ) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      if (kind === 'approve') {
        await onApprove(item);
      } else {
        await onReject(item);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="glass-panel rounded-2xl p-4 space-y-3 border-amber-500/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <Clock className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isOwner ? 'Pending Admin Approvals' : 'Your Pending Requests'}
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {isOwner
                ? 'Manager changes will only apply to live data after you approve them.'
                : 'Waiting for Owner approval before live data updates.'}
            </p>
          </div>
        </div>
        <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold font-mono text-amber-700 dark:text-amber-300">
          {items.length} pending
        </span>
      </div>

      <div className="space-y-2">
        {items.map((item) => {
          const isBusy = busyId === item.id;
          const catLabel = ACTION_CATEGORY_LABEL[item.actionType] || 'Admin';
          return (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/75 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {catLabel}
                  </span>
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 break-words">
                    {item.summary}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Requested by{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {item.submittedByName}
                  </span>
                  {item.createdAtMs ? ` · ${formatRequestTime(item.createdAtMs)}` : ''}
                </p>
              </div>

              {isOwner ? (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(busyId)}
                    onClick={() => void handleAction(item, 'approve')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyId)}
                    onClick={() => void handleAction(item, 'reject')}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/70 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              ) : (
                <span className="shrink-0 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Awaiting Owner
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
