import React, { useMemo, useRef, useState } from 'react';
import { Plus, Paperclip, Trash2, Search, X } from 'lucide-react';
import type { AppState, MaintenanceEntry } from '../types/fleet';
import { formatCurrency, formatDateDisplay, getLocalDateStr } from '../data/seed';
import { isSafeImageDataUrl } from '../utils/docStatus';
import {
  DEFAULT_MAINTENANCE_LIMIT_KM,
  DEFAULT_MAINTENANCE_LIMIT_MONTHS,
  evaluateMaintenanceEntry,
  getMaintenanceAlerts,
} from '../utils/maintenanceStatus';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { usePagination } from '../hooks/usePagination';
import { PaginationControls } from './PaginationControls';
import { Modal } from './Modal';

interface MaintenanceViewProps {
  state: AppState;
  isAdmin: boolean;
  privacyMode?: boolean;
  onAddEntry: (entry: MaintenanceEntry) => void;
  onUpdateEntry: (index: number, entry: MaintenanceEntry) => void;
  onDeleteEntry: (index: number) => void;
  onConfirm: (msg: string, action: () => void) => void;
  onNotice: (msg: string) => void;
}

export function MaintenanceView({
  state,
  isAdmin,
  onAddEntry,
  onUpdateEntry,
  onDeleteEntry,
  onConfirm,
  onNotice,
}: MaintenanceViewProps) {
  const [vehFilter, setVehFilter] = useState<string>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput.trim().toLowerCase(), 350);
  const [savingEntry, setSavingEntry] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [editRowId, setEditRowId] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ src: string; rowIdx: number | null; rowId?: string } | null>(null);
  const attachTargetRef = useRef<{ idx: number; id?: string } | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const quickAttachInputRef = useRef<HTMLInputElement | null>(null);

  const vehicles = state.veh.map((v) => v.n);

  const [formState, setFormState] = useState<MaintenanceEntry>({
    v: vehicles[0] || '',
    d: getLocalDateStr(),
    p: 0,
    c: 0,
    b: '',
    l: DEFAULT_MAINTENANCE_LIMIT_KM,
    lm: DEFAULT_MAINTENANCE_LIMIT_MONTHS,
    g: '',
    k: 0,
    y: 'No',
    ph: '',
  });

  const resolveRowIndex = (idx: number | null, id?: string | null): number => {
    if (id) {
      const found = state.mt.findIndex((r) => r.id === id);
      if (found >= 0) return found;
    }
    return idx !== null && state.mt[idx] ? idx : -1;
  };

  const getPreviousCurrentKm = (vehicleName: string, onOrBeforeDate?: string): number => {
    if (!vehicleName) return 0;
    let best: MaintenanceEntry | null = null;
    for (const r of state.mt) {
      if (r.v !== vehicleName) continue;
      if (onOrBeforeDate && r.d > onOrBeforeDate) continue;
      if (!best || r.d > best.d || (r.d === best.d && r.c >= best.c)) {
        best = r;
      }
    }
    return best ? best.c : 0;
  };

  const openNewForm = () => {
    if (!isAdmin) return;
    const defaultVeh = vehicles[0] || '';
    const today = getLocalDateStr();
    setEditIndex(null);
    setEditRowId(null);
    setFormState({
      v: defaultVeh,
      d: today,
      p: getPreviousCurrentKm(defaultVeh, today),
      c: 0,
      b: '',
      l: DEFAULT_MAINTENANCE_LIMIT_KM,
      lm: DEFAULT_MAINTENANCE_LIMIT_MONTHS,
      g: '',
      k: 0,
      y: 'No',
      ph: '',
    });
    setFormOpen(true);
  };

  const openEditForm = (idx: number) => {
    if (!isAdmin || !state.mt[idx]) return;
    const existing = state.mt[idx];
    setEditIndex(idx);
    setEditRowId(existing.id || null);
    setFormState({
      ...existing,
      l: existing.l || DEFAULT_MAINTENANCE_LIMIT_KM,
      lm: existing.lm || DEFAULT_MAINTENANCE_LIMIT_MONTHS,
    });
    setFormOpen(true);
  };

  const handleVehicleChange = (newVeh: string) => {
    if (editIndex === null) {
      setFormState((prev) => ({
        ...prev,
        v: newVeh,
        p: getPreviousCurrentKm(newVeh, prev.d),
      }));
    } else {
      setFormState((prev) => ({ ...prev, v: newVeh }));
    }
  };

  const handleDateChange = (newDate: string) => {
    if (editIndex === null) {
      setFormState((prev) => ({
        ...prev,
        d: newDate,
        p: getPreviousCurrentKm(prev.v, newDate),
      }));
    } else {
      setFormState((prev) => ({ ...prev, d: newDate }));
    }
  };

  const compressImageFile = (file: File, onDone: (dataUrl: string) => void) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        if (!img.width || !img.height) {
          throw new Error('Invalid image');
        }
        const scale = Math.min(1, 640 / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          onNotice('Could not process image. Please try another photo.');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let out = canvas.toDataURL('image/jpeg', 0.68);
        for (const q of [0.54, 0.42, 0.32]) {
          if (out.length <= 165000) break;
          out = canvas.toDataURL('image/jpeg', q);
        }
        if (isSafeImageDataUrl(out)) {
          onDone(out);
        } else {
          onNotice('Selected image could not be saved. Please try another.');
        }
      } catch {
        onNotice('Could not process image. Please try another photo.');
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      const reader = new FileReader();
      reader.onload = () => {
        if (
          typeof reader.result === 'string' &&
          reader.result.length <= 190000 &&
          isSafeImageDataUrl(reader.result)
        ) {
          onDone(reader.result);
        } else {
          onNotice('Selected image is too large or unsupported. Please pick a smaller image.');
        }
      };
      reader.readAsDataURL(file);
    };
    img.src = url;
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin) return;
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;
    compressImageFile(file, (dataUrl) => {
      setFormState((prev) => ({ ...prev, ph: dataUrl }));
    });
  };

  const handleQuickRowAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin) return;
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    const target = attachTargetRef.current;
    attachTargetRef.current = null;
    inputEl.value = '';
    if (!file || !target) return;
    compressImageFile(file, (dataUrl) => {
      const resolvedIdx = resolveRowIndex(target.idx, target.id);
      if (resolvedIdx < 0 || !state.mt[resolvedIdx]) {
        onNotice('This maintenance row was updated or removed. Please try again.');
        return;
      }
      onUpdateEntry(resolvedIdx, { ...state.mt[resolvedIdx], ph: dataUrl });
      setPhotoPreview((prev) =>
        prev && (prev.rowId && target.id ? prev.rowId === target.id : prev.rowIdx === resolvedIdx)
          ? { src: dataUrl, rowIdx: resolvedIdx, rowId: state.mt[resolvedIdx].id }
          : prev
      );
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || savingEntry) return;
    if (!formState.v) {
      onNotice('Select a vehicle first.');
      return;
    }
    if (!formState.d || Number(formState.c) <= 0) {
      onNotice('Enter a valid date and Current KM.');
      return;
    }
    const autoPastKm =
      editIndex === null ? getPreviousCurrentKm(formState.v, formState.d) : Math.max(0, Number(formState.p) || 0);
    if (Number(formState.c) < autoPastKm) {
      onNotice(`Current KM cannot be less than previous reading (${formatCurrency(autoPastKm)} km).`);
      return;
    }
    setSavingEntry(true);
    const cleanEntry: MaintenanceEntry = {
      ...formState,
      b: formState.b.trim(),
      g: formState.g.trim(),
      p: Math.max(0, Math.round(autoPastKm)),
      c: Math.max(0, Math.round(Number(formState.c) || 0)),
      l: Math.max(100, Math.min(1000000, Math.round(Number(formState.l) || DEFAULT_MAINTENANCE_LIMIT_KM))),
      lm: Math.max(1, Math.min(60, Math.round(Number(formState.lm) || DEFAULT_MAINTENANCE_LIMIT_MONTHS))),
      k: Math.max(0, Math.round(Number(formState.k) || 0)),
      ph: isSafeImageDataUrl(formState.ph) ? formState.ph : '',
    };
    if (editIndex !== null) {
      const resolvedIdx = resolveRowIndex(editIndex, editRowId);
      if (resolvedIdx < 0) {
        onNotice('This maintenance entry was already removed.');
        setSavingEntry(false);
        setFormOpen(false);
        return;
      }
      onUpdateEntry(resolvedIdx, cleanEntry);
    } else {
      onAddEntry(cleanEntry);
    }
    setFormOpen(false);
    setEditIndex(null);
    setEditRowId(null);
    window.setTimeout(() => setSavingEntry(false), 600);
  };

  const maintAlerts = useMemo(() => getMaintenanceAlerts(state.mt), [state.mt]);

  const formPreviewEval = useMemo(
    () =>
      evaluateMaintenanceEntry({
        ...formState,
        c: Number(formState.c) || 0,
        l: Number(formState.l) || DEFAULT_MAINTENANCE_LIMIT_KM,
        lm: Number(formState.lm) || DEFAULT_MAINTENANCE_LIMIT_MONTHS,
      }),
    [formState]
  );

  const filteredRows = useMemo(() => {
    return state.mt
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => {
        if (vehFilter !== 'ALL' && row.v !== vehFilter) return false;
        if (debouncedSearch) {
          const hay = `${row.v} ${row.d} ${row.b} ${row.g}`.toLowerCase();
          if (!hay.includes(debouncedSearch)) return false;
        }
        return true;
      });
  }, [state.mt, vehFilter, debouncedSearch]);

  const pagination = usePagination(filteredRows, {
    initialPageSize: 25,
    resetKey: `${vehFilter}|${debouncedSearch}`,
  });

  return (
    <div className="space-y-5">
      {/* Deep Green Glass Hero Filter Toolbar */}
      <div className="glass-hero card-stagger-in rounded-2xl p-5 text-white flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-lime-300/20 bg-black/30 p-1 backdrop-blur-sm">
            {(['ALL', ...vehicles] as string[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVehFilter(v)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  vehFilter === v
                    ? 'bg-lime-300 text-[#0c1206] shadow-sm'
                    : 'text-lime-100/80 hover:text-white hover:bg-white/10'
                }`}
              >
                {v === 'ALL' ? 'All Vehicles' : v}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[170px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-lime-100/60" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search vehicle, brand, garage…"
              aria-label="Search maintenance records"
              className="w-full rounded-xl border border-lime-300/20 bg-black/35 pl-8 pr-7 py-1.5 text-xs text-white placeholder:text-lime-100/45 focus:outline-none focus:ring-2 focus:ring-lime-300/40"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-lime-100/60 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-1.5 rounded-xl glass-btn-accent px-4 py-2 text-sm font-semibold text-[#0c1206] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>New Entry</span>
          </button>
        )}
      </div>

      {/* Maintenance Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        {filteredRows.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No maintenance entries match the current filter.
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={openNewForm}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-4 py-2 text-sm font-semibold text-[#0c1206]"
              >
                <Plus className="h-4 w-4" />
                <span>Log Service Entry</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Vehicle</th>
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Past KM</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Current KM</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Driven</th>
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Oil Brand</th>
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Garage</th>
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Filter</th>
                  <th className="py-2.5 px-3 text-center font-semibold whitespace-nowrap">Attachment</th>
                  {isAdmin && (
                    <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Admin</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagination.items.map(({ row, idx }) => {
                  const driven = row.c - row.p;
                  const latestForVeh = maintAlerts.latestByVehicleKey.get(row.v);
                  const isLatestRow = Boolean(
                    latestForVeh &&
                      (row.id && latestForVeh.id
                        ? row.id === latestForVeh.id
                        : row.d === latestForVeh.d && row.c === latestForVeh.c)
                  );
                  const latestEval = isLatestRow ? maintAlerts.byVehicle.get(row.v) : null;
                  const rowStatus = latestEval?.status ?? 'ok';

                  return (
                    <tr
                      key={row.id || `${row.v}-${row.d}-${idx}`}
                      title={
                        latestEval && rowStatus !== 'ok'
                          ? `${latestEval.label} · ${latestEval.detail}`
                          : undefined
                      }
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row.v}</span>
                          {rowStatus === 'overdue' && (
                            <span
                              className="relative flex h-2 w-2 shrink-0"
                              title={latestEval?.label}
                              aria-label={latestEval?.label}
                            >
                              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
                              <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                            </span>
                          )}
                          {rowStatus === 'soon' && (
                            <span
                              className="inline-block h-2 w-2 rounded-full bg-amber-400 shrink-0"
                              title={latestEval?.label}
                              aria-label={latestEval?.label}
                            />
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDateDisplay(row.d)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatCurrency(row.p)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(row.c)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatCurrency(driven)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.b || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.g || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.y}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {isSafeImageDataUrl(row.ph) ? (
                          <button
                            type="button"
                            onClick={() => setPhotoPreview({ src: row.ph!, rowIdx: idx, rowId: row.id })}
                            title="View attachment"
                            aria-label="View attachment"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-lime-400 hover:bg-emerald-500/25 transition-colors cursor-pointer"
                          >
                            <Paperclip className="h-4 w-4 -rotate-45" />
                          </button>
                        ) : isAdmin ? (
                          <button
                            type="button"
                            onClick={() => {
                              attachTargetRef.current = { idx, id: row.id };
                              quickAttachInputRef.current?.click();
                            }}
                            title="Attach"
                            aria-label="Add attachment"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-lime-300 hover:border-emerald-500/40 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                          >
                            <Paperclip className="h-4 w-4 -rotate-45" />
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditForm(idx)}
                            className="text-lime-700 dark:text-lime-300 hover:underline font-medium cursor-pointer"
                          >
                            Edit
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <PaginationControls
          totalItems={pagination.totalItems}
          visibleCount={pagination.visibleCount}
          remainingCount={pagination.remainingCount}
          hasMore={pagination.hasMore}
          onLoadMore={pagination.loadMore}
          label="service logs"
        />
        <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          Changes are saved directly and notify everyone automatically.
        </div>
      </div>

      {/* Entry Form Modal */}
      <Modal
        open={isAdmin && formOpen}
        onClose={() => setFormOpen(false)}
        title={editIndex !== null ? 'Edit Engine Oil Entry' : 'Engine Oil Entry'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Vehicle
              </label>
              <select
                value={formState.v}
                onChange={(e) => handleVehicleChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {[
                  ...vehicles,
                  ...(formState.v && !vehicles.includes(formState.v) ? [formState.v] : []),
                ].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Change Date
              </label>
              <input
                type="date"
                value={formState.d}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Current KM
              </label>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={formState.c || ''}
                onChange={(e) => setFormState({ ...formState, c: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Oil Brand
              </label>
              <input
                type="text"
                value={formState.b}
                onChange={(e) => setFormState({ ...formState, b: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Next Limit (KM)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000}
                  inputMode="numeric"
                  value={formState.l || ''}
                  onChange={(e) => setFormState({ ...formState, l: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Next Limit (Months)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  inputMode="numeric"
                  value={formState.lm ?? DEFAULT_MAINTENANCE_LIMIT_MONTHS}
                  onChange={(e) =>
                    setFormState({ ...formState, lm: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            {formPreviewEval.nextDueDate && (
              <p
                className={`text-[11px] font-medium px-2.5 py-1.5 rounded-lg border ${
                  formPreviewEval.status === 'overdue'
                    ? 'border-red-500/40 bg-red-500/12 text-red-700 dark:text-red-300'
                    : formPreviewEval.status === 'soon'
                      ? 'border-amber-400/55 bg-amber-400/15 text-amber-800 dark:text-amber-300'
                      : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-lime-300'
                }`}
              >
                Alert at{' '}
                {formState.c > 0
                  ? `${formatCurrency(formPreviewEval.nextDueKm)} km OR `
                  : `${formatCurrency(formPreviewEval.limitKm)} km OR `}
                {formPreviewEval.nextDueDateLabel} (yellow 7 days before)
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Garage
              </label>
              <input
                type="text"
                value={formState.g}
                onChange={(e) => setFormState({ ...formState, g: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Filter
              </label>
              <select
                value={formState.y}
                onChange={(e) =>
                  setFormState({ ...formState, y: e.target.value as 'Yes' | 'No' })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="sr-only"
            />
            {isSafeImageDataUrl(formState.ph) ? (
              <div className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPhotoPreview({ src: formState.ph, rowIdx: null })}
                  aria-label="View attachment"
                  className="shrink-0 rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 cursor-pointer"
                >
                  <img
                    src={formState.ph}
                    alt="Attached file preview"
                    className="h-14 w-14 object-cover bg-slate-100 dark:bg-slate-900"
                  />
                </button>
                <div className="flex-1 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    title="Change attachment"
                    aria-label="Change attachment"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-lime-400 hover:bg-emerald-500/25 cursor-pointer"
                  >
                    <Paperclip className="h-4 w-4 -rotate-45" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormState((prev) => ({ ...prev, ph: '' }))}
                    title="Remove"
                    aria-label="Remove attachment"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-300/70 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                title="Attach"
                aria-label="Add attachment"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-emerald-500/10 hover:border-emerald-500/50 hover:text-emerald-700 dark:hover:text-lime-300 transition-colors cursor-pointer"
              >
                <Paperclip className="h-5 w-5 -rotate-45" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div>
              {editIndex !== null && (
                <button
                  type="button"
                  onClick={() => {
                    const resolvedIdx = resolveRowIndex(editIndex, editRowId);
                    if (resolvedIdx < 0) {
                      onNotice('This maintenance entry was already removed.');
                      setFormOpen(false);
                      return;
                    }
                    onConfirm('Delete this maintenance entry?', () => {
                      onDeleteEntry(resolvedIdx);
                      setFormOpen(false);
                      setEditIndex(null);
                      setEditRowId(null);
                    });
                  }}
                  className="px-3.5 py-2 text-sm font-semibold rounded-lg border border-red-500/45 bg-red-500/12 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer"
                >
                  Delete Status
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEntry}
                className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206] disabled:opacity-60 cursor-pointer"
              >
                {savingEntry ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Attachment Preview Lightbox */}
      <Modal
        open={Boolean(photoPreview)}
        onClose={() => setPhotoPreview(null)}
        title="Preview"
        maxWidthClass="max-w-lg"
      >
        {photoPreview && isSafeImageDataUrl(photoPreview.src) && (
          <div className="space-y-3">
            <img
              src={photoPreview.src}
              alt="Attachment preview"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800"
            />
            {isAdmin &&
              photoPreview.rowIdx !== null &&
              resolveRowIndex(photoPreview.rowIdx, photoPreview.rowId) >= 0 && (
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const resolvedIdx = resolveRowIndex(photoPreview.rowIdx, photoPreview.rowId);
                    if (resolvedIdx >= 0) {
                      attachTargetRef.current = {
                        idx: resolvedIdx,
                        id: state.mt[resolvedIdx]?.id,
                      };
                      quickAttachInputRef.current?.click();
                    }
                  }}
                  title="Change attachment"
                  aria-label="Change attachment"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-lime-400 hover:bg-emerald-500/25 cursor-pointer"
                >
                  <Paperclip className="h-4 w-4 -rotate-45" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const resolvedIdx = resolveRowIndex(photoPreview.rowIdx, photoPreview.rowId);
                    if (resolvedIdx < 0 || !state.mt[resolvedIdx]) return;
                    onConfirm('Remove this attachment?', () => {
                      onUpdateEntry(resolvedIdx, { ...state.mt[resolvedIdx], ph: '' });
                      setPhotoPreview(null);
                    });
                  }}
                  title="Remove"
                  aria-label="Remove attachment"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-300/80 dark:border-red-900/70 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
      {/* Hidden Gallery Input for 1-Tap Row Attach */}
      {isAdmin && (
        <input
          ref={quickAttachInputRef}
          type="file"
          accept="image/*"
          onChange={handleQuickRowAttach}
          className="sr-only"
        />
      )}
    </div>
  );
}
