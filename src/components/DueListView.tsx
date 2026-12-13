import React, { useState } from 'react';
import { Plus, CheckCircle2, Clock } from 'lucide-react';
import type { AppState, DueEntry } from '../types/fleet';
import { formatCurrency, formatDateDisplay } from '../data/seed';
import { Modal } from './Modal';

interface DueListViewProps {
  state: AppState;
  activeDriver: string;
  isAdmin: boolean;
  onSelectDriver: (driver: string) => void;
  onAddEntry: (driver: string, entry: DueEntry) => void;
  onApproveEntry: (driver: string, index: number) => void;
  onDeleteEntry: (driver: string, index: number) => void;
  onConfirm: (msg: string, action: () => void) => void;
  onNotice: (msg: string) => void;
}

export function DueListView({
  state,
  activeDriver,
  isAdmin,
  onSelectDriver,
  onAddEntry,
  onApproveEntry,
  onDeleteEntry,
  onConfirm,
  onNotice,
}: DueListViewProps) {
  const drivers = Object.keys(state.dr);
  const currentDriver = drivers.includes(activeDriver) ? activeDriver : drivers[0] || '';
  const entries = state.dr[currentDriver] || [];

  const [newOpen, setNewOpen] = useState(false);
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [entryType, setEntryType] = useState<'du' | 're'>('du');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryRemarks, setEntryRemarks] = useState('');

  let totalDue = 0;
  let totalRecovery = 0;
  entries.forEach((r) => {
    if (r.ok) {
      totalDue += r.du;
      totalRecovery += r.re;
    }
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(entryAmount);
    if (!amount || amount <= 0) {
      onNotice('Enter a valid amount.');
      return;
    }
    onAddEntry(currentDriver, {
      d: entryDate,
      du: entryType === 'du' ? amount : 0,
      re: entryType === 're' ? amount : 0,
      r: entryRemarks.trim(),
      ok: isAdmin,
    });
    setEntryAmount('');
    setEntryRemarks('');
    setNewOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Driver Segmented Tabs + New Entry */}
      <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
          {drivers.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onSelectDriver(d)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                d === currentDriver
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {d}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
            Counted in totals only after admin approval
          </span>
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-4 py-2 text-sm font-semibold text-[#0c1206] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>New Entry</span>
          </button>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        {entries.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No due or recovery entries recorded for {currentDriver} yet.
            </p>
            <button
              type="button"
              onClick={() => setNewOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-4 py-2 text-sm font-semibold text-[#0c1206]"
            >
              <Plus className="h-4 w-4" />
              <span>Add First Entry</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-4 text-left font-semibold whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">Due</th>
                  <th className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">Recovery</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Remarks</th>
                  <th className="py-2.5 px-4 text-left font-semibold whitespace-nowrap">Status</th>
                  {isAdmin && (
                    <th className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">Admin</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {entries.map((row, idx) => (
                  <tr
                    key={`${row.d}-${idx}`}
                    className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      row.ok ? '' : 'opacity-65'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatDateDisplay(row.d)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-600 dark:text-red-400 whitespace-nowrap">
                      {row.du > 0 ? `Rs ${formatCurrency(row.du)}` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {row.re > 0 ? `Rs ${formatCurrency(row.re)}` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                      {row.r || '—'}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {row.ok ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approved
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                          <Clock className="h-3.5 w-3.5" />
                          Pending
                        </span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2.5">
                        {!row.ok && (
                          <button
                            type="button"
                            onClick={() => onApproveEntry(currentDriver, idx)}
                            className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onConfirm('Delete this driver ledger entry?', () =>
                              onDeleteEntry(currentDriver, idx)
                            )
                          }
                          className="text-red-600 dark:text-red-400 hover:underline font-medium"
                        >
                          Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 font-semibold">
                  <td className="py-3 px-4 text-left text-slate-900 dark:text-slate-100">TOTAL</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                    Rs {formatCurrency(totalDue)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    Rs {formatCurrency(totalRecovery)}
                  </td>
                  <td
                    colSpan={isAdmin ? 3 : 2}
                    className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  >
                    Balance: Rs {formatCurrency(totalDue - totalRecovery)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Add Due / Recovery Modal */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title={`${currentDriver} — New Entry`}
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Date
              </label>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Type
              </label>
              <select
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as 'du' | 're')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="du">Due</option>
                <option value="re">Recovery</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Amount (Rs)
            </label>
            <input
              type="number"
              min="1"
              value={entryAmount}
              onChange={(e) => setEntryAmount(e.target.value)}
              placeholder="e.g. 500"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Remarks
            </label>
            <input
              type="text"
              value={entryRemarks}
              onChange={(e) => setEntryRemarks(e.target.value)}
              placeholder="Optional note"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
            >
              Save
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
