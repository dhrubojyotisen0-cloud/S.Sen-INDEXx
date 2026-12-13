import React, { useState } from 'react';
import { Plus, Download, Upload } from 'lucide-react';
import type { AppState, QuickEntryConfig, Vehicle } from '../types/fleet';
import { applyHistoricalImports, formatCurrency } from '../data/seed';
import { Modal } from './Modal';

interface AdminViewProps {
  state: AppState;
  onUpdateTarget: (target: number) => void;
  onAddVehicle: (vehicle: Vehicle) => void;
  onUpdateVehicleAmount: (index: number, amount: number) => void;
  onToggleVehicleActive: (index: number) => void;
  onDeleteVehicle: (index: number) => void;
  onDeleteDocRecord: (key: string) => void;
  onAddDriver: (name: string) => void;
  onUpdateQuickEntry: (qf: QuickEntryConfig) => void;
  onImportState: (next: AppState) => void;
  onConfirm: (msg: string, action: () => void) => void;
  onNotice: (msg: string) => void;
}

export function AdminView({
  state,
  onUpdateTarget,
  onAddVehicle,
  onUpdateVehicleAmount,
  onToggleVehicleActive,
  onDeleteVehicle,
  onDeleteDocRecord,
  onAddDriver,
  onUpdateQuickEntry,
  onImportState,
  onConfirm,
  onNotice,
}: AdminViewProps) {
  const [targetInput, setTargetInput] = useState(String(state.target));

  const [newVehOpen, setNewVehOpen] = useState(false);
  const [newVehName, setNewVehName] = useState('');
  const [newVehAmount, setNewVehAmount] = useState('400');

  const [editVeh, setEditVeh] = useState<{ index: number; name: string; amount: string } | null>(
    null
  );

  const [newDriverOpen, setNewDriverOpen] = useState(false);
  const [newDriverName, setNewDriverName] = useState('');

  const [qfModal, setQfModal] = useState<
    | { kind: 'addName'; value: string }
    | { kind: 'editName'; index: number; value: string }
    | { kind: 'addAmt'; value: string }
    | { kind: 'editAmt'; index: number; value: string }
    | null
  >(null);

  const qf = state.qf || { v: ['4532', '8087', '9996', 'Rohit'], a: [200, 380, 400, 450] };

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(targetInput);
    if (Number.isNaN(val) || val < 0) {
      onNotice('Enter a valid monthly target.');
      return;
    }
    onUpdateTarget(val);
    onNotice('Monthly target saved.');
  };

  const handleAddVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newVehName.trim();
    if (!name) return;
    if (state.veh.some((v) => v.n === name)) {
      onNotice('Vehicle already exists.');
      return;
    }
    onAddVehicle({ n: name, e: Number(newVehAmount) || 400, active: true });
    setNewVehName('');
    setNewVehAmount('400');
    setNewVehOpen(false);
  };

  const handleSaveVehicleAmount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editVeh) return;
    const val = Number(editVeh.amount);
    if (!Number.isNaN(val) && val >= 0) {
      onUpdateVehicleAmount(editVeh.index, val);
      setEditVeh(null);
    }
  };

  const handleAddDriver = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newDriverName.trim().toUpperCase();
    if (!clean) return;
    if (state.dr[clean]) {
      onNotice('Driver already exists.');
      return;
    }
    onAddDriver(clean);
    setNewDriverName('');
    setNewDriverOpen(false);
  };

  const handleSaveQfModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qfModal) return;
    if (qfModal.kind === 'addName') {
      const val = qfModal.value.trim();
      if (val) onUpdateQuickEntry({ ...qf, v: [...qf.v, val] });
    } else if (qfModal.kind === 'editName') {
      const val = qfModal.value.trim();
      if (val) {
        const nextV = [...qf.v];
        nextV[qfModal.index] = val;
        onUpdateQuickEntry({ ...qf, v: nextV });
      }
    } else if (qfModal.kind === 'addAmt') {
      const num = Number(qfModal.value);
      if (num > 0) onUpdateQuickEntry({ ...qf, a: [...qf.a, num] });
    } else if (qfModal.kind === 'editAmt') {
      const num = Number(qfModal.value);
      if (num > 0) {
        const nextA = [...qf.a];
        nextA[qfModal.index] = num;
        onUpdateQuickEntry({ ...qf, a: nextA });
      }
    }
    setQfModal(null);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vehicle-accounts-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppState;
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.veh) || !parsed.inc) {
          onNotice('Invalid backup file format.');
          return;
        }
        applyHistoricalImports(parsed);
        onImportState(parsed);
        setTargetInput(String(parsed.target || 30000));
        onNotice('Backup restored successfully.');
      } catch {
        onNotice('Could not read backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Monthly Target */}
      <section className="glass-panel rounded-2xl p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Monthly Target
        </h2>
        <form onSubmit={handleSaveTarget} className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px] max-w-xs">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Target Amount (Rs)
            </label>
            <input
              type="number"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Save Target
          </button>
        </form>
      </section>

      {/* Vehicles Management */}
      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Vehicles (Fixed Daily Amount)
          </h2>
          <button
            type="button"
            onClick={() => setNewVehOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg glass-btn-blue px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Vehicle</span>
          </button>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                <th className="py-2.5 px-4 text-left font-semibold">Vehicle</th>
                <th className="py-2.5 px-4 text-right font-semibold">Daily Amount</th>
                <th className="py-2.5 px-4 text-left font-semibold">Status</th>
                <th className="py-2.5 px-4 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.veh.map((v, idx) => {
                const isActive = v.active !== false;
                return (
                  <tr
                    key={v.n}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      isActive ? '' : 'opacity-60'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {v.n}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      Rs {formatCurrency(v.e)}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      <span
                        className={
                          isActive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-3 text-xs">
                      <button
                        type="button"
                        onClick={() => onToggleVehicleActive(idx)}
                        className="text-amber-600 dark:text-amber-400 hover:underline font-medium"
                      >
                        {isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditVeh({ index: idx, name: v.n, amount: String(v.e) })
                        }
                        className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                      >
                        Change amount
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onConfirm(`Remove vehicle ${v.n}?`, () => onDeleteVehicle(idx))
                        }
                        className="text-red-600 dark:text-red-400 hover:underline font-medium"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* mParivahan Vehicle Records (Admin-only Delete) */}
      <section className="glass-panel rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          mParivahan Vehicles
        </h2>
        {Object.keys(state.docs || {}).length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No mParivahan vehicle records saved yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {Object.entries(state.docs || {}).map(([key, rec]) => (
              <div
                key={key}
                className="flex items-center justify-between px-4 py-2.5 text-sm"
              >
                <div>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {rec.detectedNumber || rec.vehicle || key}
                  </span>
                  <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                    ({rec.items.length} docs)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onConfirm(
                      `Remove mParivahan record for ${rec.detectedNumber || rec.vehicle || key}?`,
                      () => onDeleteDocRecord(key)
                    )
                  }
                  className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Drivers Management */}
      <section className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Drivers (Due List)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
              {Object.keys(state.dr).join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNewDriverOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg glass-btn-blue px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Driver</span>
          </button>
        </div>
      </section>

      {/* Quick Entry Options */}
      <section className="glass-panel rounded-2xl p-5 space-y-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Quick Entry Options
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Vehicle / Driver Names
              </span>
              <button
                type="button"
                onClick={() => setQfModal({ kind: 'addName', value: '' })}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                + Add name
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {qf.v.map((name, idx) => (
                <div
                  key={`${name}-${idx}`}
                  className="flex items-center justify-between px-3.5 py-2 text-sm"
                >
                  <span className="text-slate-800 dark:text-slate-200">{name}</span>
                  <div className="space-x-3 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setQfModal({ kind: 'editName', index: idx, value: name })
                      }
                      className="text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onConfirm(`Delete Quick Entry option "${name}"?`, () =>
                          onUpdateQuickEntry({
                            ...qf,
                            v: qf.v.filter((_, i) => i !== idx),
                          })
                        )
                      }
                      className="text-red-600 dark:text-red-400 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Preset Amounts (Rs)
              </span>
              <button
                type="button"
                onClick={() => setQfModal({ kind: 'addAmt', value: '' })}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                + Add amount
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {qf.a.map((amt, idx) => (
                <div
                  key={`${amt}-${idx}`}
                  className="flex items-center justify-between px-3.5 py-2 text-sm"
                >
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    Rs {formatCurrency(amt)}
                  </span>
                  <div className="space-x-3 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setQfModal({ kind: 'editAmt', index: idx, value: String(amt) })
                      }
                      className="text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onConfirm(`Delete preset amount Rs ${amt}?`, () =>
                          onUpdateQuickEntry({
                            ...qf,
                            a: qf.a.filter((_, i) => i !== idx),
                          })
                        )
                      }
                      className="text-red-600 dark:text-red-400 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Data Backup & Restore */}
      <section className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Local Data Backup
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Export or restore all vehicle accounts, maintenance records, and driver ledgers as JSON.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>Import JSON</span>
            <input
              type="file"
              accept="application/json"
              onChange={handleImportJson}
              className="sr-only"
            />
          </label>
        </div>
      </section>

      {/* Modals */}
      <Modal
        open={newVehOpen}
        onClose={() => setNewVehOpen(false)}
        title="New Vehicle"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleAddVehicle} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Vehicle Number (last 4 digits)
            </label>
            <input
              type="text"
              value={newVehName}
              onChange={(e) => setNewVehName(e.target.value)}
              placeholder="e.g. 1234"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Fixed Daily Amount (Rs)
            </label>
            <input
              type="number"
              value={newVehAmount}
              onChange={(e) => setNewVehAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewVehOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              Save
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editVeh)}
        onClose={() => setEditVeh(null)}
        title={editVeh ? `Vehicle ${editVeh.name}` : ''}
        maxWidthClass="max-w-sm"
      >
        {editVeh && (
          <form onSubmit={handleSaveVehicleAmount} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Daily Amount (Rs)
              </label>
              <input
                type="number"
                value={editVeh.amount}
                onChange={(e) => setEditVeh({ ...editVeh, amount: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditVeh(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                Save
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={newDriverOpen}
        onClose={() => setNewDriverOpen(false)}
        title="New Driver"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleAddDriver} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Driver Name
            </label>
            <input
              type="text"
              value={newDriverName}
              onChange={(e) => setNewDriverName(e.target.value)}
              placeholder="e.g. RAHUL"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewDriverOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              Save
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(qfModal)}
        onClose={() => setQfModal(null)}
        title={
          qfModal?.kind === 'addName'
            ? 'New Quick Entry Name'
            : qfModal?.kind === 'editName'
            ? 'Edit Quick Entry Name'
            : qfModal?.kind === 'addAmt'
            ? 'New Preset Amount'
            : 'Edit Preset Amount'
        }
        maxWidthClass="max-w-sm"
      >
        {qfModal && (
          <form onSubmit={handleSaveQfModal} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {qfModal.kind === 'addAmt' || qfModal.kind === 'editAmt'
                  ? 'Amount (Rs)'
                  : 'Vehicle / Driver Name'}
              </label>
              <input
                type={
                  qfModal.kind === 'addAmt' || qfModal.kind === 'editAmt'
                    ? 'number'
                    : 'text'
                }
                autoFocus
                value={qfModal.value}
                onChange={(e) => setQfModal({ ...qfModal, value: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQfModal(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                Save
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
