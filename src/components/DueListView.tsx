import React, { useMemo, useState } from 'react';
import {
  Plus,
  CheckCircle2,
  Clock,
  Pencil,
  Trash2,
  UserPlus,
  Bell,
  Download,
  FileText,
  Search,
  X,
} from 'lucide-react';
import type { AppState, DueEntry } from '../types/fleet';
import { formatCurrency, formatDateDisplay, getLocalDateStr, maskCurrency } from '../data/seed';
import { downloadDueListPdf } from '../utils/duePdfExport';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { usePagination } from '../hooks/usePagination';
import { PaginationControls } from './PaginationControls';
import { Modal } from './Modal';

export interface DuePersonRegistrationInput {
  name: string;
  date: string;
  type: 'du' | 're';
  amount: number;
  remarks: string;
}

interface DueListViewProps {
  state: AppState;
  activeDriver: string;
  isAdmin: boolean;
  canAddEntry?: boolean;
  privacyMode?: boolean;
  onSelectDriver: (driver: string) => void;
  onAddEntry: (driver: string, entry: DueEntry) => void;
  onUpdateEntry: (id: string, driver: string, entry: DueEntry) => void;
  onApproveEntry: (driver: string, index: number) => void;
  onApproveAllForDriver: (driver: string) => void;
  onDeleteEntry: (driver: string, index: number) => void;
  onRegisterPerson: (input: DuePersonRegistrationInput) => void;
  onRenamePerson: (oldName: string, newName: string) => void;
  onDeletePerson: (name: string) => void;
  onConfirm: (msg: string, action: () => void) => void;
  onNotice: (msg: string) => void;
}

function escapeCsvText(raw: string): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatMonthLabel(ym: string): string {
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, 1);
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function DueListView({
  state,
  activeDriver,
  isAdmin,
  canAddEntry = false,
  privacyMode = false,
  onSelectDriver,
  onAddEntry,
  onUpdateEntry,
  onApproveEntry,
  onApproveAllForDriver,
  onDeleteEntry,
  onRegisterPerson,
  onRenamePerson,
  onDeletePerson,
  onConfirm,
  onNotice,
}: DueListViewProps) {
  const allowAdd = (isAdmin || canAddEntry) && !privacyMode;
  const todayStr = getLocalDateStr();
  const drivers = Object.keys(state.dr);
  const currentDriver = drivers.includes(activeDriver) ? activeDriver : drivers[0] || '';
  const entries = state.dr[currentDriver] || [];
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput.trim().toLowerCase(), 350);
  const [savingNewEntry, setSavingNewEntry] = useState(false);

  const visibleEntries = useMemo(() => {
    const base = isAdmin
      ? entries
      : entries.filter((r) => r.ok || (typeof r.id === 'string' && r.id.startsWith('off_')));
    if (!debouncedSearch) return base;
    return base.filter((r) => {
      const hay = `${r.d || ''} ${r.r || ''} ${r.du || ''} ${r.re || ''}`.toLowerCase();
      return hay.includes(debouncedSearch);
    });
  }, [entries, isAdmin, debouncedSearch]);

  const pagination = usePagination(visibleEntries, {
    initialPageSize: 30,
    resetKey: `${currentDriver}|${debouncedSearch}`,
  });

  // New Entry Modal state
  const [newOpen, setNewOpen] = useState(false);
  const [entryDriver, setEntryDriver] = useState(currentDriver);
  const [entryDate, setEntryDate] = useState(todayStr);
  const [entryType, setEntryType] = useState<'du' | 're'>('du');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryRemarks, setEntryRemarks] = useState('');

  // Edit Entry Modal state (Admin)
  const [editModal, setEditModal] = useState<{
    id: string;
    originalDriver: string;
    driver: string;
    d: string;
    type: 'du' | 're';
    amount: string;
    r: string;
    ok: boolean;
  } | null>(null);

  // Register New Person Modal state (Admin)
  const [newPersonOpen, setNewPersonOpen] = useState(false);
  const [regName, setRegName] = useState('');
  const [regDate, setRegDate] = useState(todayStr);
  const [regType, setRegType] = useState<'du' | 're'>('du');
  const [regAmount, setRegAmount] = useState('0');
  const [regRemarks, setRegRemarks] = useState('New registration');

  // Rename Person Modal state (Admin)
  const [renameModal, setRenameModal] = useState<{
    oldName: string;
    newName: string;
  } | null>(null);

  // CSV Export Modal state (Owner/Admin)
  const currentYmDefault = todayStr.slice(0, 7);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportMonth, setExportMonth] = useState<string>(currentYmDefault);
  const [exportScope, setExportScope] = useState<'current' | 'all'>('current');
  const [exportIncludePending, setExportIncludePending] = useState(true);

  // PDF Statement Modal state (All signed-in users)
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfFilterMode, setPdfFilterMode] = useState<'month' | 'range'>('range');
  const [pdfMonth, setPdfMonth] = useState<string>(currentYmDefault);
  const [pdfFromDate, setPdfFromDate] = useState<string>(`${currentYmDefault}-01`);
  const [pdfToDate, setPdfToDate] = useState<string>(todayStr);
  const [pdfScope, setPdfScope] = useState<'current' | 'all'>('current');
  const [pdfIncludePending, setPdfIncludePending] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  const getFullDateSpanForScope = (scope: 'current' | 'all', includePend: boolean) => {
    const scopeDrivers =
      scope === 'all' ? drivers : currentDriver ? [currentDriver] : [];
    let minD = '';
    let maxD = '';
    scopeDrivers.forEach((d) => {
      (state.dr[d] || []).forEach((r) => {
        if (!includePend && !r.ok) return;
        const dt = r.d || '';
        if (!dt) return;
        if (!minD || dt < minD) minD = dt;
        if (!maxD || dt > maxD) maxD = dt;
      });
    });
    return {
      from: minD || `${currentYmDefault}-01`,
      to: maxD && maxD > todayStr ? maxD : todayStr,
    };
  };

  const availableMonths = useMemo(() => {
    const monthSet = new Set<string>([currentYmDefault]);
    drivers.forEach((d) => {
      (state.dr[d] || []).forEach((entry) => {
        if (!isAdmin && !entry.ok) return;
        if (entry.d && /^\d{4}-\d{2}/.test(entry.d)) {
          monthSet.add(entry.d.slice(0, 7));
        }
      });
    });
    return Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  }, [drivers, state.dr, currentYmDefault, isAdmin]);

  const effectivePdfIncludePending = isAdmin ? pdfIncludePending : false;

  const pdfStats = useMemo(() => {
    const targetDrivers =
      pdfScope === 'all' ? drivers : currentDriver ? [currentDriver] : [];
    const counts: Record<string, number> = {};
    let allCount = 0;
    let rangeCount = 0;

    targetDrivers.forEach((d) => {
      (state.dr[d] || []).forEach((row) => {
        if (!effectivePdfIncludePending && !row.ok) return;
        allCount++;
        const entryDate = row.d || '';
        const entryYm = entryDate.slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(entryYm)) {
          counts[entryYm] = (counts[entryYm] || 0) + 1;
        }
        const afterFrom = !pdfFromDate || (entryDate && entryDate >= pdfFromDate);
        const beforeTo = !pdfToDate || (entryDate && entryDate <= pdfToDate);
        if (afterFrom && beforeTo) {
          rangeCount++;
        }
      });
    });

    return { counts, allCount, rangeCount };
  }, [
    drivers,
    state.dr,
    currentDriver,
    pdfScope,
    effectivePdfIncludePending,
    pdfFromDate,
    pdfToDate,
  ]);

  const pendingByDriver = useMemo(() => {
    const map: Record<string, number> = {};
    drivers.forEach((d) => {
      const count = (state.dr[d] || []).filter((e) => !e.ok).length;
      if (count > 0) map[d] = count;
    });
    return map;
  }, [drivers, state.dr]);

  const totalPendingAll = useMemo(
    () => Object.values(pendingByDriver).reduce((sum, n) => sum + n, 0),
    [pendingByDriver]
  );

  const currentPendingCount = pendingByDriver[currentDriver] || 0;

  let totalDue = 0;
  let totalRecovery = 0;
  entries.forEach((r) => {
    if (r.ok) {
      totalDue += r.du;
      totalRecovery += r.re;
    }
  });

  const openNewEntryModal = () => {
    if (!allowAdd) return;
    setEntryDriver(currentDriver);
    setEntryDate(todayStr);
    setEntryType('du');
    setEntryAmount('');
    setEntryRemarks('');
    setNewOpen(true);
  };

  const openEditRowModal = (row: DueEntry) => {
    if (!isAdmin || !row.id) return;
    const isRecovery = row.re > 0 && row.du === 0;
    setEditModal({
      id: row.id,
      originalDriver: currentDriver,
      driver: currentDriver,
      d: row.d || todayStr,
      type: isRecovery ? 're' : 'du',
      amount: String(isRecovery ? row.re : row.du),
      r: row.r || '',
      ok: Boolean(row.ok),
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!allowAdd || savingNewEntry) return;
    const targetDriver = entryDriver || currentDriver;
    if (!targetDriver) {
      onNotice('Register or select a person first.');
      return;
    }
    if (!entryDate) {
      onNotice('Select a date.');
      return;
    }
    const amount = Number(entryAmount);
    if (!amount || amount <= 0) {
      onNotice('Enter a valid amount.');
      return;
    }
    setSavingNewEntry(true);
    onAddEntry(targetDriver, {
      d: entryDate,
      du: entryType === 'du' ? amount : 0,
      re: entryType === 're' ? amount : 0,
      r: entryRemarks.trim(),
      ok: isAdmin,
    });
    window.setTimeout(() => setSavingNewEntry(false), 600);
    onSelectDriver(targetDriver);
    setEntryAmount('');
    setEntryRemarks('');
    setNewOpen(false);
    const entryMsgAmt = privacyMode ? maskCurrency(amount) : `Rs ${formatCurrency(amount)}`;
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
    onNotice(
      isOfflineNow
        ? `Entry OK: ${entryType === 'du' ? 'Due' : 'Recovery'} of ${entryMsgAmt} for ${targetDriver} saved on phone & will sync when online.`
        : isAdmin
        ? `Saved ${entryType === 'du' ? 'Due' : 'Recovery'} of ${entryMsgAmt} for ${targetDriver}.`
        : `Entry OK: Submitted ${entryType === 'du' ? 'Due' : 'Recovery'} of ${entryMsgAmt} for ${targetDriver} (Pending Admin approval).`
    );
  };

  const handleSaveEditEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editModal) return;
    if (!editModal.d) {
      onNotice('Select a valid date.');
      return;
    }
    const amt = Number(editModal.amount);
    if (Number.isNaN(amt) || amt < 0) {
      onNotice('Enter a valid price / amount.');
      return;
    }
    const snapshot = { ...editModal, amt };
    const typeLabel = snapshot.type === 'du' ? 'Due' : 'Recovery';
    onConfirm(
      `Save changes to this ${typeLabel} entry for ${snapshot.driver} (Rs ${formatCurrency(snapshot.amt)})?`,
      () => {
        onUpdateEntry(snapshot.id, snapshot.driver, {
          d: snapshot.d,
          du: snapshot.type === 'du' ? snapshot.amt : 0,
          re: snapshot.type === 're' ? snapshot.amt : 0,
          r: snapshot.r.trim(),
          ok: snapshot.ok,
        });
        onSelectDriver(snapshot.driver);
        setEditModal(null);
        onNotice(
          `Updated ${typeLabel} for ${snapshot.driver} to Rs ${formatCurrency(snapshot.amt)}.`
        );
      }
    );
  };

  const handleRegisterPersonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const clean = regName.trim().toUpperCase();
    if (!clean) {
      onNotice('Enter a valid person / driver name.');
      return;
    }
    if (drivers.includes(clean)) {
      onNotice(`${clean} is already registered in Due List.`);
      return;
    }
    const amt = Number(regAmount) || 0;
    if (amt < 0) {
      onNotice('Enter a valid opening amount (0 or more).');
      return;
    }
    onRegisterPerson({
      name: clean,
      date: regDate || todayStr,
      type: regType,
      amount: amt,
      remarks: regRemarks.trim() || 'New registration',
    });
    onSelectDriver(clean);
    setRegName('');
    setRegAmount('0');
    setRegRemarks('New registration');
    setNewPersonOpen(false);
    onNotice(
      amt > 0
        ? `Registered ${clean} in Due List with opening ${regType === 'du' ? 'Due' : 'Recovery'} of Rs ${formatCurrency(amt)}.`
        : `Registered ${clean} in Due List.`
    );
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !renameModal) return;
    const clean = renameModal.newName.trim().toUpperCase();
    if (!clean) {
      onNotice('Enter a valid name.');
      return;
    }
    if (clean !== renameModal.oldName && drivers.includes(clean)) {
      onNotice(`${clean} already exists in Due List.`);
      return;
    }
    onRenamePerson(renameModal.oldName, clean);
    onSelectDriver(clean);
    setRenameModal(null);
    onNotice(`Renamed "${renameModal.oldName}" to "${clean}" across all due & recovery records.`);
  };

  const handleDownloadCsv = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    const targetDrivers =
      exportScope === 'all' ? drivers : currentDriver ? [currentDriver] : [];
    if (targetDrivers.length === 0) {
      onNotice('No driver ledger available to export.');
      return;
    }

    const csvRows: string[][] = [
      [
        'Driver',
        'Date',
        'Due (Rs)',
        'Recovery (Rs)',
        'Remarks',
        'Status',
        'Running Approved Balance (Rs)',
      ],
    ];

    let exportedCount = 0;
    let grandApprovedDue = 0;
    let grandApprovedRecovery = 0;
    let grandPendingDue = 0;
    let grandPendingRecovery = 0;

    targetDrivers.forEach((driverName) => {
      const driverEntries = [...(state.dr[driverName] || [])].sort((a, b) =>
        (a.d || '').localeCompare(b.d || '')
      );

      let runningApprovedBalance = 0;
      driverEntries.forEach((row) => {
        const entryYm = (row.d || '').slice(0, 7);
        const matchesMonth = exportMonth === 'ALL' || entryYm === exportMonth;
        if (!matchesMonth) return;
        if (!exportIncludePending && !row.ok) return;

        const dueAmt = Number(row.du) || 0;
        const recAmt = Number(row.re) || 0;

        if (row.ok) {
          runningApprovedBalance += dueAmt - recAmt;
          grandApprovedDue += dueAmt;
          grandApprovedRecovery += recAmt;
        } else {
          grandPendingDue += dueAmt;
          grandPendingRecovery += recAmt;
        }

        csvRows.push([
          escapeCsvText(driverName),
          escapeCsvText(row.d || ''),
          String(dueAmt),
          String(recAmt),
          escapeCsvText(row.r || ''),
          escapeCsvText(row.ok ? 'Approved' : 'Pending'),
          String(runningApprovedBalance),
        ]);
        exportedCount++;
      });
    });

    if (exportedCount === 0) {
      onNotice(
        exportMonth === 'ALL'
          ? 'No matching due or recovery entries found to export.'
          : `No entries found for ${formatMonthLabel(exportMonth)}.`
      );
      return;
    }

    csvRows.push([]);
    csvRows.push([
      escapeCsvText('TOTAL (APPROVED)'),
      '',
      String(grandApprovedDue),
      String(grandApprovedRecovery),
      escapeCsvText('Net Balance (Due - Recovery)'),
      escapeCsvText('Approved'),
      String(grandApprovedDue - grandApprovedRecovery),
    ]);

    if (exportIncludePending && (grandPendingDue > 0 || grandPendingRecovery > 0)) {
      csvRows.push([
        escapeCsvText('TOTAL (PENDING)'),
        '',
        String(grandPendingDue),
        String(grandPendingRecovery),
        escapeCsvText('Awaiting Admin Approval'),
        escapeCsvText('Pending'),
        String(grandPendingDue - grandPendingRecovery),
      ]);
    }

    const csvContent = '\uFEFF' + csvRows.map((cols) => cols.join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const safeDriverSlug =
      exportScope === 'all'
        ? 'all-drivers'
        : (currentDriver || 'driver').replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
    const periodSlug = exportMonth === 'ALL' ? 'all-months' : exportMonth;
    const filename = `apna360-due-ledger-${safeDriverSlug}-${periodSlug}.csv`;

    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setExportOpen(false);
    onNotice(
      `Downloaded ${exportedCount} ledger ${exportedCount === 1 ? 'entry' : 'entries'} (${periodSlug}).`
    );
  };

  const handleDownloadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pdfBusy) return;
    if (privacyMode) {
      onNotice('Turn off Privacy Mode to download an unmasked Due List PDF.');
      return;
    }

    const targetDrivers =
      pdfScope === 'all' ? drivers : currentDriver ? [currentDriver] : [];
    if (targetDrivers.length === 0) {
      onNotice('No person ledger available to export.');
      return;
    }

    if (pdfFilterMode === 'range' && pdfFromDate && pdfToDate && pdfFromDate > pdfToDate) {
      onNotice('"From Date" cannot be later than "To Date".');
      return;
    }

    setPdfBusy(true);
    try {
      const result = await downloadDueListPdf({
        drivers,
        dueMap: state.dr,
        selectedDriver: currentDriver,
        scope: pdfScope,
        filterMode: pdfFilterMode,
        month: pdfMonth,
        fromDate: pdfFromDate,
        toDate: pdfToDate,
        includePending: effectivePdfIncludePending,
      });

      if (result.exportedCount === 0) {
        onNotice(
          pdfFilterMode === 'range'
            ? 'No approved due or recovery entries found in the selected date range.'
            : pdfMonth === 'ALL'
            ? 'No matching due or recovery entries found for PDF.'
            : `No entries found for ${formatMonthLabel(pdfMonth)}.`
        );
        return;
      }

      setPdfOpen(false);
      onNotice(
        `Downloaded PDF (${result.exportedCount} ${
          result.exportedCount === 1 ? 'entry' : 'entries'
        }).`
      );
    } catch {
      onNotice('Failed to generate PDF statement. Please try again.');
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Pending Approval Notification Banner (Admin only) */}
      {isAdmin && totalPendingAll > 0 && (
        <div className="glass-panel rounded-2xl border-amber-500/35 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300">
              <Bell className="h-4 w-4" />
            </div>
            <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-100">
              <span className="font-semibold">
                {totalPendingAll} pending due / recovery {totalPendingAll === 1 ? 'entry' : 'entries'}
              </span>{' '}
              <span className="text-slate-600 dark:text-slate-300">
                awaiting admin approval (
                {Object.entries(pendingByDriver)
                  .map(([name, cnt]) => `${name}: ${cnt}`)
                  .join(', ')}
                ).
              </span>
            </div>
          </div>
          {isAdmin && currentPendingCount > 0 && (
            <button
              type="button"
              onClick={() => {
                onApproveAllForDriver(currentDriver);
                onNotice(`Approved all ${currentPendingCount} pending entries for ${currentDriver}.`);
              }}
              className="rounded-lg glass-btn-accent px-3 py-1.5 text-xs font-semibold text-[#0c1206] whitespace-nowrap shrink-0"
            >
              Approve All ({currentDriver})
            </button>
          )}
        </div>
      )}

      {/* Deep Green Glass Hero Driver Tabs + Statement & Entry Controls */}
      <div className="glass-hero card-stagger-in rounded-2xl p-5 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-lime-300/20 bg-black/30 p-1 backdrop-blur-sm">
          {drivers.map((d) => {
            const pCount = pendingByDriver[d] || 0;
            const isActive = d === currentDriver;
            return (
              <button
                key={d}
                type="button"
                onClick={() => onSelectDriver(d)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-lime-300 text-[#0c1206] shadow-sm'
                    : 'text-lime-100/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <span>{d}</span>
                {isAdmin && pCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-mono leading-none ${
                      isActive
                        ? 'bg-[#0c1206]/15 text-[#0c1206]'
                        : 'bg-amber-400/25 text-amber-200'
                    }`}
                  >
                    {pCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  setRegDate(todayStr);
                  setRegName('');
                  setRegType('du');
                  setRegAmount('0');
                  setRegRemarks('New registration');
                  setNewPersonOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-lime-300/35 bg-lime-400/15 px-3 py-2 text-xs font-semibold text-lime-200 hover:bg-lime-400/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>New Person</span>
              </button>
              {currentDriver && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setRenameModal({
                        oldName: currentDriver,
                        newName: currentDriver,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/18 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit Name</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onConfirm(
                        `Delete "${currentDriver}" and all their due & recovery entries?`,
                        () => {
                          onDeletePerson(currentDriver);
                          onNotice(`Removed "${currentDriver}" from Due List.`);
                        }
                      )
                    }
                    aria-label={`Delete ${currentDriver}`}
                    className="inline-flex items-center justify-center rounded-xl border border-rose-400/35 bg-rose-500/15 px-2.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25 transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => {
              if (privacyMode) {
                onNotice('Turn off Privacy Mode to download an unmasked Due List PDF.');
                return;
              }
              const initialScope: 'current' | 'all' = currentDriver ? 'current' : 'all';
              const initialIncludePending = false;
              const nonEmptyMonth = availableMonths.find((m) =>
                (currentDriver ? state.dr[currentDriver] || [] : []).some(
                  (r) => (isAdmin || r.ok) && (r.d || '').slice(0, 7) === m
                )
              );
              const initialYm = nonEmptyMonth || availableMonths[0] || currentYmDefault;
              const span = getFullDateSpanForScope(initialScope, initialIncludePending);
              setPdfFilterMode('range');
              setPdfMonth(initialYm);
              setPdfScope(initialScope);
              setPdfIncludePending(initialIncludePending);
              setPdfFromDate(span.from);
              setPdfToDate(span.to);
              setPdfOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-lime-300/35 bg-lime-400/15 px-3 py-2 text-xs font-semibold text-lime-200 hover:bg-lime-400/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Download PDF</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setExportMonth(availableMonths[0] || currentYmDefault);
                setExportScope(currentDriver ? 'current' : 'all');
                setExportIncludePending(true);
                setExportOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/18 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          )}
          {allowAdd && (
            <button
              type="button"
              onClick={openNewEntryModal}
              className="inline-flex items-center gap-1.5 rounded-xl glass-btn-accent px-4 py-2 text-sm font-semibold text-[#0c1206] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>New Entry</span>
            </button>
          )}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        {entries.length > 0 && (
          <div className="px-4 py-2.5 border-b border-slate-100 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search date, remarks, amount…"
                aria-label="Search due ledger entries"
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-black/30 pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-lime-400/40"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Clear ledger search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {visibleEntries.length} matching
            </span>
          </div>
        )}
        {visibleEntries.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No approved due or recovery entries for {currentDriver || 'this person'} yet.
            </p>
            {allowAdd && (
              <button
                type="button"
                onClick={openNewEntryModal}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-4 py-2 text-sm font-semibold text-[#0c1206]"
              >
                <Plus className="h-4 w-4" />
                <span>Add First Entry</span>
              </button>
            )}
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
                  <th className="py-2.5 px-4 text-center font-semibold whitespace-nowrap">Status</th>
                  {isAdmin && (
                    <th className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">Admin</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagination.items.map((row) => {
                  const sourceIdx = entries.indexOf(row);
                  return (
                  <tr
                    key={row.id || `${row.d}-${sourceIdx}`}
                    className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      row.ok ? '' : 'opacity-70'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatDateDisplay(row.d)}
                    </td>
                    <td
                      onClick={() => openEditRowModal(row)}
                      className={`py-2.5 px-4 text-right font-mono tabular-nums text-red-600 dark:text-red-400 whitespace-nowrap ${
                        isAdmin && row.id && !privacyMode ? 'cursor-pointer hover:underline' : ''
                      }`}
                    >
                      {row.du > 0 ? (privacyMode ? maskCurrency(row.du) : `Rs ${formatCurrency(row.du)}`) : ''}
                    </td>
                    <td
                      onClick={() => openEditRowModal(row)}
                      className={`py-2.5 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap ${
                        isAdmin && row.id && !privacyMode ? 'cursor-pointer hover:underline' : ''
                      }`}
                    >
                      {row.re > 0 ? (privacyMode ? maskCurrency(row.re) : `Rs ${formatCurrency(row.re)}`) : ''}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                      {row.r || '—'}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap text-center">
                      {row.ok ? (
                        <span
                          title="Approved"
                          aria-label="Approved"
                          className="inline-flex items-center justify-center text-emerald-600 dark:text-emerald-400"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </span>
                      ) : typeof row.id === 'string' && row.id.startsWith('off_') ? (
                        <span
                          title="Held Offline — Syncs automatically when online"
                          aria-label="Held Offline"
                          className="inline-flex items-center justify-center gap-1 text-teal-600 dark:text-teal-400 font-medium"
                        >
                          <Clock className="h-3.5 w-3.5" />
                          <span>Held</span>
                        </span>
                      ) : (
                        <span
                          title="Pending Admin Approval"
                          aria-label="Pending Admin Approval"
                          className="inline-flex items-center justify-center gap-1 text-amber-600 dark:text-amber-400 font-medium"
                        >
                          <Clock className="h-3.5 w-3.5" />
                          <span>Pending</span>
                        </span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2.5">
                        {!row.ok && (
                          <button
                            type="button"
                            onClick={() => {
                              onApproveEntry(currentDriver, sourceIdx);
                              onNotice(`Approved entry for ${currentDriver}.`);
                            }}
                            className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {row.id && (
                          <button
                            type="button"
                            onClick={() => openEditRowModal(row)}
                            className="inline-flex items-center gap-1 text-lime-700 dark:text-lime-300 hover:underline font-medium cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        )}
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
          label="ledger entries"
        />
      </div>

      {/* Fixed / Sticky Bottom TOTAL Bar (remains pinned while scrolling up/down) */}
      {visibleEntries.length > 0 && (
        <div className="sticky bottom-2 sm:bottom-3 z-20 rounded-2xl border-2 border-lime-500/35 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-3 shadow-[0_-6px_22px_rgba(0,0,0,0.14)]">
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs sm:text-sm font-semibold">
            <span className="text-slate-900 dark:text-slate-100 uppercase tracking-wide">
              TOTAL{currentDriver ? ` · ${currentDriver}` : ''}
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
              <span className="text-red-600 dark:text-red-400">
                {privacyMode ? `Due: ${maskCurrency(totalDue)}` : `Due: Rs ${formatCurrency(totalDue)}`}
              </span>
              <span className="text-emerald-600 dark:text-emerald-400">
                {privacyMode ? `Rec: ${maskCurrency(totalRecovery)}` : `Rec: Rs ${formatCurrency(totalRecovery)}`}
              </span>
              <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-900 dark:text-white">
                Balance:{' '}
                {privacyMode
                  ? maskCurrency(totalDue - totalRecovery)
                  : totalDue - totalRecovery < 0
                  ? `-Rs ${formatCurrency(Math.abs(totalDue - totalRecovery))}`
                  : `Rs ${formatCurrency(totalDue - totalRecovery)}`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Add Due / Recovery Modal */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New Due / Recovery Entry"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Person / Name
              </label>
              <select
                value={entryDriver || currentDriver}
                onChange={(e) => setEntryDriver(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              >
                {drivers.map((d) => (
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
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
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
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as 'du' | 're')}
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
                min="1"
                value={entryAmount}
                onChange={(e) => setEntryAmount(e.target.value)}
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
              value={entryRemarks}
              onChange={(e) => setEntryRemarks(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {!isAdmin && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              Note: Submitted entries stay hidden until reviewed and approved by Admin.
            </div>
          )}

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
              disabled={savingNewEntry}
              className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206] disabled:opacity-60 cursor-pointer"
            >
              {savingNewEntry ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Admin: Edit Price / Entry Modal */}
      <Modal
        open={Boolean(editModal)}
        onClose={() => setEditModal(null)}
        title="Edit Due / Recovery Entry"
        maxWidthClass="max-w-sm"
      >
        {editModal && (
          <form onSubmit={handleSaveEditEntry} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Person / Name
                </label>
                <select
                  value={editModal.driver}
                  onChange={(e) => setEditModal({ ...editModal, driver: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                >
                  {drivers.map((d) => (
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
                  value={editModal.d}
                  onChange={(e) => setEditModal({ ...editModal, d: e.target.value })}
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
                  value={editModal.type}
                  onChange={(e) =>
                    setEditModal({ ...editModal, type: e.target.value as 'du' | 're' })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="du">Due</option>
                  <option value="re">Recovery</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Price / Amount (Rs)
                </label>
                <input
                  type="number"
                  min="0"
                  autoFocus
                  value={editModal.amount}
                  onChange={(e) => setEditModal({ ...editModal, amount: e.target.value })}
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
                value={editModal.r}
                onChange={(e) => setEditModal({ ...editModal, r: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={editModal.ok}
                onChange={(e) => setEditModal({ ...editModal, ok: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 accent-lime-500 text-lime-600"
              />
              <span>Approved (included in total balance)</span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const list = state.dr[editModal.originalDriver] || [];
                  const resolvedIdx = list.findIndex((r) => r.id === editModal.id);
                  if (resolvedIdx < 0) {
                    onNotice('This entry was already removed.');
                    setEditModal(null);
                    return;
                  }
                  const targetDriver = editModal.originalDriver;
                  onConfirm('Delete this due / recovery entry?', () => {
                    onDeleteEntry(targetDriver, resolvedIdx);
                    setEditModal(null);
                    onNotice(`Deleted entry from ${targetDriver}.`);
                  });
                }}
                className="px-3.5 py-2 text-sm font-semibold rounded-lg border border-red-500/45 bg-red-500/12 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer"
              >
                Delete
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206] cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Admin: Register New Person in Due List */}
      <Modal
        open={newPersonOpen}
        onClose={() => setNewPersonOpen(false)}
        title="New Registration — Due List"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleRegisterPersonSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Person / Driver Name
              </label>
              <input
                type="text"
                autoFocus
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Registration Date
              </label>
              <input
                type="date"
                value={regDate}
                onChange={(e) => setRegDate(e.target.value)}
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
                value={regType}
                onChange={(e) => setRegType(e.target.value as 'du' | 're')}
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
                value={regAmount}
                onChange={(e) => setRegAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[0, 200, 500, 1000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setRegAmount(String(preset))}
                className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Rs {preset}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Remarks
            </label>
            <input
              type="text"
              value={regRemarks}
              onChange={(e) => setRegRemarks(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewPersonOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
            >
              Register Person
            </button>
          </div>
        </form>
      </Modal>

      {/* Admin: Edit / Rename Person Modal */}
      <Modal
        open={Boolean(renameModal)}
        onClose={() => setRenameModal(null)}
        title={renameModal ? `Edit Name — ${renameModal.oldName}` : ''}
        maxWidthClass="max-w-sm"
      >
        {renameModal && (
          <form onSubmit={handleRenameSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Updated Name (syncs across all Due &amp; Recovery records)
              </label>
              <input
                type="text"
                autoFocus
                value={renameModal.newName}
                onChange={(e) =>
                  setRenameModal({ ...renameModal, newName: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRenameModal(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
              >
                Save Name
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Owner: Export Monthly Due & Recovery Statement (CSV) */}
      <Modal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export Due Ledger (CSV)"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleDownloadCsv} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Statement Month
            </label>
            <select
              value={exportMonth}
              onChange={(e) => setExportMonth(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {formatMonthLabel(ym)} ({ym})
                </option>
              ))}
              <option value="ALL">All Months (Full Ledger)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Driver Scope
            </label>
            <select
              value={exportScope}
              onChange={(e) => setExportScope(e.target.value as 'current' | 'all')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {currentDriver && (
                <option value="current">Selected Driver ({currentDriver})</option>
              )}
              <option value="all">All Drivers ({drivers.length})</option>
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={exportIncludePending}
              onChange={(e) => setExportIncludePending(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-lime-500 text-lime-600"
            />
            <span>Include pending entries awaiting approval</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setExportOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
            >
              <Download className="h-4 w-4" />
              <span>Download CSV</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Due List PDF Statement Modal (Available to all signed-in users) */}
      <Modal
        open={pdfOpen}
        onClose={() => setPdfOpen(false)}
        title="Download Due List (PDF)"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleDownloadPdf} className="space-y-4">
          <div>
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Period Selection
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setPdfFilterMode('range')}
                className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  pdfFilterMode === 'range'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                From – To Date
              </button>
              <button
                type="button"
                onClick={() => setPdfFilterMode('month')}
                className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  pdfFilterMode === 'month'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Single Month
              </button>
            </div>
          </div>

          {pdfFilterMode === 'range' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Select start &amp; end dates
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const span = getFullDateSpanForScope(pdfScope, effectivePdfIncludePending);
                    setPdfFromDate(span.from);
                    setPdfToDate(span.to);
                  }}
                  className="text-[11px] font-semibold text-lime-700 dark:text-lime-300 hover:underline cursor-pointer"
                >
                  Full History
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={pdfFromDate}
                    onChange={(e) => setPdfFromDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={pdfToDate}
                    onChange={(e) => setPdfToDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Select Month
              </label>
              <select
                value={pdfMonth}
                onChange={(e) => setPdfMonth(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {availableMonths.map((ym) => {
                  const count = pdfStats.counts[ym] || 0;
                  return (
                    <option key={ym} value={ym}>
                      {formatMonthLabel(ym)} ({count} {count === 1 ? 'entry' : 'entries'})
                    </option>
                  );
                })}
                <option value="ALL">
                  All Months ({pdfStats.allCount}{' '}
                  {pdfStats.allCount === 1 ? 'entry' : 'entries'})
                </option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Person / Name
            </label>
            <select
              value={pdfScope}
              onChange={(e) => {
                const nextScope = e.target.value as 'current' | 'all';
                setPdfScope(nextScope);
                const span = getFullDateSpanForScope(nextScope, effectivePdfIncludePending);
                setPdfFromDate(span.from);
                setPdfToDate(span.to);
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {currentDriver && (
                <option value="current">Selected Person ({currentDriver})</option>
              )}
              <option value="all">All Persons ({drivers.length})</option>
            </select>
          </div>

          {isAdmin && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pdfIncludePending}
                onChange={(e) => setPdfIncludePending(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-lime-500 text-lime-600"
              />
              <span>Include pending entries awaiting approval</span>
            </label>
          )}

          {pdfFilterMode === 'range' &&
          pdfFromDate &&
          pdfToDate &&
          pdfFromDate > pdfToDate ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
              &ldquo;From Date&rdquo; cannot be later than &ldquo;To Date&rdquo;.
            </div>
          ) : (
            <div className="rounded-lg bg-slate-100/80 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 font-mono">
              {pdfFilterMode === 'range'
                ? `${pdfStats.rangeCount} ${pdfStats.rangeCount === 1 ? 'entry' : 'entries'} in selected date range`
                : pdfMonth === 'ALL'
                ? `${pdfStats.allCount} ${pdfStats.allCount === 1 ? 'entry' : 'entries'} across all months`
                : `${pdfStats.counts[pdfMonth] || 0} ${
                    (pdfStats.counts[pdfMonth] || 0) === 1 ? 'entry' : 'entries'
                  } in ${formatMonthLabel(pdfMonth)}`}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPdfOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                pdfBusy ||
                (pdfFilterMode === 'range' &&
                  Boolean(pdfFromDate && pdfToDate && pdfFromDate > pdfToDate))
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206] disabled:opacity-60 cursor-pointer"
            >
              <FileText className="h-4 w-4" />
              <span>{pdfBusy ? 'Creating PDF…' : 'Download PDF'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
