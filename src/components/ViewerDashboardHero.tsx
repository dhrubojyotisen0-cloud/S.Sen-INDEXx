import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  Megaphone,
  Search,
  User,
  Wallet,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type {
  AppState,
  FleetNotificationRecord,
  PageView,
  Vehicle,
  VehicleDayStatus,
  VehicleLogRecord,
  ViewerBannerConfig,
} from '../types/fleet';
import { MONTHS, formatCurrency, getLocalYm, ikey } from '../data/seed';
import { makeVehicleLogKey } from '../services/fleetFirestore';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { ApnaAutoWordmark } from './ApnaAutoBrand';

interface ViewerDashboardHeroProps {
  state: AppState;
  vehicleLogs: Record<string, VehicleLogRecord>;
  notifications: FleetNotificationRecord[];
  viewerName: string;
  viewerEmail?: string;
  uid: string;
  assignedVehicle?: string;
  bannerConfig?: ViewerBannerConfig;
  onRegisterVehicleOnce?: (vehicleKey: string) => Promise<void> | void;
  offlinePendingCount?: number;
  syncingOutbox?: boolean;
  onNavigate: (page: PageView) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function normalizePlate(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function deriveDayStatus(
  amount: number,
  expected: number,
  manualOverride?: VehicleDayStatus
): VehicleDayStatus {
  if (manualOverride) return manualOverride;
  const base = expected > 0 ? expected : 400;
  if (amount <= 0) return 'leave';
  if (amount > base) return 'extra';
  if (amount >= base * 0.75) return 'full';
  return 'half';
}

interface BannerSlide {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  tone: 'green' | 'red' | 'amber' | 'neutral';
  icon: 'bell' | 'driven' | 'leave' | 'date' | 'due' | 'notice';
  onClickPage?: PageView;
}

const TONE_CLS: Record<BannerSlide['tone'], string> = {
  green: 'border-emerald-400/35 bg-gradient-to-br from-emerald-500/22 via-[#0f1a10]/90 to-[#0b0e08]/95',
  red: 'border-rose-400/35 bg-gradient-to-br from-rose-500/22 via-[#1a0f0f]/90 to-[#0b0e08]/95',
  amber: 'border-amber-400/35 bg-gradient-to-br from-amber-500/20 via-[#1a150b]/90 to-[#0b0e08]/95',
  neutral: 'border-lime-400/25 bg-gradient-to-br from-lime-500/15 via-[#11160d]/90 to-[#0b0e08]/95',
};

const BADGE_CLS: Record<BannerSlide['tone'], string> = {
  green: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  red: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
  amber: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  neutral: 'bg-lime-500/18 text-lime-200 border-lime-400/35',
};

export function ViewerDashboardHero({
  state,
  vehicleLogs,
  notifications,
  viewerName,
  viewerEmail = '',
  assignedVehicle,
  bannerConfig,
  onRegisterVehicleOnce,
  offlinePendingCount = 0,
  syncingOutbox = false,
  onNavigate,
}: ViewerDashboardHeroProps) {
  const isOnline = useOnlineStatus();
  const now = new Date();
  const activeYm = getLocalYm(now);
  const [yr, mo] = activeYm.split('-').map(Number);
  const monthLabel = `${MONTHS[(mo || 1) - 1] || ''} ${yr}`;
  const monthShort = (MONTHS[(mo || 1) - 1] || '').slice(0, 3);

  const showNotifications = bannerConfig?.showNotifications !== false;
  const showDaysDriven = bannerConfig?.showDaysDriven !== false;
  const showLeaveCount = bannerConfig?.showLeaveCount !== false;
  const showLeaveDates = bannerConfig?.showLeaveDates !== false;
  const showDueAmount = bannerConfig?.showDueAmount === true;
  const customMessage = (bannerConfig?.customMessage || '').trim();

  const availableVehicles = useMemo(
    () => state.veh.filter((v) => v.n && v.n !== 'Other'),
    [state.veh]
  );

  const [pickerInput, setPickerInput] = useState('');
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [localRegisteredKey, setLocalRegisteredKey] = useState<string>('');
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const findMatchingVehicle = (raw: string): Vehicle | null => {
    const clean = normalizePlate(raw);
    if (!clean) return null;
    for (const v of availableVehicles) {
      const log = vehicleLogs[makeVehicleLogKey(v.n)];
      const docRec = Object.values(state.docs || {}).find(
        (d) => normalizePlate(d.vehicle) === normalizePlate(v.n)
      );
      if (log?.plateNumber && clean === normalizePlate(log.plateNumber)) return v;
      if (docRec?.detectedNumber && clean === normalizePlate(docRec.detectedNumber)) return v;
      if (clean === normalizePlate(v.n)) return v;
    }
    for (const v of availableVehicles) {
      const normKey = normalizePlate(v.n);
      if (normKey.length >= 3 && clean.endsWith(normKey)) return v;
    }
    return null;
  };

  // Locked vehicle source: strictly Admin-assigned / one-time registered value in Firestore.
  const effectiveAssignedKey = (assignedVehicle || localRegisteredKey || '').trim();
  const isVehicleLocked = Boolean(effectiveAssignedKey);

  const activeVehicle = useMemo<Vehicle | null>(() => {
    if (!effectiveAssignedKey) return null;
    return findMatchingVehicle(effectiveAssignedKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveAssignedKey, availableVehicles, vehicleLogs, state.docs]);

  const activeLog = activeVehicle
    ? vehicleLogs[makeVehicleLogKey(activeVehicle.n)]
    : undefined;

  const displayPlate =
    activeLog?.plateNumber?.trim() || activeVehicle?.n || effectiveAssignedKey;

  // Compute current month driving days & exact chronological leave dates (ZERO rupee amounts!)
  const attendance = useMemo(() => {
    if (!activeVehicle) {
      return {
        daysDriven: 0,
        fullDays: 0,
        halfDays: 0,
        extraDays: 0,
        leaveDays: 0,
        leaveDates: [] as Array<{ day: number; label: string; fullLabel: string }>,
      };
    }

    const daysInMonth = new Date(yr, mo, 0).getDate();
    const cutoffDay = Math.min(daysInMonth, now.getDate());
    const monthData = state.inc[activeYm] || {};
    const monthOverrides = activeLog?.dayStatuses?.[activeYm] || {};

    let fullDays = 0;
    let halfDays = 0;
    let extraDays = 0;
    const leaveDates: Array<{ day: number; label: string; fullLabel: string }> = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const override = monthOverrides[String(day)];
      const isFuture = day > cutoffDay && !override;
      if (isFuture) continue;

      const amt = Number(monthData[ikey(day, activeVehicle.n)] || 0);
      const status = deriveDayStatus(amt, activeVehicle.e || 400, override);

      if (status === 'full') {
        fullDays += 1;
      } else if (status === 'extra') {
        fullDays += 1;
        extraDays += 1;
      } else if (status === 'half') {
        halfDays += 1;
      } else {
        const dt = new Date(yr, (mo || 1) - 1, day);
        const wd = WEEKDAYS[dt.getDay()] || '';
        const dd = String(day).padStart(2, '0');
        leaveDates.push({
          day,
          label: `${dd} ${monthShort}`,
          fullLabel: `${wd}, ${dd} ${monthShort} ${yr}`,
        });
      }
    }

    return {
      daysDriven: fullDays + halfDays,
      fullDays,
      halfDays,
      extraDays,
      leaveDays: leaveDates.length,
      leaveDates,
    };
  }, [activeVehicle, activeLog, state.inc, activeYm, yr, mo, monthShort, now]);

  // Compute pending due amount strictly when Admin enables showDueAmount for this viewer
  const dueSummary = useMemo(() => {
    if (!showDueAmount) return null;
    const candidateNames = [
      activeLog?.currentDriver?.trim().toLowerCase(),
      viewerName.trim().toLowerCase(),
    ].filter((x): x is string => Boolean(x && x !== 'user'));
    if (candidateNames.length === 0) return { driverName: '', balance: 0, matched: false };

    const drEntries = Object.entries(state.dr || {});
    const found = drEntries.find(([name]) => {
      const clean = name.trim().toLowerCase();
      return candidateNames.some((c) => clean === c || clean.includes(c) || c.includes(clean));
    });
    if (!found) return { driverName: '', balance: 0, matched: false };

    const [driverName, rows] = found;
    const balance = rows.reduce(
      (sum, row) => sum + (Number(row.du) || 0) - (Number(row.re) || 0),
      0
    );
    return { driverName, balance: Math.max(0, Math.round(balance)), matched: true };
  }, [showDueAmount, activeLog?.currentDriver, viewerName, state.dr]);

  // Filter strictly non-income and non-admin notifications for viewers
  const viewerNotifications = useMemo(
    () =>
      showNotifications
        ? notifications.filter((n) => n.kind !== 'income' && n.kind !== 'admin').slice(0, 5)
        : [],
    [showNotifications, notifications]
  );

  // Build ordered advertisement-banner slides controlled solely by Admin's bannerConfig
  const slides = useMemo<BannerSlide[]>(() => {
    const list: BannerSlide[] = [];

    if (customMessage) {
      list.push({
        id: 'admin_custom_msg',
        badge: 'Notice',
        title: customMessage,
        subtitle: displayPlate ? `For ${displayPlate}` : 'From Admin',
        tone: 'green',
        icon: 'notice',
      });
    }

    viewerNotifications.forEach((n) => {
      list.push({
        id: `notif_${n.id}`,
        badge:
          n.kind === 'docs'
            ? 'Document Alert'
            : n.kind === 'maintenance'
            ? 'Maintenance Alert'
            : n.kind === 'due'
            ? 'Due Update'
            : n.kind === 'vehicle'
            ? 'Vehicle Update'
            : 'Notification',
        title: n.title,
        subtitle: n.body || 'Tap to view latest details',
        tone:
          n.kind === 'docs'
            ? 'amber'
            : n.kind === 'maintenance'
            ? 'amber'
            : n.kind === 'vehicle'
            ? 'green'
            : 'neutral',
        icon: 'bell',
        onClickPage:
          n.kind === 'docs'
            ? 'docs'
            : n.kind === 'maintenance'
            ? 'mt'
            : n.kind === 'due'
            ? 'due'
            : 'vehicle',
      });
    });

    if (activeVehicle) {
      if (showDueAmount && dueSummary?.matched) {
        list.push({
          id: 'stat_due',
          badge: 'Pending Due',
          title:
            dueSummary.balance > 0
              ? `Rs ${formatCurrency(dueSummary.balance)} Due`
              : 'No Pending Due',
          subtitle: dueSummary.driverName
            ? `Ledger: ${dueSummary.driverName}`
            : displayPlate,
          tone: dueSummary.balance > 0 ? 'amber' : 'green',
          icon: 'due',
          onClickPage: 'due',
        });
      }

      if (showDaysDriven) {
        list.push({
          id: 'stat_driven',
          badge: `${monthShort} · Driven`,
          title: `${attendance.daysDriven} ${attendance.daysDriven === 1 ? 'Day' : 'Days'} Driven`,
          subtitle: `${displayPlate} · ${attendance.fullDays} Full${attendance.extraDays > 0 ? ` (${attendance.extraDays} Extra)` : ''}${attendance.halfDays > 0 ? ` · ${attendance.halfDays} Half` : ''}`,
          tone: 'green',
          icon: 'driven',
          onClickPage: 'vehicle',
        });
      }

      if (showLeaveCount) {
        list.push({
          id: 'stat_leave',
          badge: `${monthShort} · Leave`,
          title:
            attendance.leaveDays === 0
              ? '0 Leave Days'
              : `${attendance.leaveDays} ${attendance.leaveDays === 1 ? 'Day' : 'Days'} Leave`,
          subtitle:
            attendance.leaveDays === 0
              ? `Great record for ${displayPlate} in ${monthLabel}`
              : `Tap to open full ${monthLabel} attendance calendar`,
          tone: attendance.leaveDays === 0 ? 'green' : 'red',
          icon: 'leave',
          onClickPage: 'vehicle',
        });
      }

      if (showLeaveDates) {
        attendance.leaveDates.forEach((ld, idx) => {
          list.push({
            id: `leave_date_${ld.day}`,
            badge: `Leave ${idx + 1} of ${attendance.leaveDates.length}`,
            title: ld.fullLabel,
            subtitle: `${displayPlate} was on Leave / Off on this date`,
            tone: 'red',
            icon: 'date',
            onClickPage: 'vehicle',
          });
        });
      }
    }

    if (list.length === 0) {
      list.push({
        id: 'welcome_viewer',
        badge: 'Apna360',
        title: `Welcome, ${
          viewerName && viewerName !== 'User'
            ? viewerName
            : viewerEmail?.split('@')[0] || 'Member'
        }`,
        subtitle: isVehicleLocked
          ? `Registered vehicle: ${displayPlate}`
          : 'Search your vehicle number below once to register it with your account.',
        tone: 'neutral',
        icon: 'bell',
        onClickPage: 'vehicle',
      });
    }

    return list;
  }, [
    customMessage,
    viewerNotifications,
    activeVehicle,
    showDueAmount,
    dueSummary,
    showDaysDriven,
    showLeaveCount,
    showLeaveDates,
    attendance,
    displayPlate,
    monthShort,
    monthLabel,
    viewerName,
    viewerEmail,
    isVehicleLocked,
  ]);

  const safeIdx = slideIdx % Math.max(1, slides.length);
  const currentSlide = slides[safeIdx] || slides[0];

  // Auto-slide every 3.6 seconds (respects hover/touch pause and prefers-reduced-motion)
  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [slides.length, paused]);

  const handleRegisterOnce = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVehicleLocked || registering) return;
    const trimmed = pickerInput.trim();
    if (!trimmed) {
      setPickerError('Please enter your vehicle number.');
      return;
    }
    const matched = findMatchingVehicle(trimmed);
    if (!matched) {
      setPickerError('Vehicle not found. Check the number and try again.');
      return;
    }
    setPickerError(null);
    setRegistering(true);
    try {
      if (onRegisterVehicleOnce) {
        await onRegisterVehicleOnce(matched.n);
      }
      setLocalRegisteredKey(matched.n);
      setPickerInput('');
      setSlideIdx(0);
    } catch {
      setPickerError('Could not register vehicle right now. Please try again.');
    } finally {
      setRegistering(false);
    }
  };

  const renderSlideIcon = (icon: BannerSlide['icon'], tone: BannerSlide['tone']) => {
    const colorCls =
      tone === 'green'
        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
        : tone === 'red'
        ? 'bg-rose-500/20 text-rose-300 border-rose-400/35'
        : tone === 'amber'
        ? 'bg-amber-500/20 text-amber-300 border-amber-400/35'
        : 'bg-lime-500/20 text-lime-300 border-lime-400/35';

    return (
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${colorCls}`}>
        {icon === 'driven' ? (
          <CheckCircle2 className="h-5 w-5" />
        ) : icon === 'leave' ? (
          <XCircle className="h-5 w-5" />
        ) : icon === 'date' ? (
          <Calendar className="h-5 w-5" />
        ) : icon === 'due' ? (
          <Wallet className="h-5 w-5" />
        ) : icon === 'notice' ? (
          <Megaphone className="h-5 w-5" />
        ) : (
          <Bell className="h-5 w-5" />
        )}
      </div>
    );
  };

  const resolvedViewerName =
    viewerName && viewerName !== 'User'
      ? viewerName
      : viewerEmail?.split('@')[0] || viewerName || 'Member';

  return (
    <div className="glass-hero card-stagger-in rounded-2xl p-5 sm:p-6 text-white space-y-4">
      {/* Clean Green Header: [A] PNA360 + Logged-in Gmail Account Name directly underneath */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h2 className="leading-none shrink-0 flex items-center py-0.5">
            <span className="sr-only">Apna360</span>
            <ApnaAutoWordmark onDark className="h-[22px] sm:h-[25px] w-auto" />
          </h2>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {!isOnline ? (
              <div
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/45 bg-amber-500/25 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100"
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-amber-300 live-dot-blink shrink-0"
                />
                <span className="tabular-nums">
                  {offlinePendingCount > 0
                    ? `Offline Mode · ${offlinePendingCount} ${offlinePendingCount === 1 ? 'entry' : 'entries'} held`
                    : 'Offline Mode · All data cached & ready'}
                </span>
              </div>
            ) : syncingOutbox && offlinePendingCount > 0 ? (
              <div
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/45 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-100"
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-emerald-300 live-dot-blink shrink-0"
                />
                <span className="tabular-nums">
                  Syncing {offlinePendingCount} offline {offlinePendingCount === 1 ? 'entry' : 'entries'}…
                </span>
              </div>
            ) : (
              <>
                <div className="inline-flex items-center gap-1.5 text-sm sm:text-base font-semibold text-white/95 truncate max-w-[260px] sm:max-w-md">
                  <User className="h-4 w-4 text-lime-300 shrink-0" />
                  <span className="truncate">{resolvedViewerName}</span>
                </div>
                {offlinePendingCount > 0 && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                    <WifiOff className="h-3 w-3 shrink-0" />
                    <span className="tabular-nums">{offlinePendingCount} Held</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Locked Registered Vehicle Badge (NO change button — Admin-controlled only) */}
        {isVehicleLocked && displayPlate && (
          <button
            type="button"
            onClick={() => onNavigate('vehicle')}
            title="Registered vehicle (managed by Admin)"
            className="inline-flex items-center gap-1.5 rounded-xl border border-lime-300/35 bg-lime-400/15 hover:bg-lime-400/25 px-3 py-1.5 text-xs font-mono font-bold text-lime-200 transition-colors cursor-pointer shrink-0"
          >
            <Car className="h-3.5 w-3.5" />
            <span>{displayPlate}</span>
            <Lock className="h-3 w-3 text-lime-300/80" />
          </button>
        )}
      </div>

      {/* Advertisement-Banner Style Auto-Sliding Notification & Leave Sequence Carousel */}
      <div
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
        className={`relative rounded-2xl border p-4 sm:p-5 transition-colors duration-300 overflow-hidden ${TONE_CLS[currentSlide.tone]}`}
      >
        <div
          key={currentSlide.id}
          onClick={() => currentSlide.onClickPage && onNavigate(currentSlide.onClickPage)}
          role={currentSlide.onClickPage ? 'button' : undefined}
          tabIndex={currentSlide.onClickPage ? 0 : undefined}
          onKeyDown={(e) => {
            if (currentSlide.onClickPage && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onNavigate(currentSlide.onClickPage);
            }
          }}
          className={`flex items-start gap-3.5 min-h-[76px] ${
            currentSlide.onClickPage ? 'cursor-pointer' : ''
          }`}
        >
          {renderSlideIcon(currentSlide.icon, currentSlide.tone)}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${BADGE_CLS[currentSlide.tone]}`}
              >
                {currentSlide.badge}
              </span>
              {slides.length > 1 && (
                <span className="text-[10px] font-mono text-white/50 tabular-nums">
                  {safeIdx + 1}/{slides.length}
                </span>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-white leading-snug">
              {currentSlide.title}
            </h3>
            <p className="text-xs sm:text-sm text-white/75 leading-relaxed line-clamp-2">
              {currentSlide.subtitle}
            </p>
          </div>
        </div>

        {/* Slide Controls & Step Progress Dots */}
        {slides.length > 1 && (
          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {slides.slice(0, 12).map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Show slide ${idx + 1}`}
                  onClick={() => setSlideIdx(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === safeIdx
                      ? 'w-5 bg-lime-300'
                      : 'w-1.5 bg-white/25 hover:bg-white/45'
                  }`}
                />
              ))}
              {slides.length > 12 && (
                <span className="text-[10px] font-mono text-white/45">+{slides.length - 12}</span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label="Previous banner"
                onClick={() =>
                  setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)
                }
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white/80 hover:bg-white/15 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Next banner"
                onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white/80 hover:bg-white/15 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Once registered & locked: show ONLY Admin-enabled stats (no search box ever again!) */}
      {isVehicleLocked && activeVehicle ? (
        <div className="space-y-3">
          {(showDaysDriven || showLeaveCount || (showDueAmount && dueSummary?.matched)) && (
            <div
              className={`grid gap-3 ${
                [showDaysDriven, showLeaveCount, Boolean(showDueAmount && dueSummary?.matched)].filter(
                  Boolean
                ).length === 1
                  ? 'grid-cols-1'
                  : 'grid-cols-2'
              }`}
            >
              {showDaysDriven && (
                <button
                  type="button"
                  onClick={() => onNavigate('vehicle')}
                  className="text-left rounded-xl border border-emerald-400/30 bg-emerald-500/12 hover:bg-emerald-500/18 p-3.5 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Days Driven</span>
                  </div>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-white tabular-nums leading-none">
                    {attendance.daysDriven}
                  </p>
                  <p className="mt-1 text-[11px] text-white/65">
                    {attendance.fullDays} Full
                    {attendance.halfDays > 0 ? ` · ${attendance.halfDays} Half` : ''}
                  </p>
                </button>
              )}

              {showLeaveCount && (
                <button
                  type="button"
                  onClick={() => onNavigate('vehicle')}
                  className="text-left rounded-xl border border-rose-400/30 bg-rose-500/12 hover:bg-rose-500/18 p-3.5 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-300">
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>Leave Taken</span>
                  </div>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-white tabular-nums leading-none">
                    {attendance.leaveDays}
                  </p>
                  <p className="mt-1 text-[11px] text-white/65">
                    {monthLabel}
                  </p>
                </button>
              )}

              {showDueAmount && dueSummary?.matched && (
                <button
                  type="button"
                  onClick={() => onNavigate('due')}
                  className={`text-left rounded-xl border border-amber-400/35 bg-amber-500/12 hover:bg-amber-500/18 p-3.5 transition-colors cursor-pointer ${
                    showDaysDriven && showLeaveCount ? 'col-span-2' : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                    <Wallet className="h-3.5 w-3.5 shrink-0" />
                    <span>Pending Due</span>
                  </div>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-white tabular-nums leading-none">
                    Rs {formatCurrency(dueSummary.balance)}
                  </p>
                  <p className="mt-1 text-[11px] text-white/65">
                    {dueSummary.driverName}
                  </p>
                </button>
              )}
            </div>
          )}

          {showLeaveDates && attendance.leaveDates.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-rose-200">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-rose-300" />
                  <span>Leave Dates ({attendance.leaveDates.length})</span>
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('vehicle')}
                  className="text-lime-300 hover:underline cursor-pointer"
                >
                  Open Calendar
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {attendance.leaveDates.map((ld, idx) => (
                  <button
                    key={ld.day}
                    type="button"
                    onClick={() => {
                      const targetSlide = slides.findIndex((s) => s.id === `leave_date_${ld.day}`);
                      if (targetSlide >= 0) setSlideIdx(targetSlide);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-400/35 bg-rose-500/15 hover:bg-rose-500/25 px-2.5 py-1 text-[11px] font-mono font-semibold text-rose-100 transition-colors cursor-pointer"
                  >
                    <span className="text-rose-300/80">{idx + 1}.</span>
                    <span>{ld.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : !isVehicleLocked ? (
        /* One-time vehicle registration search box (disappears forever once registered until Admin unlocks) */
        <form onSubmit={(e) => void handleRegisterOnce(e)} className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/45" />
              <input
                type="text"
                value={pickerInput}
                disabled={registering}
                onChange={(e) => {
                  setPickerError(null);
                  setPickerInput(e.target.value.toUpperCase());
                }}
                placeholder="Search your vehicle number"
                autoCapitalize="characters"
                className="w-full rounded-xl border border-white/15 bg-black/40 pl-9 pr-3 py-2.5 text-xs font-mono uppercase text-white placeholder:font-sans placeholder:normal-case placeholder:text-gray-400/80 placeholder:tracking-wide focus:outline-none focus:ring-2 focus:ring-lime-400/40 disabled:opacity-60"
              />
            </div>
            <button
              type="submit"
              disabled={registering}
              className="glass-btn-accent rounded-xl px-3.5 py-2.5 text-xs font-bold text-[#0c1206] shrink-0 cursor-pointer disabled:opacity-60"
            >
              {registering ? 'Saving…' : 'Register'}
            </button>
          </div>
          {pickerError && (
            <p className="text-[11px] font-medium text-rose-300">{pickerError}</p>
          )}
        </form>
      ) : null}
    </div>
  );
}
