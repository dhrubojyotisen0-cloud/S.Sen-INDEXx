import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Loader2,
  Search,
  Sparkles,
  User,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppState,
  Vehicle,
  VehicleDayStatus,
  VehicleLogRecord,
} from '../types/fleet';
import { MONTHS, formatCurrency, getLocalYm, ikey } from '../data/seed';
import { makeVehicleLogKey } from '../services/fleetFirestore';
import { ModuleLogo } from './ModuleLogo';
import { SteeringWheelIcon } from './SteeringWheelIcon';
import { Modal } from './Modal';

interface VehicleViewProps {
  state: AppState;
  vehicleLogs: Record<string, VehicleLogRecord>;
  uid: string;
  isViewer: boolean;
  canEdit: boolean; // true for Manager, Owner, Admin
  paceMix?: number;
  onSaveVehicleLog: (
    vehicleName: string,
    patch: {
      plateNumber?: string;
      ownerName?: string;
      currentDriver?: string;
      dayOverride?: { ym: string; day: number; status: VehicleDayStatus | null };
    }
  ) => Promise<void>;
}

const DRIVER_VEH_KEY_PREFIX = 'aa_driver_vehicle_';

function normalizePlate(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function shiftYm(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return getLocalYm(d);
}

function formatYmTitle(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[(m || 1) - 1] || 'Jan'} ${y}`;
}

function deriveDayStatus(
  amount: number,
  expected: number,
  manualOverride?: VehicleDayStatus
): { status: VehicleDayStatus; isManual: boolean; extraAmount: number } {
  const base = expected > 0 ? expected : 400;
  const extraAmount = amount > base ? Math.round(amount - base) : 0;
  if (manualOverride) {
    return { status: manualOverride, isManual: true, extraAmount };
  }
  if (amount <= 0) return { status: 'leave', isManual: false, extraAmount: 0 };
  if (extraAmount > 0) return { status: 'extra', isManual: false, extraAmount };
  if (amount >= base * 0.75) return { status: 'full', isManual: false, extraAmount: 0 };
  return { status: 'half', isManual: false, extraAmount: 0 };
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const STATUS_META: Record<
  VehicleDayStatus,
  {
    label: string;
    short: string;
    tileCls: string;
    pillCls: string;
    barCls: string;
    dotCls: string;
  }
> = {
  full: {
    label: 'Full Day',
    short: 'F',
    tileCls:
      'border-emerald-500/70 bg-emerald-500/25 text-emerald-950 dark:border-emerald-400/60 dark:bg-emerald-500/30 dark:text-emerald-50',
    pillCls:
      'border-emerald-500/45 bg-emerald-500/18 text-emerald-800 dark:text-emerald-200',
    barCls: 'bg-emerald-500',
    dotCls: 'bg-emerald-500',
  },
  extra: {
    label: 'Extra',
    short: 'E',
    tileCls:
      'border-green-800 bg-green-800 text-white shadow-[0_2px_10px_rgba(22,101,52,0.45)] dark:border-green-600 dark:bg-green-900 dark:text-green-50',
    pillCls:
      'border-green-700/70 bg-green-800/20 text-green-900 dark:border-green-500/60 dark:bg-green-900/70 dark:text-green-100',
    barCls: 'bg-green-800 dark:bg-green-700',
    dotCls: 'bg-green-800 dark:bg-green-700',
  },
  half: {
    label: 'Half Day',
    short: 'H',
    tileCls:
      'border-yellow-500/80 bg-yellow-400/35 text-yellow-950 dark:border-yellow-400/70 dark:bg-yellow-400/30 dark:text-yellow-50',
    pillCls:
      'border-yellow-500/55 bg-yellow-400/22 text-yellow-900 dark:text-yellow-200',
    barCls: 'bg-yellow-400',
    dotCls: 'bg-yellow-400',
  },
  leave: {
    label: 'Leave / Off',
    short: 'L',
    tileCls:
      'border-red-500/70 bg-red-500/22 text-red-900 dark:border-red-500/60 dark:bg-red-500/30 dark:text-red-50',
    pillCls:
      'border-red-500/45 bg-red-500/18 text-red-800 dark:text-red-200',
    barCls: 'bg-red-500',
    dotCls: 'bg-red-500',
  },
};

export function VehicleView({
  state,
  vehicleLogs,
  uid,
  isViewer,
  canEdit,
  paceMix = 0,
  onSaveVehicleLog,
}: VehicleViewProps) {
  const storageKey = `${DRIVER_VEH_KEY_PREFIX}${uid || 'guest'}`;
  const availableVehicles = useMemo(
    () => state.veh.filter((v) => v.n && v.n !== 'Other'),
    [state.veh]
  );

  const [queryInput, setQueryInput] = useState<string>(() => {
    try {
      return localStorage.getItem(storageKey) || '';
    } catch {
      return '';
    }
  });
  const [selectedVehicleName, setSelectedVehicleName] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [monthYm, setMonthYm] = useState<string>(() => getLocalYm(new Date()));
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [savingDay, setSavingDay] = useState(false);

  // Edit vehicle profile modal (Manager / Owner / Admin only)
  const [editOpen, setEditOpen] = useState(false);
  const [editPlate, setEditPlate] = useState('');
  const [editDriver, setEditDriver] = useState('');
  const [savingInfo, setSavingInfo] = useState(false);

  const findMatchingVehicle = (raw: string): Vehicle | null => {
    const clean = normalizePlate(raw);
    if (!clean) return null;

    for (const v of availableVehicles) {
      const log = vehicleLogs[makeVehicleLogKey(v.n)];
      const docRec = Object.values(state.docs || {}).find(
        (d) => normalizePlate(d.vehicle) === normalizePlate(v.n)
      );
      const normKey = normalizePlate(v.n);
      const normPlate = log?.plateNumber ? normalizePlate(log.plateNumber) : '';
      const normDetected = docRec?.detectedNumber ? normalizePlate(docRec.detectedNumber) : '';

      if (normPlate && clean === normPlate) return v;
      if (normDetected && clean === normDetected) return v;
      if (clean === normKey) return v;
    }

    // Flexible suffix match: e.g. driver types full plate "WB25A8087" matching "8087"
    for (const v of availableVehicles) {
      const normKey = normalizePlate(v.n);
      if (normKey.length >= 3 && clean.endsWith(normKey)) {
        return v;
      }
    }

    return null;
  };

  // Auto-resolve remembered vehicle on load (and default to first vehicle for Admin/Manager)
  useEffect(() => {
    if (selectedVehicleName) {
      const stillExists = availableVehicles.some((v) => v.n === selectedVehicleName);
      if (stillExists) return;
    }
    if (queryInput.trim()) {
      const matched = findMatchingVehicle(queryInput);
      if (matched) {
        setSelectedVehicleName(matched.n);
        return;
      }
    }
    if (!isViewer && availableVehicles.length > 0 && !selectedVehicleName) {
      setSelectedVehicleName(availableVehicles[0].n);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableVehicles.length, isViewer]);

  const activeVehicle = useMemo(
    () => availableVehicles.find((v) => v.n === selectedVehicleName) || null,
    [availableVehicles, selectedVehicleName]
  );

  const activeLog = activeVehicle
    ? vehicleLogs[makeVehicleLogKey(activeVehicle.n)]
    : undefined;

  const activeDoc = useMemo(() => {
    if (!activeVehicle) return undefined;
    return Object.values(state.docs || {}).find(
      (d) => normalizePlate(d.vehicle) === normalizePlate(activeVehicle.n)
    );
  }, [activeVehicle, state.docs]);

  const displayPlateNumber =
    activeLog?.plateNumber?.trim() ||
    activeDoc?.detectedNumber?.trim() ||
    activeVehicle?.n ||
    '';

  const handleSearchSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = queryInput.trim();
    if (!trimmed) {
      setLookupError('Please enter your vehicle number.');
      return;
    }
    const found = findMatchingVehicle(trimmed);
    if (!found) {
      setLookupError('Vehicle number not found. Check the full number or last 4 digits.');
      return;
    }
    setLookupError(null);
    setSelectedDay(null);
    setSelectedVehicleName(found.n);
    try {
      localStorage.setItem(storageKey, trimmed);
    } catch {
      // Ignore storage write errors
    }
  };

  const handlePickVehicleForStaff = (vehName: string) => {
    setLookupError(null);
    setSelectedDay(null);
    setSelectedVehicleName(vehName);
    setQueryInput(vehName);
  };

  const handleClearDriverSearch = () => {
    setSelectedVehicleName(null);
    setSelectedDay(null);
    setLookupError(null);
    setQueryInput('');
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  };

  // Compute monthly day-by-day record (base daily/monthly amounts hidden; only Extra total amount shown!)
  const monthStats = useMemo(() => {
    const today = new Date();
    const currentYm = getLocalYm(today);
    const [y, m] = monthYm.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const isFutureMonth = monthYm > currentYm;
    const isCurrentMonth = monthYm === currentYm;
    const cutoffDay = isFutureMonth
      ? 0
      : isCurrentMonth
      ? Math.min(daysInMonth, today.getDate())
      : daysInMonth;

    const monthData = activeVehicle ? state.inc[monthYm] || {} : {};
    const monthOverrides = activeLog?.dayStatuses?.[monthYm] || {};

    let fullCount = 0;
    let extraCount = 0;
    let extraTotalAmount = 0;
    let halfCount = 0;
    let leaveCount = 0;

    const days: Array<{
      day: number;
      isFuture: boolean;
      status: VehicleDayStatus;
      isManual: boolean;
      extraAmount: number;
    }> = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const override = monthOverrides[String(day)];
      const isFuture = day > cutoffDay && !override;
      const amt = activeVehicle ? Number(monthData[ikey(day, activeVehicle.n)] || 0) : 0;
      const derived = deriveDayStatus(amt, activeVehicle?.e || 400, override);

      if (!isFuture) {
        if (derived.extraAmount > 0) {
          extraTotalAmount += derived.extraAmount;
        }
        if (derived.status === 'full') fullCount++;
        else if (derived.status === 'extra') {
          fullCount++;
          extraCount++;
        } else if (derived.status === 'half') halfCount++;
        else leaveCount++;
      }

      days.push({
        day,
        isFuture,
        status: derived.status,
        isManual: derived.isManual,
        extraAmount: isFuture ? 0 : derived.extraAmount,
      });
    }

    const totalElapsed = Math.max(0, fullCount + halfCount + leaveCount);
    const weightedPresent = fullCount + halfCount * 0.5;
    const scorePct =
      totalElapsed > 0 ? Math.round((weightedPresent / totalElapsed) * 100) : 0;

    const rating: { label: string; cls: string } =
      totalElapsed === 0
        ? {
            label: 'No Records',
            cls: 'border-slate-300 dark:border-slate-700 bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
          }
        : scorePct >= 85
        ? {
            label: 'GOOD',
            cls: 'border-emerald-500/50 bg-emerald-500/18 text-emerald-700 dark:text-emerald-200',
          }
        : scorePct >= 65
        ? {
            label: 'AVERAGE',
            cls: 'border-amber-500/50 bg-amber-500/18 text-amber-800 dark:text-amber-200',
          }
        : {
            label: 'BAD',
            cls: 'border-rose-500/50 bg-rose-500/18 text-rose-700 dark:text-rose-200',
          };

    const regularFullCount = Math.max(0, fullCount - extraCount);
    return {
      days,
      daysInMonth,
      fullCount,
      regularFullCount,
      extraCount,
      extraTotalAmount,
      halfCount,
      leaveCount,
      totalElapsed,
      scorePct,
      rating,
    };
  }, [activeVehicle, activeLog, monthYm, state.inc]);

  const selectedDayItem = selectedDay
    ? monthStats.days.find((d) => d.day === selectedDay) || null
    : null;

  const openEditInfoModal = () => {
    if (!activeVehicle) return;
    setEditPlate(activeLog?.plateNumber || activeDoc?.detectedNumber || activeVehicle.n);
    setEditDriver(activeLog?.currentDriver || '');
    setEditOpen(true);
  };

  const handleSaveInfo = async () => {
    if (!activeVehicle || savingInfo) return;
    setSavingInfo(true);
    try {
      await onSaveVehicleLog(activeVehicle.n, {
        plateNumber: editPlate.trim(),
        currentDriver: editDriver.trim(),
      });
      setEditOpen(false);
    } finally {
      setSavingInfo(false);
    }
  };

  const handleSetDayOverride = async (day: number, status: VehicleDayStatus | null) => {
    if (!activeVehicle || !canEdit || savingDay) return;
    setSavingDay(true);
    try {
      await onSaveVehicleLog(activeVehicle.n, {
        dayOverride: { ym: monthYm, day, status },
      });
      setSelectedDay(null);
    } finally {
      setSavingDay(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <ModuleLogo variant="vehicle" size="md" paceMix={paceMix} />
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
              Vehicle
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {canEdit
                ? 'Monthly attendance & vehicle record — editable by Manager and Admin'
                : 'Enter your vehicle number to check your monthly driving record'}
            </p>
          </div>
        </div>
      </div>

      {/* Staff Quick Vehicle Picker (Manager / Owner / Admin ONLY) */}
      {canEdit && availableVehicles.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {availableVehicles.map((v) => {
            const active = activeVehicle?.n === v.n;
            const log = vehicleLogs[makeVehicleLogKey(v.n)];
            return (
              <button
                key={v.n}
                type="button"
                onClick={() => handlePickVehicleForStaff(v.n)}
                className={`rounded-xl px-3.5 py-2 text-xs font-mono font-bold transition-all cursor-pointer ${
                  active
                    ? 'glass-btn-accent text-[#0c1206]'
                    : 'glass-panel text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10'
                }`}
              >
                {log?.plateNumber ? `${v.n}` : v.n}
              </button>
            );
          })}
        </div>
      )}

      {/* Vehicle Number Lookup Card (Always shown if driver hasn't selected yet, or on tap Change) */}
      {!activeVehicle && (
        <div className="glass-panel rounded-2xl p-6 sm:p-8 max-w-lg mx-auto space-y-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-lime-500/15 border border-lime-500/35 text-lime-700 dark:text-lime-300">
            <SteeringWheelIcon className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-slate-950 dark:text-white">
              Enter Vehicle Number
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Type your full vehicle number (for example <strong>WB 25 A 8087</strong>) or last 4 digits (<strong>8087</strong>) to see your own monthly record.
            </p>
          </div>

          <form onSubmit={handleSearchSubmit} className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={queryInput}
                onChange={(e) => {
                  setLookupError(null);
                  setQueryInput(e.target.value.toUpperCase());
                }}
                placeholder="e.g. WB 25 A 8087 or 8087"
                autoCapitalize="characters"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-3 text-base font-mono font-bold tracking-wider text-slate-900 dark:text-white uppercase placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-lime-500/60"
              />
            </div>

            {lookupError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {lookupError}
              </p>
            )}

            <button
              type="submit"
              className="glass-btn-accent inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-[#0c1206] cursor-pointer"
            >
              <SteeringWheelIcon className="h-4 w-4" />
              <span>Check Vehicle Record</span>
            </button>
          </form>
        </div>
      )}

      {/* Active Vehicle Individual Dashboard (ZERO Rupee Amounts!) */}
      {activeVehicle && (
        <div className="space-y-4">
          {/* Vehicle Identity + Owner + Current Driver + Performance Rating */}
          <div className="glass-hero rounded-2xl p-5 sm:p-6 text-white space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-2xl sm:text-3xl font-extrabold tracking-wide text-white break-all">
                    {displayPlateNumber}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold tracking-wider ${monthStats.rating.cls}`}
                  >
                    {monthStats.rating.label}
                  </span>
                </div>
                {monthStats.totalElapsed > 0 && (
                  <p className="text-xs text-white/75 font-medium">
                    Attendance Score: <span className="font-mono font-bold text-white">{monthStats.scorePct}%</span> ({monthStats.totalElapsed} day{monthStats.totalElapsed === 1 ? '' : 's'} tracked)
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {canEdit && (
                  <button
                    type="button"
                    onClick={openEditInfoModal}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit Info</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearDriverSearch}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 hover:bg-white/15 px-3 py-2 text-xs font-semibold text-white/90 transition-colors cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>Change</span>
                </button>
              </div>
            </div>

            {/* Current Driver Strip (editable by Manager and Admin) */}
            <div className="pt-1">
              <div className="rounded-xl bg-white/10 border border-white/12 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <User className="h-4 w-4 text-emerald-300 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-white/60">
                      Current Driver
                    </p>
                    <p className="text-sm font-bold text-white truncate">
                      {activeLog?.currentDriver?.trim() || 'Not assigned yet'}
                    </p>
                  </div>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={openEditInfoModal}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-semibold text-white shrink-0 transition-colors cursor-pointer"
                  >
                    <Edit3 className="h-3 w-3" />
                    <span>Change Driver</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Month Selector */}
          <div className="glass-panel rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedDay(null);
                setMonthYm((prev) => shiftYm(prev, -1));
              }}
              aria-label="Previous month"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              <Calendar className="h-4 w-4 text-lime-600 dark:text-lime-400" />
              <span>{formatYmTitle(monthYm)}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedDay(null);
                setMonthYm((prev) => shiftYm(prev, 1));
              }}
              aria-label="Next month"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* 4 Big Driver-Friendly Count Cards (ZERO Rupee Amounts!) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="glass-panel rounded-2xl p-4 space-y-1 border-emerald-500/25">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-300 text-xs font-semibold">
                <Check className="h-3.5 w-3.5" />
                <span>Full Days</span>
              </div>
              <div className="font-mono text-2xl font-extrabold text-slate-950 dark:text-white tabular-nums">
                {monthStats.fullCount}
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-4 space-y-1 border-yellow-500/35">
              <div className="flex items-center gap-1.5 text-yellow-700 dark:text-yellow-300 text-xs font-semibold">
                <Clock className="h-3.5 w-3.5" />
                <span>Half Days</span>
              </div>
              <div className="font-mono text-2xl font-extrabold text-slate-950 dark:text-white tabular-nums">
                {monthStats.halfCount}
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-4 space-y-1 border-red-500/30">
              <div className="flex items-center gap-1.5 text-red-600 dark:text-red-300 text-xs font-semibold">
                <XCircle className="h-3.5 w-3.5" />
                <span>Leave / Off</span>
              </div>
              <div className="font-mono text-2xl font-extrabold text-slate-950 dark:text-white tabular-nums">
                {monthStats.leaveCount}
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-4 space-y-1 border-green-800/40 dark:border-green-600/45">
              <div className="flex items-center gap-1.5 text-green-800 dark:text-green-300 text-xs font-semibold">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Extra</span>
              </div>
              <div className="font-mono text-2xl font-extrabold text-slate-950 dark:text-white tabular-nums">
                ₹{formatCurrency(monthStats.extraTotalAmount)}
              </div>
              {monthStats.extraCount > 0 && (
                <p className="text-[10px] font-semibold text-green-800/80 dark:text-green-300/80 leading-none">
                  {monthStats.extraCount} day{monthStats.extraCount === 1 ? '' : 's'}
                </p>
              )}
            </div>
          </div>

          {/* Simple Visual Monthly Bar Chart */}
          <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span>Monthly Record Chart</span>
              <span className="font-mono tabular-nums">
                {monthStats.totalElapsed} / {monthStats.daysInMonth} days
              </span>
            </div>

            <div className="h-4 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10 flex">
              {monthStats.totalElapsed > 0 ? (
                <>
                  {monthStats.extraCount > 0 && (
                    <div
                      className={`h-full transition-all duration-500 ${STATUS_META.extra.barCls}`}
                      style={{
                        width: `${(monthStats.extraCount / monthStats.totalElapsed) * 100}%`,
                      }}
                    />
                  )}
                  {monthStats.regularFullCount > 0 && (
                    <div
                      className={`h-full transition-all duration-500 ${STATUS_META.full.barCls}`}
                      style={{
                        width: `${(monthStats.regularFullCount / monthStats.totalElapsed) * 100}%`,
                      }}
                    />
                  )}
                  {monthStats.halfCount > 0 && (
                    <div
                      className={`h-full transition-all duration-500 ${STATUS_META.half.barCls}`}
                      style={{
                        width: `${(monthStats.halfCount / monthStats.totalElapsed) * 100}%`,
                      }}
                    />
                  )}
                  {monthStats.leaveCount > 0 && (
                    <div
                      className={`h-full transition-all duration-500 ${STATUS_META.leave.barCls}`}
                      style={{
                        width: `${(monthStats.leaveCount / monthStats.totalElapsed) * 100}%`,
                      }}
                    />
                  )}
                </>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${STATUS_META.full.dotCls}`} />
                Full
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${STATUS_META.extra.dotCls}`} />
                Extra
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${STATUS_META.half.dotCls}`} />
                Half
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${STATUS_META.leave.dotCls}`} />
                Leave
              </span>
            </div>
          </div>

          {/* Proper 7-Column Weekday Calendar (Color-Coded Dates Only) */}
          <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {formatYmTitle(monthYm)}
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {canEdit ? 'Tap any date to update status' : 'Tap any date to view details'}
              </span>
            </div>

            {/* Weekday Header Row */}
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
              {WEEKDAYS.map((wd, idx) => (
                <div
                  key={wd}
                  className={`py-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider ${
                    idx === 0
                      ? 'text-red-500/85 dark:text-red-400/90'
                      : idx === 6
                      ? 'text-slate-500 dark:text-slate-400'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Aligned Month Grid (Date Numbers Only, Pure Color Coding) */}
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {Array.from({
                length: (() => {
                  const [yr, mo] = monthYm.split('-').map(Number);
                  return new Date(yr, (mo || 1) - 1, 1).getDay();
                })(),
              }).map((_, padIdx) => (
                <div key={`pad-${padIdx}`} className="aspect-square" aria-hidden="true" />
              ))}

              {monthStats.days.map((item) => {
                const isSelected = selectedDay === item.day;
                const meta = STATUS_META[item.status];
                return (
                  <button
                    key={item.day}
                    type="button"
                    disabled={item.isFuture && !canEdit}
                    aria-label={`${String(item.day).padStart(2, '0')} ${formatYmTitle(monthYm)} — ${
                      item.isFuture ? 'Upcoming' : meta.label
                    }`}
                    onClick={() => setSelectedDay(item.day)}
                    className={`aspect-square flex items-center justify-center rounded-xl border text-center transition-all cursor-pointer disabled:opacity-35 disabled:cursor-default ${
                      item.isFuture
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-100/50 dark:bg-white/[0.03] text-slate-400'
                        : meta.tileCls
                    } ${isSelected ? 'ring-2 ring-white dark:ring-lime-300 scale-[1.06] z-10' : ''}`}
                  >
                    <span className="font-mono text-xs sm:text-sm font-extrabold leading-none tabular-nums">
                      {item.day}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Compact Color Legend Below Calendar */}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-2 border-t border-slate-200/70 dark:border-white/10 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-3 w-3 rounded-sm ${STATUS_META.full.dotCls}`} />
                Full
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-3 w-3 rounded-sm ${STATUS_META.extra.dotCls}`} />
                Extra
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-3 w-3 rounded-sm ${STATUS_META.half.dotCls}`} />
                Half
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-3 w-3 rounded-sm ${STATUS_META.leave.dotCls}`} />
                Leave
              </span>
            </div>

            {/* Selected Day Read-Only Status Bar or Manager/Admin Editor */}
            {selectedDayItem && (
              <div className="mt-3 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/75 dark:bg-slate-950/60 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {(() => {
                        const [yr, mo] = monthYm.split('-').map(Number);
                        const wd = WEEKDAYS[new Date(yr, (mo || 1) - 1, selectedDayItem.day).getDay()];
                        return `${wd}, ${String(selectedDayItem.day).padStart(2, '0')} ${formatYmTitle(monthYm)}`;
                      })()}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                        selectedDayItem.isFuture
                          ? 'border-slate-300 dark:border-slate-700 text-slate-500'
                          : STATUS_META[selectedDayItem.status].pillCls
                      }`}
                    >
                      {selectedDayItem.isFuture
                        ? 'Upcoming'
                        : STATUS_META[selectedDayItem.status].label}
                    </span>
                    {!selectedDayItem.isFuture && selectedDayItem.extraAmount > 0 && (
                      <span className="rounded-full border border-green-700/60 bg-green-800/15 px-2 py-0.5 text-[11px] font-mono font-bold text-green-900 dark:bg-green-900/60 dark:text-green-100">
                        +₹{formatCurrency(selectedDayItem.extraAmount)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedDay(null)}
                    aria-label="Close day detail"
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {(['full', 'extra', 'half', 'leave'] as VehicleDayStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={savingDay}
                        onClick={() => void handleSetDayOverride(selectedDayItem.day, st)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                          STATUS_META[st].pillCls
                        } ${
                          !selectedDayItem.isFuture && selectedDayItem.status === st
                            ? 'ring-2 ring-white/50'
                            : ''
                        }`}
                      >
                        {STATUS_META[st].label}
                      </button>
                    ))}
                    {selectedDayItem.isManual && (
                      <button
                        type="button"
                        disabled={savingDay}
                        onClick={() => void handleSetDayOverride(selectedDayItem.day, null)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                      >
                        Reset Auto
                      </button>
                    )}
                    {savingDay && <Loader2 className="h-4 w-4 animate-spin text-lime-500" />}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manager / Owner / Admin Edit Vehicle Info Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit Vehicle · ${activeVehicle?.n || ''}`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="veh-plate-input"
              className="text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Full Vehicle Number
            </label>
            <input
              id="veh-plate-input"
              type="text"
              value={editPlate}
              onChange={(e) => setEditPlate(e.target.value.toUpperCase())}
              placeholder="e.g. WB 25 A 8087"
              maxLength={32}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-mono font-bold uppercase text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-lime-500/50"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="veh-driver-input"
              className="text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Current Driver Name
            </label>
            <input
              id="veh-driver-input"
              type="text"
              value={editDriver}
              onChange={(e) => setEditDriver(e.target.value)}
              placeholder="Enter current driver name"
              maxLength={80}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-lime-500/50"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingInfo}
              onClick={() => void handleSaveInfo()}
              className="glass-btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-[#0c1206] cursor-pointer disabled:opacity-60"
            >
              {savingInfo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save Details</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
