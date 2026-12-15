import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Download,
  Upload,
  Pencil,
  Trash2,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  MapPin,
  ExternalLink,
} from 'lucide-react';
import type {
  AppState,
  DueEntry,
  MaintenanceEntry,
  QuickEntryConfig,
} from '../types/fleet';
import {
  MONTHS,
  applyHistoricalImports,
  formatCurrency,
  formatDateDisplay,
  getTargetForMonth,
  ikey,
} from '../data/seed';
import {
  buildFindHubAccountUrl,
  classifyTrackingLinkKind,
  FIND_HUB_BASE_URL,
  isValidEmailHint,
  normalizeSafeTrackingUrl,
  resolveVehicleTrackingLink,
  sanitizeLinkedGmail,
} from '../utils/trackingUrl';
import { Modal } from './Modal';
import type { DuePersonRegistrationInput } from './DueListView';

export interface OnboardVehicleInput {
  name: string;
  dailyAmount: number;
  autoSetupAll: boolean;
  startKm?: number;
  openingDue?: number;
  initialIncomeAmount?: number;
  initialIncomeDate?: string;
  linkedGmail?: string;
  trackingUrl?: string;
}

interface AdminViewProps {
  state: AppState;
  onUpdateTarget: (target: number, effectiveYm: string) => void;
  onDeleteTargetMilestone?: (ymKey: string) => void;
  onOnboardVehicle: (input: OnboardVehicleInput) => void;
  onExchangeVehicle: (
    oldName: string,
    newName: string,
    newDailyAmount: number,
    linkedGmail?: string,
    trackingUrl?: string
  ) => void;
  onSaveVehicleTracking: (
    vehicleName: string,
    linkedGmail: string,
    trackingUrl: string
  ) => void;
  onToggleVehicleActive: (index: number) => void;
  onDeleteVehicleWithOption: (vehName: string, deleteHistory: boolean) => void;
  onSetIncomeCell: (ym: string, day: number, vehicle: string, amount: number | null) => void;
  onClearIncomeMonth: (ym: string) => void;
  onAddMaintenance: (entry: MaintenanceEntry) => void;
  onUpdateMaintenanceById: (id: string, entry: MaintenanceEntry) => void;
  onDeleteMaintenanceById: (id: string) => void;
  onAddDueEntryAdmin: (driver: string, entry: DueEntry) => void;
  onUpdateDueEntryById: (id: string, driver: string, entry: DueEntry) => void;
  onApproveDueEntryById: (id: string) => void;
  onDeleteDueEntryById: (id: string) => void;
  onAddDriver: (input: DuePersonRegistrationInput) => void;
  onRenameDriver: (oldDriver: string, newDriver: string) => void;
  onDeleteDriver: (driverName: string) => void;
  onDeleteDocRecord: (key: string) => void;
  onUpdateQuickEntry: (qf: QuickEntryConfig) => void;
  onImportState: (next: AppState) => void;
  onConfirm: (msg: string, action: () => void) => void;
  onNotice: (msg: string) => void;
}

type DataManagerTab = 'inc' | 'mt' | 'due';

export function AdminView({
  state,
  onUpdateTarget,
  onDeleteTargetMilestone,
  onOnboardVehicle,
  onExchangeVehicle,
  onSaveVehicleTracking,
  onToggleVehicleActive,
  onDeleteVehicleWithOption,
  onSetIncomeCell,
  onClearIncomeMonth,
  onAddMaintenance,
  onUpdateMaintenanceById,
  onDeleteMaintenanceById,
  onAddDueEntryAdmin,
  onUpdateDueEntryById,
  onApproveDueEntryById,
  onDeleteDueEntryById,
  onAddDriver,
  onRenameDriver,
  onDeleteDriver,
  onDeleteDocRecord,
  onUpdateQuickEntry,
  onImportState,
  onConfirm,
  onNotice,
}: AdminViewProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const currentYmDefault = todayStr.slice(0, 7);

  const [targetEffectiveYm, setTargetEffectiveYm] = useState(currentYmDefault);
  const [targetInput, setTargetInput] = useState(() =>
    String(getTargetForMonth(currentYmDefault, state.target, state.targetHistory))
  );
  useEffect(() => {
    setTargetInput(
      String(getTargetForMonth(targetEffectiveYm, state.target, state.targetHistory))
    );
  }, [targetEffectiveYm, state.target, state.targetHistory]);

  // New Vehicle Onboarding Modal
  const [newVehOpen, setNewVehOpen] = useState(false);
  const [newVehName, setNewVehName] = useState('');
  const [newVehAmount, setNewVehAmount] = useState('400');
  const [autoSetupAll, setAutoSetupAll] = useState(true);
  const [newVehStartKm, setNewVehStartKm] = useState('0');
  const [newVehOpeningDue, setNewVehOpeningDue] = useState('0');
  const [newVehIncAmt, setNewVehIncAmt] = useState('');
  const [newVehIncDate, setNewVehIncDate] = useState(todayStr);
  const [newVehLinkedGmail, setNewVehLinkedGmail] = useState('');
  const [newVehTrackingUrl, setNewVehTrackingUrl] = useState('');

  // Edit / Exchange Vehicle Modal
  const [editVeh, setEditVeh] = useState<{
    oldName: string;
    newName: string;
    amount: string;
    linkedGmail: string;
    trackingUrl: string;
  } | null>(null);

  // Delete Vehicle Modal (with option to keep or wipe history)
  const [deleteVehTarget, setDeleteVehTarget] = useState<string | null>(null);

  // Inline Live Tracking & JioTag Configuration Drafts
  const lastSyncedTrackingRef = useRef<
    Record<string, { linkedGmail: string; trackingUrl: string }>
  >({});
  const [trackingDrafts, setTrackingDrafts] = useState<
    Record<string, { linkedGmail: string; trackingUrl: string }>
  >(() => {
    const initial: Record<string, { linkedGmail: string; trackingUrl: string }> = {};
    state.veh
      .filter((v) => v && v.n && v.n !== 'Other')
      .forEach((v) => {
        const entry = {
          linkedGmail: v.linkedGmail || '',
          trackingUrl: v.trackingUrl || '',
        };
        initial[v.n] = entry;
        lastSyncedTrackingRef.current[v.n] = entry;
      });
    return initial;
  });

  useEffect(() => {
    setTrackingDrafts((prev) => {
      const next: Record<string, { linkedGmail: string; trackingUrl: string }> = {};
      const nextSynced: Record<string, { linkedGmail: string; trackingUrl: string }> = {};
      state.veh
        .filter((v) => v && v.n && v.n !== 'Other')
        .forEach((v) => {
          const remote = {
            linkedGmail: v.linkedGmail || '',
            trackingUrl: v.trackingUrl || '',
          };
          const prevSynced = lastSyncedTrackingRef.current[v.n];
          const serverChanged =
            !prevSynced ||
            prevSynced.linkedGmail !== remote.linkedGmail ||
            prevSynced.trackingUrl !== remote.trackingUrl;
          next[v.n] = serverChanged || !prev[v.n] ? remote : prev[v.n];
          nextSynced[v.n] = remote;
        });
      lastSyncedTrackingRef.current = nextSynced;
      return next;
    });
  }, [state.veh]);

  // Data Manager Tabs & Filters
  const [dataTab, setDataTab] = useState<DataManagerTab>('inc');

  // Income Editor State
  const [incYm, setIncYm] = useState(currentYmDefault);
  const [incDay, setIncDay] = useState(new Date().getDate());
  const [incVeh, setIncVeh] = useState(state.veh[0]?.n || '');
  const [incAmt, setIncAmt] = useState('');

  // Maintenance Editor State
  const [mtFilterVeh, setMtFilterVeh] = useState('ALL');
  const [mtModal, setMtModal] = useState<{
    id: string | null;
    entry: MaintenanceEntry;
  } | null>(null);

  // Driver / Due List Editor State
  const driverNames = useMemo(() => Object.keys(state.dr || {}), [state.dr]);
  const [selectedDriver, setSelectedDriver] = useState<string>(driverNames[0] || '');
  const activeLedgerDriver = driverNames.includes(selectedDriver)
    ? selectedDriver
    : driverNames[0] || '';
  const [newDriverOpen, setNewDriverOpen] = useState(false);
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverDate, setNewDriverDate] = useState(todayStr);
  const [newDriverType, setNewDriverType] = useState<'du' | 're'>('du');
  const [newDriverAmount, setNewDriverAmount] = useState('0');
  const [newDriverRemarks, setNewDriverRemarks] = useState('New registration');
  const [renameDriverModal, setRenameDriverModal] = useState<{
    oldName: string;
    newName: string;
  } | null>(null);
  const [dueModal, setDueModal] = useState<{
    id: string | null;
    driver: string;
    d: string;
    type: 'du' | 're';
    amount: string;
    r: string;
    ok: boolean;
  } | null>(null);

  // Quick Entry Modal
  const [qfModal, setQfModal] = useState<
    | { kind: 'addName'; value: string }
    | { kind: 'editName'; index: number; value: string }
    | { kind: 'addAmt'; value: string }
    | { kind: 'editAmt'; index: number; value: string }
    | null
  >(null);

  const qf = state.qf || { v: ['4532', '8087', '9996', 'Rohit'], a: [200, 380, 400, 450] };

  // Available vehicles for Income Editor (configured + historical in selected month)
  const incomeMonthData = state.inc[incYm] || {};
  const incomeVehicles = useMemo(() => {
    const names = new Set<string>(
      state.veh.map((v) => v.n).filter((n) => n && n !== 'Other')
    );
    Object.keys(incomeMonthData).forEach((k) => {
      const vehPart = k.split('|')[1];
      if (vehPart && vehPart !== 'Other') names.add(vehPart);
    });
    return Array.from(names);
  }, [state.veh, incomeMonthData]);

  useEffect(() => {
    if (incomeVehicles.length > 0 && !incomeVehicles.includes(incVeh)) {
      setIncVeh(incomeVehicles[0]);
    }
  }, [incomeVehicles, incVeh]);

  const incomeRows = useMemo(() => {
    const list: Array<{ day: number; vehicle: string; amount: number }> = [];
    Object.entries(incomeMonthData).forEach(([k, val]) => {
      const [dStr, vehPart] = k.split('|');
      const day = Number(dStr);
      const amount = Number(val) || 0;
      if (day > 0 && vehPart && vehPart !== 'Other') {
        list.push({ day, vehicle: vehPart, amount });
      }
    });
    list.sort((a, b) => (a.day !== b.day ? a.day - b.day : a.vehicle.localeCompare(b.vehicle)));
    return list;
  }, [incomeMonthData]);

  const incomeMonthTotal = useMemo(
    () => incomeRows.reduce((s, r) => s + r.amount, 0),
    [incomeRows]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentYmDefault, ...Object.keys(state.inc || {})]);
    return Array.from(set).sort().reverse();
  }, [state.inc, currentYmDefault]);

  const filteredMtRows = useMemo(() => {
    return state.mt.filter((row) => mtFilterVeh === 'ALL' || row.v === mtFilterVeh);
  }, [state.mt, mtFilterVeh]);

  const activeDriverEntries = state.dr[activeLedgerDriver] || [];
  const activeDriverTotals = useMemo(() => {
    let du = 0;
    let re = 0;
    activeDriverEntries.forEach((e) => {
      if (e.ok) {
        du += e.du;
        re += e.re;
      }
    });
    return { du, re, bal: du - re };
  }, [activeDriverEntries]);

  // Handlers
  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(targetInput);
    if (Number.isNaN(val) || val < 0) {
      onNotice('Enter a valid monthly target.');
      return;
    }
    const cleanYm = /^\d{4}-\d{2}$/.test(targetEffectiveYm)
      ? targetEffectiveYm
      : currentYmDefault;
    onUpdateTarget(val, cleanYm);
    const [yr, mo] = cleanYm.split('-').map(Number);
    const monthLabel = `${MONTHS[(mo || 1) - 1]} ${yr}`;
    onNotice(
      `Monthly target Rs ${formatCurrency(val)} saved from ${monthLabel} onward. Earlier months remain unchanged.`
    );
  };

  const handleAddVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newVehName.trim();
    if (!name || name === 'Other') {
      onNotice('Enter a valid vehicle number.');
      return;
    }
    if (state.veh.some((v) => v.n.toLowerCase() === name.toLowerCase())) {
      onNotice('Vehicle already exists.');
      return;
    }
    const cleanGmail = sanitizeLinkedGmail(newVehLinkedGmail);
    if (cleanGmail && !isValidEmailHint(cleanGmail)) {
      onNotice('Enter a valid Gmail address.');
      return;
    }
    const rawUrl = newVehTrackingUrl.trim();
    const safeUrl = rawUrl ? normalizeSafeTrackingUrl(rawUrl) : undefined;
    if (rawUrl && !safeUrl) {
      onNotice('Enter a valid http:// or https:// tracking URL.');
      return;
    }
    const initInc = Number(newVehIncAmt) || 0;
    onOnboardVehicle({
      name,
      dailyAmount: Math.max(0, Number(newVehAmount) || 0),
      autoSetupAll,
      startKm: Math.max(0, Number(newVehStartKm) || 0),
      openingDue: Math.max(0, Number(newVehOpeningDue) || 0),
      initialIncomeAmount: initInc > 0 ? initInc : undefined,
      initialIncomeDate: newVehIncDate || todayStr,
      linkedGmail: cleanGmail,
      trackingUrl: safeUrl,
    });
    setNewVehName('');
    setNewVehAmount('400');
    setNewVehStartKm('0');
    setNewVehOpeningDue('0');
    setNewVehIncAmt('');
    setNewVehLinkedGmail('');
    setNewVehTrackingUrl('');
    setNewVehOpen(false);
    onNotice(
      autoSetupAll
        ? `Vehicle ${name} added to Income, Revenue, Quick Entry, Maintenance & Due List.`
        : `Vehicle ${name} added.`
    );
  };

  const handleSaveEditExchangeVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editVeh) return;
    const trimmedNew = editVeh.newName.trim();
    const amt = Number(editVeh.amount);
    if (!trimmedNew || trimmedNew === 'Other') {
      onNotice('Enter a valid vehicle number.');
      return;
    }
    if (
      trimmedNew !== editVeh.oldName &&
      state.veh.some((v) => v.n.toLowerCase() === trimmedNew.toLowerCase())
    ) {
      onNotice('Another vehicle with this number already exists.');
      return;
    }
    if (Number.isNaN(amt) || amt < 0) {
      onNotice('Enter a valid daily amount.');
      return;
    }
    const cleanGmail = sanitizeLinkedGmail(editVeh.linkedGmail);
    if (cleanGmail && !isValidEmailHint(cleanGmail)) {
      onNotice('Enter a valid Gmail address.');
      return;
    }
    const rawUrl = editVeh.trackingUrl.trim();
    const safeUrl = rawUrl ? normalizeSafeTrackingUrl(rawUrl) : '';
    if (rawUrl && !safeUrl) {
      onNotice('Enter a valid http:// or https:// tracking URL.');
      return;
    }
    onExchangeVehicle(editVeh.oldName, trimmedNew, amt, cleanGmail, safeUrl);
    setEditVeh(null);
    onNotice(
      trimmedNew !== editVeh.oldName
        ? `Vehicle ${editVeh.oldName} exchanged with ${trimmedNew} across all records.`
        : `Vehicle ${trimmedNew} updated.`
    );
  };

  const handleSaveIncomeEntryAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!incVeh) {
      onNotice('Select a vehicle.');
      return;
    }
    const [yNum, mNum] = incYm.split('-').map(Number);
    const maxDays = new Date(yNum, mNum, 0).getDate();
    if (!incDay || incDay < 1 || incDay > maxDays) {
      onNotice(`Day must be between 1 and ${maxDays} for ${incYm}.`);
      return;
    }
    const trimmed = incAmt.trim();
    if (trimmed === '') {
      onSetIncomeCell(incYm, incDay, incVeh, null);
      onNotice(`Cleared ${incVeh} on ${incDay}/${mNum}/${yNum}.`);
      return;
    }
    const val = Number(trimmed);
    if (Number.isNaN(val) || val < 0) {
      onNotice('Enter a valid positive amount.');
      return;
    }
    onSetIncomeCell(incYm, incDay, incVeh, val === 0 ? null : val);
    onNotice(`Saved Rs ${formatCurrency(val)} for ${incVeh} on ${incDay}/${mNum}/${yNum}.`);
  };

  const handleSaveMtModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mtModal) return;
    const entry = mtModal.entry;
    if (!entry.v || !entry.d) {
      onNotice('Vehicle and date are required.');
      return;
    }
    const clean: MaintenanceEntry = {
      ...entry,
      p: Math.max(0, Number(entry.p) || 0),
      c: Math.max(0, Number(entry.c) || 0),
      l: Math.max(0, Number(entry.l) || 5000),
      k: Math.max(0, Number(entry.k) || 0),
    };
    if (mtModal.id) {
      onUpdateMaintenanceById(mtModal.id, clean);
      onNotice('Maintenance record updated.');
    } else {
      onAddMaintenance(clean);
      onNotice('Maintenance record added.');
    }
    setMtModal(null);
  };

  const handleSaveDueModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dueModal) return;
    const amt = Number(dueModal.amount);
    if (Number.isNaN(amt) || amt < 0) {
      onNotice('Enter a valid amount.');
      return;
    }
    const payload: DueEntry = {
      d: dueModal.d,
      du: dueModal.type === 'du' ? amt : 0,
      re: dueModal.type === 're' ? amt : 0,
      r: dueModal.r.trim(),
      ok: dueModal.ok,
    };
    if (dueModal.id) {
      onUpdateDueEntryById(dueModal.id, dueModal.driver, payload);
      onNotice('Due ledger entry updated.');
    } else {
      onAddDueEntryAdmin(dueModal.driver, payload);
      onNotice('Due ledger entry added.');
    }
    setDueModal(null);
  };

  const handleAddDriver = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newDriverName.trim().toUpperCase();
    if (!clean) {
      onNotice('Enter a valid driver / person name.');
      return;
    }
    if (state.dr[clean]) {
      onNotice('Driver / person already exists in Due List.');
      return;
    }
    const amt = Math.max(0, Number(newDriverAmount) || 0);
    onAddDriver({
      name: clean,
      date: newDriverDate || todayStr,
      type: newDriverType,
      amount: amt,
      remarks: newDriverRemarks.trim() || 'New registration',
    });
    setSelectedDriver(clean);
    setNewDriverName('');
    setNewDriverAmount('0');
    setNewDriverRemarks('New registration');
    setNewDriverOpen(false);
    onNotice(
      amt > 0
        ? `Registered ${clean} in Due List with opening ${newDriverType === 'du' ? 'Due' : 'Recovery'} of Rs ${formatCurrency(amt)}.`
        : `Registered ${clean} in Due List.`
    );
  };

  const handleRenameDriverSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameDriverModal) return;
    const clean = renameDriverModal.newName.trim().toUpperCase();
    if (!clean) return;
    if (clean !== renameDriverModal.oldName && state.dr[clean]) {
      onNotice('Driver / ledger with this name already exists.');
      return;
    }
    onRenameDriver(renameDriverModal.oldName, clean);
    setSelectedDriver(clean);
    setRenameDriverModal(null);
    onNotice(`Ledger renamed to ${clean}.`);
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
        if (
          !parsed ||
          typeof parsed !== 'object' ||
          Array.isArray(parsed) ||
          !Array.isArray(parsed.veh) ||
          !parsed.inc ||
          typeof parsed.inc !== 'object' ||
          Array.isArray(parsed.inc)
        ) {
          onNotice('Invalid backup file format.');
          return;
        }
        const validVehicles = parsed.veh.filter(
          (v) => v && typeof v === 'object' && typeof v.n === 'string' && v.n.trim() && v.n !== 'Other'
        );
        if (validVehicles.length === 0) {
          onNotice('Backup file must include at least one valid vehicle.');
          return;
        }
        const cleanBackup: AppState = {
          ...parsed,
          target:
            Number.isFinite(Number(parsed.target)) && Number(parsed.target) >= 0
              ? Math.round(Number(parsed.target))
              : 30000,
          veh: validVehicles,
          mt: Array.isArray(parsed.mt)
            ? parsed.mt.filter((row) => row && typeof row === 'object')
            : [],
          dr:
            parsed.dr && typeof parsed.dr === 'object' && !Array.isArray(parsed.dr)
              ? parsed.dr
              : {},
        };
        applyHistoricalImports(cleanBackup);
        onImportState(cleanBackup);
        setTargetInput(String(cleanBackup.target));
        onNotice('Backup restored successfully.');
      } catch {
        onNotice('Could not read backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const allMtVehicles = useMemo(() => {
    const set = new Set<string>(state.veh.map((v) => v.n));
    state.mt.forEach((m) => {
      if (m.v) set.add(m.v);
    });
    return Array.from(set);
  }, [state.veh, state.mt]);

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Monthly Target */}
      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Monthly Target
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Changes only apply from the chosen effective month onward — all past 2025–2026 records keep their original target.
          </p>
        </div>
        <form onSubmit={handleSaveTarget} className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[160px] max-w-xs">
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
          <div className="min-w-[170px]">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Effective From Month
            </label>
            <input
              type="month"
              value={targetEffectiveYm}
              onChange={(e) =>
                setTargetEffectiveYm(e.target.value || currentYmDefault)
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206] whitespace-nowrap shrink-0"
          >
            Save Target
          </button>
        </form>

        {state.targetHistory && Object.keys(state.targetHistory).length > 0 && (
          <div className="border-t border-slate-200/80 dark:border-slate-800 pt-3">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Target History Milestones
            </span>
            <div className="flex flex-wrap gap-2">
              {Object.entries(state.targetHistory)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([ymKey, amt], idx, arr) => {
                  const [yr, mo] = ymKey.split('-').map(Number);
                  const label =
                    ymKey <= '2000-01'
                      ? 'Previous Baseline'
                      : `From ${MONTHS[(mo || 1) - 1]?.slice(0, 3)} ${yr}`;
                  return (
                    <div
                      key={ymKey}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/60 px-3 py-1.5 text-xs"
                    >
                      <span className="text-slate-500 dark:text-slate-400">{label}:</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        Rs {formatCurrency(amt)}
                      </span>
                      {onDeleteTargetMilestone && arr.length > 1 && ymKey > '2000-01' && (
                        <button
                          type="button"
                          onClick={() =>
                            onConfirm(
                              `Remove target milestone (${label}: Rs ${formatCurrency(amt)})?`,
                              () => onDeleteTargetMilestone(ymKey)
                            )
                          }
                          title="Remove milestone"
                          className="ml-0.5 text-slate-400 hover:text-red-500 transition-colors"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </section>

      {/* Vehicles Management */}
      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Vehicles (Fleet Control &amp; Auto-Setup)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Only Admin can add, exchange/rename, activate/deactivate, or delete vehicles across Income, Revenue, Maintenance &amp; Due List.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNewVehIncDate(todayStr);
              setNewVehOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-3.5 py-2 text-xs font-semibold text-[#0c1206] whitespace-nowrap shrink-0"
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
                const hasTracker = Boolean(resolveVehicleTrackingLink(v));
                return (
                  <tr
                    key={v.n}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      isActive ? '' : 'opacity-60'
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {v.n}
                      </div>
                      {(hasTracker || v.linkedGmail) && (
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <MapPin
                            className={`h-3 w-3 shrink-0 ${
                              hasTracker ? 'text-sky-500' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate max-w-[220px]">
                            {v.linkedGmail || (hasTracker ? 'Tracker linked' : '')}
                          </span>
                        </div>
                      )}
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
                          setEditVeh({
                            oldName: v.n,
                            newName: v.n,
                            amount: String(v.e),
                            linkedGmail: v.linkedGmail || '',
                            trackingUrl: v.trackingUrl || '',
                          })
                        }
                        className="inline-flex items-center gap-1 text-lime-700 dark:text-lime-300 hover:underline font-medium"
                      >
                        <ArrowLeftRight className="h-3 w-3" />
                        <span>Edit / Exchange</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteVehTarget(v.n)}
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

      {/* Dedicated Inline Live Tracking & JioTag Configuration */}
      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/35 bg-sky-500/15 text-sky-600 dark:text-sky-300">
            <MapPin className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Live Tracking &amp; JioTag Configuration
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Google blocks other devices from viewing a private Find Hub account unless you paste a <strong>Share device</strong> / <strong>Share location</strong> link (or Google Maps live share link). Paste each vehicle&apos;s share link below so Managers and General users can view locations on their own phones without needing the owner&apos;s Gmail password.
            </p>
          </div>
        </div>

        <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2 border-y border-slate-200/80 dark:border-slate-800/80 py-3 text-xs text-slate-600 dark:text-slate-300">
          <li>
            <span className="font-semibold text-slate-900 dark:text-slate-100">1. Open Find Hub App:</span>{' '}
            On the owner phone, open <strong>Google Find Hub</strong> → select the JioTag.
          </li>
          <li>
            <span className="font-semibold text-slate-900 dark:text-slate-100">2. Copy Share Link:</span>{' '}
            Tap <strong>Share device</strong> (to let viewers accept with their own Gmail) or <strong>Share location</strong> and copy the link.
          </li>
          <li>
            <span className="font-semibold text-slate-900 dark:text-slate-100">3. Paste &amp; Save:</span>{' '}
            Paste that Share Link in the URL box below and click <strong>Save Tracking Info</strong>.
          </li>
        </ol>

        <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
          {state.veh
            .filter((v) => v && v.n && v.n !== 'Other')
            .map((v) => {
              const draft = trackingDrafts[v.n] || {
                linkedGmail: v.linkedGmail || '',
                trackingUrl: v.trackingUrl || '',
              };
              const savedGmail = v.linkedGmail || '';
              const savedUrl = v.trackingUrl || '';
              const isDirty =
                draft.linkedGmail !== savedGmail || draft.trackingUrl !== savedUrl;
              const openFindHubUrl = isValidEmailHint(draft.linkedGmail)
                ? buildFindHubAccountUrl(draft.linkedGmail)
                : FIND_HUB_BASE_URL;
              const shareKind = classifyTrackingLinkKind(
                draft.trackingUrl,
                draft.linkedGmail
              );

              return (
                <form
                  key={v.n}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const rawGmail = draft.linkedGmail.trim();
                    if (rawGmail && !isValidEmailHint(rawGmail)) {
                      onNotice(
                        `Enter a valid Gmail address for vehicle ${v.n}.`
                      );
                      return;
                    }
                    const rawUrl = draft.trackingUrl.trim();
                    const safeUrl = rawUrl ? normalizeSafeTrackingUrl(rawUrl) : undefined;
                    if (rawUrl && !safeUrl) {
                      onNotice(
                        `Enter a valid http:// or https:// tracking URL for ${v.n}.`
                      );
                      return;
                    }
                    const cleanGmail = sanitizeLinkedGmail(rawGmail) || '';
                    onSaveVehicleTracking(v.n, cleanGmail, safeUrl || '');
                    onNotice(
                      safeUrl || cleanGmail
                        ? `Saved Live Tracking info for ${v.n}.`
                        : `Cleared tracking info for ${v.n}.`
                    );
                  }}
                  className="py-3.5 first:pt-1 last:pb-1 space-y-2"
                >
                  <div className="grid grid-cols-1 xl:grid-cols-[100px_minmax(0,1fr)_minmax(0,1.25fr)_auto] gap-3 items-end">
                    <div className="pb-1">
                      <span className="block font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                        {v.n}
                      </span>
                      {v.active === false && (
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                          Inactive
                        </span>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Owner Gmail (Reference)
                      </label>
                      <input
                        type="email"
                        value={draft.linkedGmail}
                        onChange={(e) =>
                          setTrackingDrafts((prev) => ({
                            ...prev,
                            [v.n]: {
                              linkedGmail: e.target.value,
                              trackingUrl: (prev[v.n] || draft).trackingUrl,
                            },
                          }))
                        }
                        placeholder="vehicle.account@gmail.com"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Find Hub Share Link / Live Map URL (Recommended for All Users)
                      </label>
                      <input
                        type="url"
                        value={draft.trackingUrl}
                        onChange={(e) =>
                          setTrackingDrafts((prev) => ({
                            ...prev,
                            [v.n]: {
                              linkedGmail: (prev[v.n] || draft).linkedGmail,
                              trackingUrl: e.target.value,
                            },
                          }))
                        }
                        placeholder="Paste Find Hub Share Device / Share Location or Google Maps share link"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={openFindHubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={
                          isValidEmailHint(draft.linkedGmail)
                            ? `Open Google Find Hub with ${draft.linkedGmail.trim()}`
                            : 'Open Google Find Hub'
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/12 px-3 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Open Find Hub</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      </a>
                      <button
                        type="submit"
                        className={`rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                          isDirty
                            ? 'glass-btn-accent text-[#0c1206]'
                            : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Save Tracking Info
                      </button>
                    </div>
                  </div>

                  {shareKind === 'shared' && (
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Shared link configured — any authorized user can open this on their own phone without the owner&apos;s Gmail password.
                    </p>
                  )}
                  {shareKind === 'private-portal' && (
                    <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      Private Find Hub portal URL detected — phones NOT logged into {draft.linkedGmail.trim() || 'this Gmail'} cannot see it. Replace this with a <strong>Share device</strong> or <strong>Share location</strong> link from the Google Find Hub app so everyone can view.
                    </p>
                  )}
                  {shareKind === 'gmail-only' && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      Owner Gmail only — other phones will only see this vehicle if signed into {draft.linkedGmail.trim()}. Paste a Find Hub <strong>Share device</strong> / <strong>Share location</strong> link above so everyone can view on their own device.
                    </p>
                  )}
                </form>
              );
            })}
        </div>
      </section>

      {/* Admin Data Manager (Income, Maintenance, Due List) */}
      <section className="glass-panel rounded-2xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Admin Data Manager (Add, Edit, Adjust, Exchange &amp; Remove)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Directly add, increase/decrease, modify, or delete any Income, Maintenance, or Due List data.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(
              [
                { id: 'inc', label: 'Income Data' },
                { id: 'mt', label: 'Maintenance Data' },
                { id: 'due', label: 'Due List & Drivers' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDataTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  dataTab === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: INCOME DATA */}
        {dataTab === 'inc' && (
          <div className="tab-panel-enter space-y-4">
            <form
              onSubmit={handleSaveIncomeEntryAdmin}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Month (YYYY-MM)
                  </label>
                  <select
                    value={incYm}
                    onChange={(e) => setIncYm(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                  >
                    {availableMonths.map((mStr) => {
                      const [yr, mo] = mStr.split('-').map(Number);
                      return (
                        <option key={mStr} value={mStr}>
                          {MONTHS[(mo || 1) - 1]} {yr} ({mStr})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Day (1–31)
                  </label>
                  <select
                    value={incDay}
                    onChange={(e) => {
                      const nextD = Number(e.target.value);
                      setIncDay(nextD);
                      const existing = incomeMonthData[ikey(nextD, incVeh)];
                      setIncAmt(existing ? String(existing) : '');
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        Day {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Vehicle
                  </label>
                  <select
                    value={incVeh}
                    onChange={(e) => {
                      const nextV = e.target.value;
                      setIncVeh(nextV);
                      const existing = incomeMonthData[ikey(incDay, nextV)];
                      setIncAmt(existing ? String(existing) : '');
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                  >
                    {incomeVehicles.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Amount (Rs)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={incAmt}
                    onChange={(e) => setIncAmt(e.target.value)}
                    placeholder="e.g. 400"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[-100, -50, 50, 100].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => {
                        const curr = Number(incAmt) || 0;
                        setIncAmt(String(Math.max(0, curr + delta)));
                      }}
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-mono font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {delta > 0 ? `+${delta}` : delta}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!incVeh) return;
                      onSetIncomeCell(incYm, incDay, incVeh, null);
                      setIncAmt('');
                      onNotice(`Removed ${incVeh} entry on Day ${incDay} (${incYm}).`);
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    Remove Cell
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
                  >
                    Save Entry
                  </button>
                </div>
              </div>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                {incomeRows.length} entries in <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{incYm}</span> — Month Total:{' '}
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  Rs {formatCurrency(incomeMonthTotal)}
                </span>
              </span>
              {incomeRows.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onConfirm(
                      `Delete ALL income records for ${incYm}? This cannot be undone.`,
                      () => onClearIncomeMonth(incYm)
                    )
                  }
                  className="text-red-600 dark:text-red-400 hover:underline font-medium"
                >
                  Clear Entire Month ({incYm})
                </button>
              )}
            </div>

            {incomeRows.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-slate-200 dark:border-slate-800 rounded-lg">
                No income entries recorded in {incYm}. Use the form above to add one.
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full border-collapse text-xs sm:text-sm">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2 px-3 text-left font-semibold">Day</th>
                      <th className="py-2 px-3 text-left font-semibold">Vehicle</th>
                      <th className="py-2 px-3 text-right font-semibold">Amount</th>
                      <th className="py-2 px-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {incomeRows.map((row) => (
                      <tr
                        key={`${row.day}-${row.vehicle}`}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">
                          {String(row.day).padStart(2, '0')} ({incYm})
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {row.vehicle}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                          Rs {formatCurrency(row.amount)}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap space-x-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              onSetIncomeCell(
                                incYm,
                                row.day,
                                row.vehicle,
                                Math.max(0, row.amount - 50) || null
                              )
                            }
                            className="font-mono text-slate-600 dark:text-slate-300 hover:underline"
                          >
                            -50
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSetIncomeCell(incYm, row.day, row.vehicle, row.amount + 50)
                            }
                            className="font-mono text-slate-600 dark:text-slate-300 hover:underline"
                          >
                            +50
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIncDay(row.day);
                              setIncVeh(row.vehicle);
                              setIncAmt(String(row.amount));
                            }}
                            className="text-lime-700 dark:text-lime-300 hover:underline font-medium"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onConfirm(
                                `Remove income entry for ${row.vehicle} on Day ${row.day}?`,
                                () => onSetIncomeCell(incYm, row.day, row.vehicle, null)
                              )
                            }
                            className="text-red-600 dark:text-red-400 hover:underline font-medium"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MAINTENANCE DATA */}
        {dataTab === 'mt' && (
          <div className="tab-panel-enter space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Vehicle:
                </label>
                <select
                  value={mtFilterVeh}
                  onChange={(e) => setMtFilterVeh(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">All Vehicles</option>
                  {allMtVehicles.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() =>
                  setMtModal({
                    id: null,
                    entry: {
                      v: mtFilterVeh !== 'ALL' ? mtFilterVeh : state.veh[0]?.n || '4532',
                      d: todayStr,
                      p: 0,
                      c: 0,
                      b: '',
                      l: 5000,
                      g: '',
                      k: 0,
                      y: 'Yes',
                      ph: '',
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-3 py-1.5 text-xs font-semibold text-[#0c1206]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Maintenance</span>
              </button>
            </div>

            {filteredMtRows.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-slate-200 dark:border-slate-800 rounded-lg">
                No maintenance records found.
              </p>
            ) : (
              <div className="max-h-80 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full border-collapse text-xs sm:text-sm">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2 px-3 text-left font-semibold">Vehicle</th>
                      <th className="py-2 px-3 text-left font-semibold">Date</th>
                      <th className="py-2 px-3 text-right font-semibold">KM (Past → Curr)</th>
                      <th className="py-2 px-3 text-left font-semibold">Brand / Garage</th>
                      <th className="py-2 px-3 text-right font-semibold">Cost</th>
                      <th className="py-2 px-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredMtRows.map((row, idx) => (
                      <tr
                        key={row.id || `${row.v}-${row.d}-${idx}`}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {row.v}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                          {formatDateDisplay(row.d)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatCurrency(row.p)} → {formatCurrency(row.c)}
                        </td>
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                          {row.b || '—'} {row.g ? `(${row.g})` : ''}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          Rs {formatCurrency(row.k)}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap space-x-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setMtModal({
                                id: row.id || null,
                                entry: { ...row },
                              })
                            }
                            className="inline-flex items-center gap-1 text-lime-700 dark:text-lime-300 hover:underline font-medium"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!row.id) {
                                onNotice('Unable to locate maintenance record ID.');
                                return;
                              }
                              const docId = row.id;
                              onConfirm(
                                `Delete maintenance entry for ${row.v} (${formatDateDisplay(row.d)})?`,
                                () => onDeleteMaintenanceById(docId)
                              );
                            }}
                            className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 hover:underline font-medium"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: DUE LIST & DRIVERS */}
        {dataTab === 'due' && (
          <div className="tab-panel-enter space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={activeLedgerDriver}
                  onChange={(e) => setSelectedDriver(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100"
                >
                  {driverNames.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                {activeLedgerDriver && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setRenameDriverModal({
                          oldName: activeLedgerDriver,
                          newName: activeLedgerDriver,
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Rename / Exchange
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onConfirm(
                          `Delete driver / ledger "${activeLedgerDriver}" and all its due entries?`,
                          () => onDeleteDriver(activeLedgerDriver)
                        )
                      }
                      className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      Delete Ledger
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNewDriverOpen(true)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  + New Driver
                </button>
                {activeLedgerDriver && (
                  <button
                    type="button"
                    onClick={() =>
                      setDueModal({
                        id: null,
                        driver: activeLedgerDriver,
                        d: todayStr,
                        type: 'du',
                        amount: '',
                        r: '',
                        ok: true,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-3 py-1.5 text-xs font-semibold text-[#0c1206]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Due / Recovery</span>
                  </button>
                )}
              </div>
            </div>

            {activeLedgerDriver && (
              <div className="flex flex-wrap items-center gap-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-4 py-2.5 text-xs">
                <span>
                  Approved Due:{' '}
                  <strong className="font-mono text-red-600 dark:text-red-400">
                    Rs {formatCurrency(activeDriverTotals.du)}
                  </strong>
                </span>
                <span>
                  Approved Recovery:{' '}
                  <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                    Rs {formatCurrency(activeDriverTotals.re)}
                  </strong>
                </span>
                <span>
                  Net Balance:{' '}
                  <strong className="font-mono text-slate-900 dark:text-slate-100">
                    Rs {formatCurrency(activeDriverTotals.bal)}
                  </strong>
                </span>
              </div>
            )}

            {activeDriverEntries.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-slate-200 dark:border-slate-800 rounded-lg">
                No due or recovery entries for {activeLedgerDriver || 'this ledger'}.
              </p>
            ) : (
              <div className="max-h-80 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full border-collapse text-xs sm:text-sm">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2 px-3 text-left font-semibold">Date</th>
                      <th className="py-2 px-3 text-right font-semibold">Due</th>
                      <th className="py-2 px-3 text-right font-semibold">Recovery</th>
                      <th className="py-2 px-3 text-left font-semibold">Remarks</th>
                      <th className="py-2 px-3 text-left font-semibold">Status</th>
                      <th className="py-2 px-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeDriverEntries.map((row, idx) => (
                      <tr
                        key={row.id || `${row.d}-${idx}`}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">
                          {formatDateDisplay(row.d)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                          {row.du > 0 ? `Rs ${formatCurrency(row.du)}` : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          {row.re > 0 ? `Rs ${formatCurrency(row.re)}` : '—'}
                        </td>
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                          {row.r || '—'}
                        </td>
                        <td className="py-2 px-3">
                          {row.ok ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium text-xs">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approved
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium text-xs">
                              <Clock className="h-3.5 w-3.5" />
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap space-x-2 text-xs">
                          {!row.ok && row.id && (
                            <button
                              type="button"
                              onClick={() => onApproveDueEntryById(row.id!)}
                              className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                            >
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setDueModal({
                                id: row.id || null,
                                driver: activeLedgerDriver,
                                d: row.d || todayStr,
                                type: row.re > 0 && row.du === 0 ? 're' : 'du',
                                amount: String(row.re > 0 && row.du === 0 ? row.re : row.du),
                                r: row.r || '',
                                ok: Boolean(row.ok),
                              })
                            }
                            className="text-lime-700 dark:text-lime-300 hover:underline font-medium"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!row.id) {
                                onNotice('Unable to locate due entry ID.');
                                return;
                              }
                              const docId = row.id;
                              onConfirm('Delete this due entry?', () => onDeleteDueEntryById(docId));
                            }}
                            className="text-red-600 dark:text-red-400 hover:underline font-medium"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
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
                className="text-xs font-medium text-lime-700 dark:text-lime-300 hover:underline"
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
                      className="text-lime-700 dark:text-lime-300 hover:underline"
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
                className="text-xs font-medium text-lime-700 dark:text-lime-300 hover:underline"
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
                      className="text-lime-700 dark:text-lime-300 hover:underline"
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
            Data Backup &amp; Restore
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

      {/* MODALS */}

      {/* New Vehicle Onboarding Modal */}
      <Modal
        open={newVehOpen}
        onClose={() => setNewVehOpen(false)}
        title="New Vehicle — Full Setup"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAddVehicle} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Vehicle Number
              </label>
              <input
                type="text"
                autoFocus
                value={newVehName}
                onChange={(e) => setNewVehName(e.target.value)}
                placeholder="e.g. 1234"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Fixed Daily Amount (Rs)
              </label>
              <input
                type="number"
                min="0"
                value={newVehAmount}
                onChange={(e) => setNewVehAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSetupAll}
              onChange={(e) => setAutoSetupAll(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-lime-500 text-lime-600"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Automatically setup across <strong>Income, Revenue, Quick Entry, Maintenance &amp; Due List</strong>
            </span>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Opening Income (Rs, Optional)
              </label>
              <input
                type="number"
                min="0"
                value={newVehIncAmt}
                onChange={(e) => setNewVehIncAmt(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Income Date
              </label>
              <input
                type="date"
                value={newVehIncDate}
                onChange={(e) => setNewVehIncDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {autoSetupAll && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Starting KM (Maintenance)
                </label>
                <input
                  type="number"
                  min="0"
                  value={newVehStartKm}
                  onChange={(e) => setNewVehStartKm(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Opening Due (Rs, 0 = No due)
                </label>
                <input
                  type="number"
                  min="0"
                  value={newVehOpeningDue}
                  onChange={(e) => setNewVehOpeningDue(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          <div className="space-y-3 border-t border-slate-200/80 dark:border-slate-800 pt-3">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Live Tracking (Optional)
            </span>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Linked Gmail Account (Reference)
              </label>
              <input
                type="email"
                value={newVehLinkedGmail}
                onChange={(e) => setNewVehLinkedGmail(e.target.value)}
                placeholder="e.g. example@gmail.com"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Google Find Hub / Tracking URL
              </label>
              <input
                type="url"
                value={newVehTrackingUrl}
                onChange={(e) => setNewVehTrackingUrl(e.target.value)}
                placeholder="https://www.google.com/android/find/..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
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
              className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
            >
              Add &amp; Setup Vehicle
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit / Exchange Vehicle Modal */}
      <Modal
        open={Boolean(editVeh)}
        onClose={() => setEditVeh(null)}
        title={editVeh ? `Edit / Exchange — ${editVeh.oldName}` : ''}
        maxWidthClass="max-w-md"
      >
        {editVeh && (
          <form onSubmit={handleSaveEditExchangeVehicle} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Vehicle Number (Rename / Exchange across all records)
              </label>
              <input
                type="text"
                value={editVeh.newName}
                onChange={(e) => setEditVeh({ ...editVeh, newName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Fixed Daily Amount (Rs)
              </label>
              <input
                type="number"
                min="0"
                value={editVeh.amount}
                onChange={(e) => setEditVeh({ ...editVeh, amount: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[-100, -50, 50, 100].map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => {
                      const curr = Number(editVeh.amount) || 0;
                      setEditVeh({
                        ...editVeh,
                        amount: String(Math.max(0, curr + delta)),
                      });
                    }}
                    className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {delta > 0 ? `+${delta}` : delta}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-200/80 dark:border-slate-800 pt-3">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Live Tracking Configuration
              </span>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Linked Gmail Account (Reference)
                </label>
                <input
                  type="email"
                  value={editVeh.linkedGmail}
                  onChange={(e) =>
                    setEditVeh({ ...editVeh, linkedGmail: e.target.value })
                  }
                  placeholder="e.g. example@gmail.com"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Google Find Hub / Tracking URL
                </label>
                <input
                  type="url"
                  value={editVeh.trackingUrl}
                  onChange={(e) =>
                    setEditVeh({ ...editVeh, trackingUrl: e.target.value })
                  }
                  placeholder="https://www.google.com/android/find/..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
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
                className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
              >
                Save Changes
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Vehicle Modal */}
      <Modal
        open={Boolean(deleteVehTarget)}
        onClose={() => setDeleteVehTarget(null)}
        title={deleteVehTarget ? `Delete Vehicle ${deleteVehTarget}` : ''}
        maxWidthClass="max-w-sm"
      >
        {deleteVehTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Choose whether to remove only vehicle <strong>{deleteVehTarget}</strong> from the active list, or wipe all its Income, Maintenance &amp; Due List history as well.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  onDeleteVehicleWithOption(deleteVehTarget, false);
                  setDeleteVehTarget(null);
                  onNotice(`Removed vehicle ${deleteVehTarget} (history kept).`);
                }}
                className="w-full px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Remove Vehicle Only (Keep History)
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteVehicleWithOption(deleteVehTarget, true);
                  setDeleteVehTarget(null);
                  onNotice(`Deleted vehicle ${deleteVehTarget} and wiped all its records.`);
                }}
                className="w-full px-4 py-2.5 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                Delete Vehicle + Wipe All Its History
              </button>
              <button
                type="button"
                onClick={() => setDeleteVehTarget(null)}
                className="w-full px-4 py-2 text-sm font-medium rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Maintenance Modal */}
      <Modal
        open={Boolean(mtModal)}
        onClose={() => setMtModal(null)}
        title={mtModal?.id ? 'Edit Maintenance Record' : 'Add Maintenance Record'}
        maxWidthClass="max-w-md"
      >
        {mtModal && (
          <form onSubmit={handleSaveMtModal} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Vehicle
                </label>
                <select
                  value={mtModal.entry.v}
                  onChange={(e) =>
                    setMtModal({
                      ...mtModal,
                      entry: { ...mtModal.entry, v: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                >
                  {allMtVehicles.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={mtModal.entry.d}
                  onChange={(e) =>
                    setMtModal({
                      ...mtModal,
                      entry: { ...mtModal.entry, d: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Past KM
                </label>
                <input
                  type="number"
                  min="0"
                  value={mtModal.entry.p}
                  onChange={(e) =>
                    setMtModal({
                      ...mtModal,
                      entry: { ...mtModal.entry, p: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Current KM
                </label>
                <input
                  type="number"
                  min="0"
                  value={mtModal.entry.c}
                  onChange={(e) =>
                    setMtModal({
                      ...mtModal,
                      entry: { ...mtModal.entry, c: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Oil Brand / Part
                </label>
                <input
                  type="text"
                  value={mtModal.entry.b}
                  onChange={(e) =>
                    setMtModal({
                      ...mtModal,
                      entry: { ...mtModal.entry, b: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Next Limit (KM)
                </label>
                <input
                  type="number"
                  min="0"
                  value={mtModal.entry.l}
                  onChange={(e) =>
                    setMtModal({
                      ...mtModal,
                      entry: { ...mtModal.entry, l: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Garage
                </label>
                <input
                  type="text"
                  value={mtModal.entry.g}
                  onChange={(e) =>
                    setMtModal({
                      ...mtModal,
                      entry: { ...mtModal.entry, g: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Cost (Rs)
                </label>
                <input
                  type="number"
                  min="0"
                  value={mtModal.entry.k}
                  onChange={(e) =>
                    setMtModal({
                      ...mtModal,
                      entry: { ...mtModal.entry, k: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Changed?
                </label>
                <select
                  value={mtModal.entry.y}
                  onChange={(e) =>
                    setMtModal({
                      ...mtModal,
                      entry: { ...mtModal.entry, y: e.target.value as 'Yes' | 'No' },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMtModal(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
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
        )}
      </Modal>

      {/* Add / Edit Due Entry Modal */}
      <Modal
        open={Boolean(dueModal)}
        onClose={() => setDueModal(null)}
        title={dueModal?.id ? 'Edit Due / Recovery Entry' : 'Add Due / Recovery Entry'}
        maxWidthClass="max-w-sm"
      >
        {dueModal && (
          <form onSubmit={handleSaveDueModal} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Driver / Vehicle Ledger
                </label>
                <select
                  value={dueModal.driver}
                  onChange={(e) => setDueModal({ ...dueModal, driver: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                >
                  {driverNames.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={dueModal.d}
                  onChange={(e) => setDueModal({ ...dueModal, d: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Type
                </label>
                <select
                  value={dueModal.type}
                  onChange={(e) =>
                    setDueModal({ ...dueModal, type: e.target.value as 'du' | 're' })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="du">Due</option>
                  <option value="re">Recovery</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Amount (Rs)
                </label>
                <input
                  type="number"
                  min="0"
                  value={dueModal.amount}
                  onChange={(e) => setDueModal({ ...dueModal, amount: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[-100, -50, 50, 100].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => {
                    const curr = Number(dueModal.amount) || 0;
                    setDueModal({
                      ...dueModal,
                      amount: String(Math.max(0, curr + delta)),
                    });
                  }}
                  className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {delta > 0 ? `+${delta}` : delta}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Remarks
              </label>
              <input
                type="text"
                value={dueModal.r}
                onChange={(e) => setDueModal({ ...dueModal, r: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={dueModal.ok}
                onChange={(e) => setDueModal({ ...dueModal, ok: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 accent-lime-500 text-lime-600"
              />
              <span>Approved (included in total balance)</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDueModal(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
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
        )}
      </Modal>

      {/* New Driver Modal */}
      <Modal
        open={newDriverOpen}
        onClose={() => setNewDriverOpen(false)}
        title="New Person / Due Ledger Registration"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleAddDriver} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Person / Driver Name
              </label>
              <input
                type="text"
                autoFocus
                value={newDriverName}
                onChange={(e) => setNewDriverName(e.target.value)}
                placeholder="e.g. RAHUL"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Date
              </label>
              <input
                type="date"
                value={newDriverDate}
                onChange={(e) => setNewDriverDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Opening Type
              </label>
              <select
                value={newDriverType}
                onChange={(e) => setNewDriverType(e.target.value as 'du' | 're')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="du">Due</option>
                <option value="re">Recovery</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Opening Price (Rs)
              </label>
              <input
                type="number"
                min="0"
                value={newDriverAmount}
                onChange={(e) => setNewDriverAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Remarks
            </label>
            <input
              type="text"
              value={newDriverRemarks}
              onChange={(e) => setNewDriverRemarks(e.target.value)}
              placeholder="New registration"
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
              className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
            >
              Register
            </button>
          </div>
        </form>
      </Modal>

      {/* Rename Driver Modal */}
      <Modal
        open={Boolean(renameDriverModal)}
        onClose={() => setRenameDriverModal(null)}
        title="Rename / Exchange Driver Ledger"
        maxWidthClass="max-w-sm"
      >
        {renameDriverModal && (
          <form onSubmit={handleRenameDriverSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                New Name
              </label>
              <input
                type="text"
                autoFocus
                value={renameDriverModal.newName}
                onChange={(e) =>
                  setRenameDriverModal({ ...renameDriverModal, newName: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRenameDriverModal(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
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
        )}
      </Modal>

      {/* Quick Entry Modal */}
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
                className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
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
