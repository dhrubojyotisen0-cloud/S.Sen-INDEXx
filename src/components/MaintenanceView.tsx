import React, { useMemo, useRef, useState } from 'react';
import { Plus, Eye, AlertTriangle, CheckCircle2, ImagePlus, Trash2, RefreshCw, Search, X } from 'lucide-react';
import type { AppState, MaintenanceEntry } from '../types/fleet';
import { formatCurrency, formatDateDisplay, getLocalDateStr, maskCurrency } from '../data/seed';
import { isSafeImageDataUrl } from '../utils/docStatus';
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
  privacyMode = false,
  onAddEntry,
  onUpdateEntry,
  onDeleteEntry,
  onConfirm,
  onNotice,
}: MaintenanceViewProps) {
  const [vehFilter, setVehFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OK' | 'OVERDUE'>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput.trim().toLowerCase(), 350);
  const [savingEntry, setSavingEntry] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [attachRowIdx, setAttachRowIdx] = useState<number | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const quickAttachInputRef = useRef<HTMLInputElement | null>(null);

  const vehicles = state.veh.map((v) => v.n);

  const [formState, setFormState] = useState<MaintenanceEntry>({
    v: vehicles[0] || '',
    d: getLocalDateStr(),
    p: 0,
    c: 0,
    b: '',
    l: 5000,
    g: '',
    k: 0,
    y: 'No',
    ph: '',
  });

  const openNewForm = () => {
    if (!isAdmin) return;
    const defaultVeh = vehicles[0] || '';
    const lastForVeh = [...state.mt].reverse().find((r) => r.v === defaultVeh);
    setEditIndex(null);
    setFormState({
      v: defaultVeh,
      d: getLocalDateStr(),
      p: lastForVeh ? lastForVeh.c : 0,
      c: 0,
      b: '',
      l: 5000,
      g: '',
      k: 0,
      y: 'No',
      ph: '',
    });
    setFormOpen(true);
  };

  const openEditForm = (idx: number) => {
    if (!isAdmin) return;
    setEditIndex(idx);
    setFormState({ ...state.mt[idx] });
    setFormOpen(true);
  };

  const handleVehicleChange = (newVeh: string) => {
    if (editIndex === null) {
      const lastForVeh = [...state.mt].reverse().find((r) => r.v === newVeh);
      setFormState((prev) => ({
        ...prev,
        v: newVeh,
        p: lastForVeh ? lastForVeh.c : 0,
      }));
    } else {
      setFormState((prev) => ({ ...prev, v: newVeh }));
    }
  };

  const compressImageFile = (file: File, onDone: (dataUrl: string) => void) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 640 / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let out = canvas.toDataURL('image/jpeg', 0.68);
        for (const q of [0.54, 0.42, 0.32]) {
          if (out.length <= 165000) break;
          out = canvas.toDataURL('image/jpeg', q);
        }
        onDone(out);
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string' && reader.result.length <= 190000) {
          onDone(reader.result);
        } else {
          onNotice('Selected image is too large. Please pick a smaller image.');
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
    if (!file) return;
    compressImageFile(file, (dataUrl) => {
      setFormState((prev) => ({ ...prev, ph: dataUrl }));
      inputEl.value = '';
    });
  };

  const handleQuickRowAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin) return;
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    const targetIdx = attachRowIdx;
    if (!file || targetIdx === null || !state.mt[targetIdx]) {
      inputEl.value = '';
      return;
    }
    compressImageFile(file, (dataUrl) => {
      onUpdateEntry(targetIdx, { ...state.mt[targetIdx], ph: dataUrl });
      setAttachRowIdx(null);
      inputEl.value = '';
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
    if (Number(formState.c) < Number(formState.p)) {
      onNotice('Current KM cannot be less than Past KM.');
      return;
    }
    setSavingEntry(true);
    const cleanEntry: MaintenanceEntry = {
      ...formState,
      p: Math.max(0, Number(formState.p) || 0),
      c: Math.max(0, Number(formState.c) || 0),
      l: Math.max(100, Number(formState.l) || 5000),
      k: Math.max(0, Number(formState.k) || 0),
      ph: isSafeImageDataUrl(formState.ph) ? formState.ph : '',
    };
    if (editIndex !== null) {
      onUpdateEntry(editIndex, cleanEntry);
    } else {
      onAddEntry(cleanEntry);
    }
    setFormOpen(false);
    window.setTimeout(() => setSavingEntry(false), 600);
  };

  const filteredRows = useMemo(() => {
    return state.mt
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => {
        if (vehFilter !== 'ALL' && row.v !== vehFilter) return false;
        const left = row.l - (row.c - row.p);
        if (statusFilter === 'OVERDUE' && left >= 0) return false;
        if (statusFilter === 'OK' && left < 0) return false;
        if (debouncedSearch) {
          const hay = `${row.v} ${row.d} ${row.b} ${row.g} ${row.k}`.toLowerCase();
          if (!hay.includes(debouncedSearch)) return false;
        }
        return true;
      });
  }, [state.mt, vehFilter, statusFilter, debouncedSearch]);

  const pagination = usePagination(filteredRows, {
    initialPageSize: 25,
    resetKey: `${vehFilter}|${statusFilter}|${debouncedSearch}`,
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

          <div className="flex items-center gap-1 rounded-xl border border-lime-300/20 bg-black/30 p-1 backdrop-blur-sm">
            {(
              [
                { id: 'ALL', label: 'All Status' },
                { id: 'OK', label: 'OK' },
                { id: 'OVERDUE', label: 'Overdue' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === s.id
                    ? 'bg-lime-300 text-[#0c1206] shadow-sm'
                    : 'text-lime-100/80 hover:text-white hover:bg-white/10'
                }`}
              >
                {s.label}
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
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Limit</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Left / Over</th>
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Garage</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Cost</th>
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Changed?</th>
                  <th className="py-2.5 px-3 text-center font-semibold whitespace-nowrap">Photo</th>
                  {isAdmin && (
                    <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Admin</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagination.items.map(({ row, idx }) => {
                  const driven = row.c - row.p;
                  const left = row.l - driven;
                  const overdue = left < 0;

                  return (
                    <tr
                      key={`${row.v}-${row.d}-${idx}`}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {row.v}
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
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatCurrency(row.l)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          overdue
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {formatCurrency(left)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {overdue ? (
                          <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-semibold">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            OVERDUE
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            OK
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.g || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {privacyMode ? maskCurrency(row.k) : `Rs ${formatCurrency(row.k)}`}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.y}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {isSafeImageDataUrl(row.ph) ? (
                          <button
                            type="button"
                            onClick={() => setPhotoPreview(row.ph!)}
                            className="inline-flex items-center gap-1 text-lime-700 dark:text-lime-300 hover:underline font-medium"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View</span>
                          </button>
                        ) : isAdmin ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAttachRowIdx(idx);
                              quickAttachInputRef.current?.click();
                            }}
                            className="inline-flex items-center gap-1 text-lime-700 dark:text-lime-300 hover:underline font-medium"
                          >
                            <ImagePlus className="h-3.5 w-3.5" />
                            <span>Attach</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => openEditForm(idx)}
                            className="text-lime-700 dark:text-lime-300 hover:underline font-medium"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onConfirm('Delete this maintenance entry?', () => onDeleteEntry(idx))
                            }
                            className="text-red-600 dark:text-red-400 hover:underline font-medium"
                          >
                            Delete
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
          Changes are saved directly and notify the Owner automatically.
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
                Vehicle (last 4 digits)
              </label>
              <select
                value={formState.v}
                onChange={(e) => handleVehicleChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {vehicles.map((v) => (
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
                onChange={(e) => setFormState({ ...formState, d: e.target.value })}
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
                value={formState.p || ''}
                onChange={(e) => setFormState({ ...formState, p: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Current KM
              </label>
              <input
                type="number"
                value={formState.c || ''}
                onChange={(e) => setFormState({ ...formState, c: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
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
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Next Limit (KM)
              </label>
              <input
                type="number"
                value={formState.l || ''}
                onChange={(e) => setFormState({ ...formState, l: Number(e.target.value) })}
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
                value={formState.g}
                onChange={(e) => setFormState({ ...formState, g: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Cost (Rs)
              </label>
              <input
                type="number"
                value={formState.k || ''}
                onChange={(e) => setFormState({ ...formState, k: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Oil Changed?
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

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Odometer / Document Photo
            </label>
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="sr-only"
            />
            {isSafeImageDataUrl(formState.ph) ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 space-y-2.5">
                <img
                  src={formState.ph}
                  alt="Selected odometer or document"
                  className="w-full max-h-44 object-contain rounded-md bg-slate-100 dark:bg-slate-900"
                />
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Change from Gallery</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormState((prev) => ({ ...prev, ph: '' }))}
                    className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3.5 text-sm font-medium text-lime-700 dark:text-lime-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
              >
                <ImagePlus className="h-4 w-4 shrink-0" />
                <span>Open Gallery &amp; Attach Photo</span>
              </button>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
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
        </form>
      </Modal>

      {/* Odometer Photo Lightbox */}
      <Modal
        open={Boolean(photoPreview)}
        onClose={() => setPhotoPreview(null)}
        title="Odometer Photo"
        maxWidthClass="max-w-lg"
      >
        {photoPreview && isSafeImageDataUrl(photoPreview) && (
          <img
            src={photoPreview}
            alt="Vehicle odometer"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800"
          />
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
