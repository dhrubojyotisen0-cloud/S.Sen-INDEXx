import { useEffect, useLayoutEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  LayoutDashboard,
  Zap,
  Menu,
  X,
  SlidersHorizontal,
  UserCheck,
  User,
  Users,
  ShieldCheck,
  Bell,
  MapPin,
} from 'lucide-react';
import type {
  ActivityCategory,
  AppSettings,
  AppState,
  DueEntry,
  FleetMemberRecord,
  FleetNotificationRecord,
  MaintenanceEntry,
  PageView,
  QuickEntryConfig,
  UserRole,
  Vehicle,
  VehicleDocRecord,
} from './types/fleet';
import {
  createSeedState,
  formatCurrency,
  getLocalYm,
  getTargetForMonth,
  ikey,
  loadInitialState,
} from './data/seed';
import {
  auth,
  googleProvider,
  isVerifiedAdminUser,
} from './firebase';
import {
  addDueEntryCloud,
  addMaintenanceCloud,
  approveAllDueForDriverCloud,
  approveDueEntryCloud,
  clearIncomeMonthCloud,
  deleteDriverCloud,
  deleteDueEntryCloud,
  deleteMaintenanceCloud,
  deleteVehicleCloud,
  deleteVehicleDocCloud,
  ensureWorkspaceAndJoin,
  exchangeVehicleCloud,
  importBackupToCloud,
  onboardVehicleCloud,
  publishFleetNotificationCloud,
  recordMemberActivityCloud,
  registerDuePersonCloud,
  renameDriverCloud,
  saveDayIncomeEntriesCloud,
  saveIncomeCellCloud,
  saveVehicleDocCloud,
  saveVehicleTrackingCloud,
  subscribeCurrentMemberRole,
  subscribeFleetMembersCloud,
  subscribeFleetNotificationsCloud,
  subscribeFleetWorkspace,
  updateDueEntryCloud,
  updateFleetConfigCloud,
  updateFleetMemberRoleCloud,
  updateMaintenanceCloud,
} from './services/fleetFirestore';
import { DashboardView } from './components/DashboardView';
import { QuickEntryView } from './components/QuickEntryView';
import { IncomeView } from './components/IncomeView';
import { RevenueView } from './components/RevenueView';
import { MaintenanceView } from './components/MaintenanceView';
import { DueListView, type DuePersonRegistrationInput } from './components/DueListView';
import { VehicleDocumentsPanel } from './components/VehicleDocumentsPanel';
import { LiveTrackingView } from './components/LiveTrackingView';
import { UsersView } from './components/UsersView';
import { AdminView } from './components/AdminView';
import { LoginModal } from './components/LoginModal';
import { SettingsModal } from './components/SettingsModal';
import { ConfirmDialog, NoticeDialog } from './components/Modal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ModuleLogo, type ModuleLogoVariant } from './components/ModuleLogo';
import { ApnaAutoLogo, ApnaAutoWordmark } from './components/ApnaAutoBrand';
import { AppBootLoader } from './components/AppBootLoader';
import {
  computeMparivahanAlerts,
  computeRevenuePaceAlert,
  computeTodayIncomeStatus,
  formatEntryDateShort,
  summarizeVehicleAmounts,
} from './utils/fleetAlerts';
import {
  initAppHistory,
  isValidPage,
  pushBackOverlay,
  pushPageHistory,
  replacePageHistory,
  setTrackedCurrentPage,
} from './utils/appHistory';
import { applyThemeToDom, runThemeWipeTransition } from './utils/themeTransition';
import {
  applyPaceThemeVarsToDom,
  computeTargetPaceMetrics,
} from './utils/targetPaceColor';
import { runPageNavigationTransition } from './utils/pageTransition';
import { useRubberBandScroll } from './utils/useRubberBandScroll';
import {
  loadUiTapSoundEnabled,
  playUiTapSound,
  saveUiTapSoundEnabled,
} from './utils/uiSound';
import {
  getNotificationPermission,
  hasDispatchedNotifId,
  isIOSDevice,
  isStandalonePWA,
  loadDeviceNotificationPrefs,
  markDailyReminderSent,
  markDispatchedNotifId,
  playNotificationChime,
  requestPhoneNotificationPermission,
  saveDeviceNotificationPrefs,
  shouldSendDailyReminder,
  showDeviceNotification,
  type DeviceNotificationPrefs,
} from './services/deviceNotifications';

const SETTINGS_STORAGE_KEY = 'va_ui_settings';
const WS_CACHE_PREFIX = 'va_ws_cache_v1_';
const LEGACY_ACTIVE_PAGE_KEY = 'va_active_page_v1';
const ACTIVE_SESSION_PAGE_KEY = 'va_session_page_v1';
const ACTIVE_YM_KEY = 'va_active_ym_v1';
const ACTIVE_YEAR_KEY = 'va_active_year_v1';
const ACTIVE_DRIVER_KEY = 'va_active_driver_v1';
const LAST_USER_NAME_KEY = 'va_last_user_name_v1';

function loadLastUserName(): string {
  try {
    const saved = localStorage.getItem(LAST_USER_NAME_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // Ignore storage read errors
  }
  return 'APNA AUTO';
}

function loadInitialPage(): PageView {
  try {
    // Clear legacy persistent page key so every fresh app launch starts on Dashboard
    localStorage.removeItem(LEGACY_ACTIVE_PAGE_KEY);
    const cleanPath = window.location.pathname.replace(/\/+$/, '');
    if (cleanPath === '/tracking') return 'tracking';
    const fromHash = window.location.hash.replace(/^#\/?/, '').trim();
    if (isValidPage(fromHash)) return fromHash;
    // Preserve current screen across refreshes within an already-open tab/session
    const fromSession = sessionStorage.getItem(ACTIVE_SESSION_PAGE_KEY);
    if (isValidPage(fromSession)) return fromSession;
  } catch {
    // Ignore storage or location read errors
  }
  return 'home';
}

function loadInitialYm(): string {
  const now = new Date();
  const fallback = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  try {
    const saved = localStorage.getItem(ACTIVE_YM_KEY);
    if (saved && /^\d{4}-\d{2}$/.test(saved)) return saved;
  } catch {
    // Ignore storage read errors
  }
  return fallback;
}

function loadInitialFiscalYear(): number {
  try {
    const saved = Number(localStorage.getItem(ACTIVE_YEAR_KEY));
    if (Number.isInteger(saved) && saved >= 2000 && saved <= 2100) return saved;
  } catch {
    // Ignore storage read errors
  }
  return new Date().getFullYear();
}

function loadInitialDriver(): string {
  try {
    const saved = localStorage.getItem(ACTIVE_DRIVER_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // Ignore storage read errors
  }
  return 'SONJOY';
}

interface CachedWorkspaceConfig {
  target: number;
  targetHistory?: Record<string, number>;
  veh: Vehicle[];
  drList: string[];
  qf: QuickEntryConfig;
}

function loadWorkspaceCache(uid: string): CachedWorkspaceConfig | null {
  try {
    const raw = localStorage.getItem(`${WS_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedWorkspaceConfig>;
    if (
      typeof parsed.target === 'number' &&
      Array.isArray(parsed.veh) &&
      Array.isArray(parsed.drList) &&
      parsed.qf
    ) {
      return parsed as CachedWorkspaceConfig;
    }
  } catch {
    // Ignore cache read errors
  }
  return null;
}

function saveWorkspaceCache(uid: string, cfg: CachedWorkspaceConfig): void {
  try {
    localStorage.setItem(`${WS_CACHE_PREFIX}${uid}`, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

const PAGE_TITLES: Record<PageView, string> = {
  home: 'Dashboard',
  quick: 'Quick Entry',
  inc: 'Income',
  rev: 'Revenue',
  mt: 'Maintenance',
  due: 'Due List',
  docs: 'mParivahan',
  tracking: 'Live Tracking',
  users: 'Users',
  admin: 'Admin Panel',
};

function loadLocalSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      const rawFs = Number(parsed.fs);
      const fs =
        Number.isFinite(rawFs) && rawFs >= 12 && rawFs <= 20
          ? Math.round(rawFs * 2) / 2
          : 15;
      return {
        theme: parsed.theme === 'light' ? 'light' : 'dark',
        fs,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return { theme: 'dark', fs: 15 };
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [syncError, setSyncError] = useState<Error | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);

  const [uiSettings, setUiSettings] = useState<AppSettings>(() => loadLocalSettings());

  const seedDefaults = useMemo(() => createSeedState(), []);
  const [target, setTarget] = useState<number>(seedDefaults.target);
  const [targetHistory, setTargetHistory] = useState<Record<string, number>>({});
  const [veh, setVeh] = useState<Vehicle[]>(seedDefaults.veh);
  const [qf, setQf] = useState<QuickEntryConfig>(
    seedDefaults.qf || { v: ['4532', '8087', '9996', 'Rohit'], a: [200, 380, 400, 450] }
  );
  const [drList, setDrList] = useState<string[]>(['SONJOY', 'ARUN']);
  const [inc, setInc] = useState<Record<string, Record<string, number>>>({});
  const [mt, setMt] = useState<MaintenanceEntry[]>([]);
  const [dueMap, setDueMap] = useState<Record<string, DueEntry[]>>({});
  const [docs, setDocs] = useState<Record<string, VehicleDocRecord>>({});
  const [memberRole, setMemberRole] = useState<UserRole>('viewer');
  const [members, setMembers] = useState<FleetMemberRecord[]>([]);

  const [page, setPage] = useState<PageView>(() => loadInitialPage());
  const [ym, setYm] = useState<string>(() => loadInitialYm());
  const [fiscalYear, setFiscalYear] = useState<number>(() => loadInitialFiscalYear());
  const [activeDriver, setActiveDriver] = useState<string>(() => loadInitialDriver());

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bootDone, setBootDone] = useState(false);
  const [cachedDisplayName, setCachedDisplayName] = useState<string>(() => loadLastUserName());
  const [tapSoundEnabled, setTapSoundEnabled] = useState<boolean>(() => loadUiTapSoundEnabled());
  const [notifications, setNotifications] = useState<FleetNotificationRecord[]>([]);
  const [notifPrefs, setNotifPrefs] = useState<DeviceNotificationPrefs>(() =>
    loadDeviceNotificationPrefs()
  );
  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getNotificationPermission());
  const [liveToast, setLiveToast] = useState<{
    id: string;
    title: string;
    body: string;
    page: PageView;
    ym?: string;
  } | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    action: () => void;
  } | null>(null);

  const joinedUidRef = useRef<string | null>(null);
  const userRef = useRef<FirebaseUser | null>(user);
  userRef.current = user;
  const pageRef = useRef<PageView>(page);
  pageRef.current = page;
  const lastActivityLogRef = useRef<{ action: string; at: number }>({ action: '', at: 0 });
  const selfNotifRef = useRef<Map<string, number>>(new Map());
  const notifHydratedRef = useRef(false);
  const seenStreamIdsRef = useRef<Set<string>>(new Set());
  const autoPromptAttemptedRef = useRef(false);
  const mainRubberRef = useRef<HTMLElement | null>(null);
  useRubberBandScroll(mainRubberRef);
  const sessionStartRef = useRef<number>(Date.now());

  if (syncError) {
    throw syncError;
  }

  const userRole: UserRole = isVerifiedAdminUser(user) ? 'owner' : memberRole;
  const isAdmin = userRole === 'owner';
  const canQuickEntry = userRole === 'manager' || isAdmin;
  const canEditDocs = userRole === 'manager' || isAdmin;

  const [paceDayKey, setPaceDayKey] = useState<string>(() => getLocalYm() + '-' + new Date().getDate());

  useEffect(() => {
    const syncDayKey = () => {
      const nextKey = getLocalYm() + '-' + new Date().getDate();
      setPaceDayKey((prev) => (prev === nextKey ? prev : nextKey));
    };
    const timer = window.setInterval(syncDayKey, 60_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') syncDayKey();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Persist local per-device display settings & apply theme/font-size
  useLayoutEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(uiSettings));
    } catch {
      // Ignore storage errors
    }
    const root = document.documentElement;
    applyThemeToDom(uiSettings.theme);
    root.style.fontSize = `${uiSettings.fs}px`;
  }, [uiSettings]);

  // Global subtle "pik" micro-interaction sound on icon, card, tab, and button clicks
  useEffect(() => {
    if (!tapSoundEnabled) return;
    const handleInteractiveClick = (evt: MouseEvent) => {
      if (!(evt.target instanceof Element)) return;
      const trigger = evt.target.closest(
        'button:not(:disabled), [role="button"]:not([aria-disabled="true"]), a[href], summary, input[type="checkbox"], input[type="radio"]'
      );
      if (!trigger) return;
      const isAccent = trigger.classList.contains('glass-btn-accent');
      playUiTapSound(isAccent ? 'accent' : 'tap');
    };
    document.addEventListener('click', handleInteractiveClick, { capture: true, passive: true });
    return () => document.removeEventListener('click', handleInteractiveClick, { capture: true });
  }, [tapSoundEnabled]);

  // Firebase Auth listener (mount once — never tear down on navigation)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        const name =
          nextUser.displayName?.trim() ||
          (nextUser.email ? nextUser.email.split('@')[0] : 'APNA AUTO');
        setCachedDisplayName(name);
        try {
          localStorage.setItem(LAST_USER_NAME_KEY, name);
        } catch {
          // Ignore storage write errors
        }
      } else {
        joinedUidRef.current = null;
        setMemberRole('viewer');
        setMembers([]);
        setNotifications([]);
        notifHydratedRef.current = false;
        seenStreamIdsRef.current.clear();
        autoPromptAttemptedRef.current = false;
        setCloudReady(false);
        setBootDone(false);
      }
    });
    return unsub;
  }, []);

  // Initialize browser/Android hardware back-button history stack
  useEffect(() => {
    return initAppHistory(pageRef.current, (nextPage) => {
      runPageNavigationTransition({
        commitState: () => {
          setMobileNavOpen(false);
          setPage(nextPage);
        },
      });
    });
  }, []);

  // Keep active tab session page & tracked history state synced with current view
  useEffect(() => {
    setTrackedCurrentPage(page);
    try {
      sessionStorage.setItem(ACTIVE_SESSION_PAGE_KEY, page);
    } catch {
      // Ignore storage errors
    }
  }, [page]);

  // Close mobile navigation drawer cleanly on Android hardware Back press
  useEffect(() => {
    if (!mobileNavOpen) return;
    return pushBackOverlay(() => setMobileNavOpen(false));
  }, [mobileNavOpen]);

  // Persist active month, fiscal year, and driver selection across refreshes
  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_YM_KEY, ym);
    } catch {
      // Ignore storage errors
    }
  }, [ym]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_YEAR_KEY, String(fiscalYear));
    } catch {
      // Ignore storage errors
    }
  }, [fiscalYear]);

  useEffect(() => {
    try {
      if (activeDriver) localStorage.setItem(ACTIVE_DRIVER_KEY, activeDriver);
    } catch {
      // Ignore storage errors
    }
  }, [activeDriver]);

  // Redirect away from admin-only views only after Firebase Auth resolves
  useEffect(() => {
    if (!authReady) return;
    if ((!user || (cloudReady && !isAdmin)) && (page === 'admin' || page === 'users')) {
      replacePageHistory('home');
      setPage('home');
    }
  }, [authReady, user, cloudReady, isAdmin, page]);

  // Bootstrap membership and attach live Firestore listeners once signed in
  const uid = user?.uid || null;
  const emailVerified = Boolean(user?.emailVerified);

  useEffect(() => {
    const activeUser = userRef.current;
    if (!authReady || !uid || !activeUser) return;
    if (!emailVerified) {
      setAuthMsg('Please verify your Google account email to sync with the database.');
      return;
    }

    // Instant warm boot from cached workspace config + IndexedDB persistence
    const cachedConfig = loadWorkspaceCache(uid);
    if (cachedConfig) {
      setTarget(cachedConfig.target);
      setTargetHistory(cachedConfig.targetHistory || {});
      setVeh(cachedConfig.veh);
      setDrList(cachedConfig.drList);
      setQf(cachedConfig.qf);
      setCloudReady(true);
    }

    let cancelled = false;
    let unsubSync: (() => void) | null = null;
    let unsubRole: (() => void) | null = null;
    let unsubNotifs: (() => void) | null = null;

    const connect = async () => {
      try {
        const canSubscribeImmediately = Boolean(cachedConfig) || isVerifiedAdminUser(activeUser);

        if (joinedUidRef.current !== uid) {
          if (canSubscribeImmediately) {
            joinedUidRef.current = uid;
            void ensureWorkspaceAndJoin(activeUser, () => loadInitialState()).catch(() => {});
          } else {
            await ensureWorkspaceAndJoin(activeUser, () => loadInitialState());
            joinedUidRef.current = uid;
          }
        }
        if (cancelled) return;

        unsubRole = subscribeCurrentMemberRole(
          uid,
          activeUser.email,
          (nextRole) => setMemberRole(nextRole),
          (err) => setSyncError(err)
        );

        unsubSync = subscribeFleetWorkspace({
          onConfig: (cfg) => {
            setTarget(cfg.target);
            setTargetHistory(cfg.targetHistory || {});
            setVeh(cfg.veh);
            setDrList(cfg.drList);
            setQf(cfg.qf);
            saveWorkspaceCache(uid, cfg);
            setCloudReady(true);
          },
          onIncome: (nextInc) => setInc(nextInc),
          onMaintenance: (nextMt) => setMt(nextMt),
          onDueEntries: (nextDue) => setDueMap(nextDue),
          onVehicleDocs: (nextDocs) => setDocs(nextDocs),
          onAsyncError: (err) => setSyncError(err),
        });

        unsubNotifs = subscribeFleetNotificationsCloud(
          (items) => setNotifications(items),
          (err) => setSyncError(err)
        );
      } catch (err) {
        if (!cancelled) {
          setSyncError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (unsubRole) unsubRole();
      if (unsubSync) unsubSync();
      if (unsubNotifs) unsubNotifs();
    };
  }, [authReady, uid, emailVerified]);

  // Subscribe to full workspace members directory ONLY for Owners/Admins
  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !cloudReady || !isAdmin) {
      setMembers([]);
      return;
    }
    const unsubMembers = subscribeFleetMembersCloud(
      (list) => setMembers(list),
      (err) => setSyncError(err)
    );
    return () => unsubMembers();
  }, [authReady, uid, emailVerified, cloudReady, isAdmin]);

  // Build combined AppState view for all existing UI components
  const workspaceCore = useMemo(() => {
    const mergedDr: Record<string, DueEntry[]> = {};
    const allDriverNames = Array.from(new Set([...drList, ...Object.keys(dueMap)]));
    allDriverNames.forEach((name) => {
      mergedDr[name] = dueMap[name] || [];
    });

    return {
      target,
      targetHistory,
      veh,
      inc,
      mt,
      dr: mergedDr,
      docs,
      qf,
      set: seedDefaults.set,
    };
  }, [target, targetHistory, veh, inc, mt, drList, dueMap, docs, qf, seedDefaults.set]);

  const state: AppState = useMemo(
    () => ({
      ...workspaceCore,
      set: uiSettings,
    }),
    [workspaceCore, uiSettings]
  );

  const todayStatus = useMemo(
    () => computeTodayIncomeStatus(workspaceCore, notifications),
    [workspaceCore, notifications]
  );
  const revenuePace = useMemo(() => computeRevenuePaceAlert(workspaceCore), [workspaceCore]);
  const docAlerts = useMemo(() => computeMparivahanAlerts(workspaceCore.docs), [workspaceCore.docs]);

  const paceMetrics = useMemo(
    () => computeTargetPaceMetrics(workspaceCore),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspaceCore, paceDayKey]
  );

  // Smoothly apply Yellow+Green+Black <-> Yellow+Red+Black color grade globally for all user roles
  useLayoutEffect(() => {
    applyPaceThemeVarsToDom(paceMetrics.mix, uiSettings.theme);
  }, [paceMetrics.mix, uiSettings.theme]);

  // Automatically request OS notification permission after sign-in (no extra confirmation popup)
  useEffect(() => {
    if (!cloudReady || !notifPrefs.enabled) return;
    const perm = getNotificationPermission();
    setNotifPermission(perm);
    if (perm !== 'default') return;
    if (isIOSDevice() && !isStandalonePWA()) return;

    if (!autoPromptAttemptedRef.current) {
      autoPromptAttemptedRef.current = true;
      void requestPhoneNotificationPermission().then((res) => {
        setNotifPermission(res);
      });
    }

    const onFirstGesture = () => {
      if (getNotificationPermission() === 'default') {
        void requestPhoneNotificationPermission().then((res) => {
          setNotifPermission(res);
        });
      }
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', onFirstGesture);
  }, [cloudReady, notifPrefs.enabled, notifPermission]);

  // Mark notification feed hydrated shortly after workspace loads
  useEffect(() => {
    if (!cloudReady) return;
    const timer = window.setTimeout(() => {
      notifHydratedRef.current = true;
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [cloudReady]);

  // Real-time incoming Income notification dispatcher (alerts all fleet members' devices)
  useEffect(() => {
    if (!cloudReady) return;

    if (!notifHydratedRef.current) {
      notifications.forEach((n) => seenStreamIdsRef.current.add(n.id));
      if (notifications.length > 0) {
        notifHydratedRef.current = true;
      }
      return;
    }

    const nowMs = Date.now();
    // Clean stale self-entry fingerprints older than 15s
    for (const [fp, ts] of selfNotifRef.current.entries()) {
      if (nowMs - ts > 15000) {
        selfNotifRef.current.delete(fp);
      }
    }

    const freshItems = notifications.filter((n) => !seenStreamIdsRef.current.has(n.id));
    freshItems.forEach((n) => seenStreamIdsRef.current.add(n.id));

    for (const n of freshItems) {
      if (n.createdAt && n.createdAt < sessionStartRef.current - 5000) continue;
      if (hasDispatchedNotifId(n.id)) continue;

      const fp = `${n.vehicle || ''}|${n.amount ?? ''}|${n.dateStr || ''}`;
      const selfTs = selfNotifRef.current.get(fp);
      if (selfTs && nowMs - selfTs < 15000) {
        selfNotifRef.current.delete(fp);
        markDispatchedNotifId(n.id);
        continue;
      }

      markDispatchedNotifId(n.id);
      if (!notifPrefs.enabled) continue;

      setLiveToast({
        id: n.id,
        title: n.title,
        body: n.body,
        page: 'inc',
        ym: n.dateStr && /^\d{4}-\d{2}/.test(n.dateStr) ? n.dateStr.slice(0, 7) : undefined,
      });

      if (notifPrefs.sound) {
        playNotificationChime();
      }
      if (notifPermission === 'granted') {
        void showDeviceNotification({
          title: n.title,
          body: n.body,
          tag: `apna-inc-${n.id}`,
          url: '/#inc',
        });
      }
    }
  }, [cloudReady, notifications, notifPrefs.enabled, notifPrefs.sound, notifPermission]);

  // Auto-dismiss live in-app toast banner
  useEffect(() => {
    if (!liveToast) return;
    const timer = window.setTimeout(() => setLiveToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [liveToast]);

  // Daily phone reminder for Slow Revenue Pace and mParivahan Expired/Expiring docs
  useEffect(() => {
    if (!cloudReady || !notifPrefs.enabled || notifPermission !== 'granted') return;

    if (revenuePace.isSlow && shouldSendDailyReminder('rev-pace', todayStatus.todayStr)) {
      markDailyReminderSent('rev-pace', todayStatus.todayStr);
      void showDeviceNotification({
        title: revenuePace.headline,
        body: revenuePace.detail,
        tag: 'apna-auto-rev-pace',
        url: '/#rev',
      });
    }

    if (
      docAlerts.urgentItems.length > 0 &&
      shouldSendDailyReminder('doc-expiry', todayStatus.todayStr)
    ) {
      markDailyReminderSent('doc-expiry', todayStatus.todayStr);
      const topList = docAlerts.urgentItems
        .slice(0, 2)
        .map((u) => `${u.vehicle} (${u.item.docType}: ${u.status.sublabel})`)
        .join(', ');
      void showDeviceNotification({
        title: `mParivahan Alert · ${docAlerts.expiredCount} expired, ${docAlerts.expiringCount} expiring`,
        body: topList || 'Check vehicle document expiry dates in APNA AUTO.',
        tag: 'apna-auto-doc-alert',
        url: '/#docs',
      });
    }
  }, [
    cloudReady,
    notifPrefs.enabled,
    notifPermission,
    revenuePace.isSlow,
    revenuePace.headline,
    revenuePace.detail,
    docAlerts.urgentItems,
    docAlerts.expiredCount,
    docAlerts.expiringCount,
    todayStatus.todayStr,
  ]);

  const handleToggleNotifEnabled = () => {
    setNotifPrefs((prev) => {
      const next = { ...prev, enabled: !prev.enabled };
      saveDeviceNotificationPrefs(next);
      if (next.enabled && getNotificationPermission() === 'default') {
        if (!(isIOSDevice() && !isStandalonePWA())) {
          void requestPhoneNotificationPermission().then(setNotifPermission);
        }
      }
      return next;
    });
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setAuthMsg(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      if (uid && emailVerified) {
        await recordMemberActivityCloud(uid, 'Signed out of APNA AUTO', 'auth').catch(() => {});
      }
      if (uid) {
        try {
          localStorage.removeItem(`${WS_CACHE_PREFIX}${uid}`);
        } catch {
          // Ignore storage removal errors
        }
      }
      await signOut(auth);
      try {
        localStorage.removeItem(LEGACY_ACTIVE_PAGE_KEY);
        sessionStorage.removeItem(ACTIVE_SESSION_PAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      replacePageHistory('home');
      setPage('home');
    } catch (err) {
      setNoticeMsg(err instanceof Error ? err.message : 'Failed to sign out.');
    }
  };

  const runCloudWrite = (fn: () => Promise<void>) => {
    fn().catch((err) => {
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          if (parsed && parsed.operationType) {
            setSyncError(err);
            return;
          }
        } catch {
          // Non-Firestore JSON error
        }
        setNoticeMsg(err.message);
      } else {
        setNoticeMsg('Failed to save change to database.');
      }
    });
  };

  const logActivity = (
    action: string,
    category: ActivityCategory = 'visit',
    detail?: string
  ) => {
    if (!uid || !emailVerified) return;
    const nowMs = Date.now();
    if (
      category === 'visit' &&
      lastActivityLogRef.current.action === action &&
      nowMs - lastActivityLogRef.current.at < 4000
    ) {
      return;
    }
    if (category === 'visit') {
      lastActivityLogRef.current = { action, at: nowMs };
    }
    void recordMemberActivityCloud(uid, action, category, detail);
  };

  const navigate = (
    nextPage: PageView,
    options?: { ym?: string; event?: SyntheticEvent }
  ) => {
    if ((nextPage === 'admin' || nextPage === 'users') && !isAdmin) {
      if (options?.ym) setYm(options.ym);
      setMobileNavOpen(false);
      setLoginOpen(true);
      return;
    }

    const pageChanged = nextPage !== pageRef.current;
    if (!pageChanged && !options?.ym) {
      setMobileNavOpen(false);
      return;
    }

    logActivity(`Opened ${PAGE_TITLES[nextPage]}`, 'visit');

    if (!pageChanged) {
      if (options?.ym) setYm(options.ym);
      setMobileNavOpen(false);
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      } catch {
        window.scrollTo(0, 0);
      }
      return;
    }

    runPageNavigationTransition({
      event: options?.event,
      commitState: () => {
        setMobileNavOpen(false);
        if (options?.ym) setYm(options.ym);
        if (nextPage !== pageRef.current) {
          pushPageHistory(nextPage);
          setPage(nextPage);
        }
      },
    });
  };

  const pushIncomeNotification = (
    vehicle: string,
    amount: number,
    dateStr: string,
    sourceLabel: string
  ) => {
    const activeUser = userRef.current;
    const actorName =
      activeUser?.displayName?.trim() ||
      (activeUser?.email ? activeUser.email.split('@')[0] : 'Member');
    const fp = `${vehicle}|${Math.round(amount)}|${dateStr}`;
    selfNotifRef.current.set(fp, Date.now());
    void publishFleetNotificationCloud({
      title: `${vehicle} · Rs ${formatCurrency(amount)}`,
      body: `${actorName} entered Income for ${formatEntryDateShort(dateStr)} (${sourceLabel})`,
      actorName,
      vehicle,
      amount,
      dateStr,
    });
  };

  const handleQuickSubmit = (dateStr: string, vehicle: string, amount: number): boolean => {
    if (!canQuickEntry) {
      setNoticeMsg('View-only account: only a Manager or Owner can submit Quick Entries.');
      return false;
    }
    const targetYm = dateStr.slice(0, 7);
    const dayNum = Number(dateStr.slice(8, 10));
    const key = ikey(dayNum, vehicle);
    const existing = state.inc[targetYm]?.[key];
    if (existing != null && !isAdmin) {
      return false;
    }
    runCloudWrite(async () => {
      await saveIncomeCellCloud(targetYm, dayNum, vehicle, amount, state.inc[targetYm]);
      pushIncomeNotification(vehicle, amount, dateStr, 'Quick Entry');
      logActivity(
        `Quick Entry: ${vehicle} · Rs ${amount}`,
        'entry',
        `Entry date: ${dateStr} · Submitted via Quick Entry`
      );
    });
    setYm(targetYm);
    return true;
  };

  const handleSetIncomeEntry = (
    targetYm: string,
    day: number,
    vehicle: string,
    amount: number | null
  ) => {
    const dateStr = `${targetYm}-${String(day).padStart(2, '0')}`;
    runCloudWrite(async () => {
      await saveIncomeCellCloud(targetYm, day, vehicle, amount, state.inc[targetYm]);
      if (amount !== null && amount > 0) {
        pushIncomeNotification(vehicle, amount, dateStr, 'Income');
      }
      logActivity(
        amount === null
          ? `Cleared Income: ${vehicle}`
          : `Updated Income: ${vehicle} · Rs ${amount}`,
        'entry',
        `Date: ${dateStr}`
      );
    });
  };

  const handleSetDayEntries = (
    targetYm: string,
    day: number,
    updates: Record<string, number | null>
  ) => {
    const dateStr = `${targetYm}-${String(day).padStart(2, '0')}`;
    const changedIncome = summarizeVehicleAmounts(updates, targetYm, day, state.inc);
    const changeSummary = Object.entries(updates)
      .map(([v, amt]) => `${v}: ${amt === null ? 'Cleared' : `Rs ${amt}`}`)
      .join(', ');
    runCloudWrite(async () => {
      await saveDayIncomeEntriesCloud(targetYm, day, updates);
      if (changedIncome.length === 1) {
        pushIncomeNotification(
          changedIncome[0].vehicle,
          changedIncome[0].amount,
          dateStr,
          'Income'
        );
      } else if (changedIncome.length > 1) {
        const totalAmt = changedIncome.reduce((s, item) => s + item.amount, 0);
        const activeUser = userRef.current;
        const actorName =
          activeUser?.displayName?.trim() ||
          (activeUser?.email ? activeUser.email.split('@')[0] : 'Member');
        const listStr = changedIncome
          .map((item) => `${item.vehicle} Rs ${formatCurrency(item.amount)}`)
          .join(', ');
        selfNotifRef.current.set(`|${Math.round(totalAmt)}|${dateStr}`, Date.now());
        void publishFleetNotificationCloud({
          title: `Day Income · Rs ${formatCurrency(totalAmt)}`,
          body: `${actorName} (${formatEntryDateShort(dateStr)}): ${listStr}`,
          actorName,
          amount: totalAmt,
          dateStr,
        });
      }
      logActivity(
        `Updated day Income (${dateStr})`,
        'entry',
        changeSummary || undefined
      );
    });
  };

  const handleAddMaintenance = (entry: MaintenanceEntry) => {
    runCloudWrite(async () => {
      await addMaintenanceCloud(entry);
      logActivity(
        `Added Maintenance: ${entry.v} · Rs ${entry.k || 0}`,
        'entry',
        `Date: ${entry.d}${entry.b ? ` · ${entry.b}` : ''}`
      );
    });
  };

  const handleUpdateMaintenance = (index: number, entry: MaintenanceEntry) => {
    const id = state.mt[index]?.id;
    if (!id) {
      setNoticeMsg('Unable to locate maintenance record ID.');
      return;
    }
    runCloudWrite(async () => {
      await updateMaintenanceCloud(id, entry);
      logActivity(`Updated Maintenance: ${entry.v}`, 'entry', `Date: ${entry.d}`);
    });
  };

  const handleDeleteMaintenance = (index: number) => {
    const row = state.mt[index];
    const id = row?.id;
    if (!id) return;
    runCloudWrite(async () => {
      await deleteMaintenanceCloud(id);
      logActivity(`Deleted Maintenance: ${row.v}`, 'entry', `Date: ${row.d}`);
    });
  };

  const handleAddDueEntry = (driver: string, entry: DueEntry) => {
    runCloudWrite(async () => {
      await addDueEntryCloud(driver, entry, isAdmin);
      const parts = [
        entry.du > 0 ? `Due Rs ${entry.du}` : '',
        entry.re > 0 ? `Rec Rs ${entry.re}` : '',
      ].filter(Boolean);
      logActivity(
        `Added Due entry: ${driver}${parts.length > 0 ? ` · ${parts.join(', ')}` : ''}`,
        'entry',
        `Date: ${entry.d}${entry.r ? ` · ${entry.r}` : ''}`
      );
    });
  };

  const handleApproveDueEntry = (driver: string, index: number) => {
    const id = state.dr[driver]?.[index]?.id;
    if (!id) return;
    runCloudWrite(async () => {
      await approveDueEntryCloud(id);
      logActivity(`Approved Due entry: ${driver}`, 'entry');
    });
  };

  const handleDeleteDueEntry = (driver: string, index: number) => {
    const id = state.dr[driver]?.[index]?.id;
    if (!id) return;
    runCloudWrite(async () => {
      await deleteDueEntryCloud(id);
      logActivity(`Deleted Due entry: ${driver}`, 'entry');
    });
  };

  const handleSaveDocRecord = (
    vehicleKey: string,
    record: VehicleDocRecord,
    actionKind: 'scan' | 'edit' = 'scan'
  ) => {
    const metaParts = [
      record.rcStatus ? `RC: ${record.rcStatus}` : '',
      record.vehicleClass ? `Class: ${record.vehicleClass}` : '',
      record.fuelType ? `Fuel: ${record.fuelType}` : '',
      record.vehicleAge ? `Age: ${record.vehicleAge}` : '',
      record.registrationDate ? `Reg: ${record.registrationDate}` : '',
    ].filter(Boolean);
    const docSummary = (record.items || [])
      .map((item) => `${item.docType}: ${item.validUpto}`)
      .join(', ');
    const fullDetail = [...metaParts, docSummary].filter(Boolean).join(' · ');
    runCloudWrite(async () => {
      await saveVehicleDocCloud(vehicleKey, record);
      logActivity(
        `${actionKind === 'edit' ? 'Edited' : 'Scanned'} mParivahan: ${record.vehicle || vehicleKey}`,
        'doc',
        fullDetail || undefined
      );
    });
  };

  const handleDeleteDocRecord = (vehicleKey: string) => {
    runCloudWrite(async () => {
      await deleteVehicleDocCloud(vehicleKey);
      logActivity(`Deleted mParivahan: ${vehicleKey}`, 'doc');
    });
  };

  const accountDisplayName = user
    ? user.displayName?.trim() || (user.email ? user.email.split('@')[0] : 'User')
    : cachedDisplayName;

  // Google Sign-In Gate (only once auth resolves with no active session)
  if (authReady && !user) {
    return (
      <div className="glass-canvas min-h-screen flex items-center justify-center p-4 text-slate-900 dark:text-slate-100">
        <div className="glass-panel max-w-md w-full rounded-2xl p-6 sm:p-7 space-y-5 text-center">
          <ApnaAutoLogo size="xl" paceMix={paceMetrics.mix} className="mx-auto" />
          <div className="space-y-1.5">
            <h1 className="flex justify-center">
              <span className="sr-only">APNA AUTO</span>
              <ApnaAutoWordmark className="h-5 sm:h-6 w-auto" />
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Shared real-time fleet ledger, maintenance log, and mParivahan expiry tracker.
            </p>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Sign in with Google to sync entries live across all devices.
          </p>

          {authMsg && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {authMsg}
            </div>
          )}

          {authLoading ? (
            <div className="rounded-xl border border-lime-500/25 bg-lime-500/8 px-4 py-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Signing you in…
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/12">
                <div className="boot-bar-shimmer h-full rounded-full pace-progress-bar" />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="glass-btn-accent inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-[#0c1206]"
            >
              <span>Continue with Google</span>
            </button>
          )}

          <PWAInstallButton variant="full" />
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  // Creative Scramble-Name -> 100% -> Green Checkmark Portal Loader
  if (!authReady || !user || !cloudReady || !bootDone) {
    return (
      <AppBootLoader
        userName={accountDisplayName}
        ready={Boolean(authReady && user && cloudReady)}
        onReveal={(origin) => {
          runPageNavigationTransition({
            origin,
            commitState: () => {
              setBootDone(true);
            },
          });
        }}
      />
    );
  }

  const navItems: {
    id: PageView;
    label: string;
    icon: typeof LayoutDashboard;
    logoVariant?: ModuleLogoVariant;
  }[] = [
    { id: 'home', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'quick', label: 'Quick Entry', icon: Zap },
    { id: 'inc', label: 'Income', icon: LayoutDashboard, logoVariant: 'inc' },
    { id: 'rev', label: 'Revenue', icon: LayoutDashboard, logoVariant: 'rev' },
    { id: 'mt', label: 'Maintenance', icon: LayoutDashboard, logoVariant: 'mt' },
    { id: 'due', label: 'Due List', icon: LayoutDashboard, logoVariant: 'due' },
    { id: 'docs', label: 'mParivahan', icon: LayoutDashboard, logoVariant: 'docs' },
    { id: 'tracking', label: 'Live Tracking', icon: MapPin, logoVariant: 'tracking' },
    ...(isAdmin
      ? [
          { id: 'users' as const, label: 'Users', icon: Users },
          { id: 'admin' as const, label: 'Admin Panel', icon: ShieldCheck },
        ]
      : []),
  ];

  const pendingDueTotal = Object.values(state.dr).reduce(
    (sum, entries) => sum + entries.filter((e) => !e.ok).length,
    0
  );

  const renderSidebarLinks = (staggerOpen = false) => (
    <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto overscroll-contain">
      {navItems.map((item, idx) => {
        const Icon = item.icon;
        const active = page === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={(e) => navigate(item.id, { event: e })}
            style={
              staggerOpen
                ? {
                    transitionDelay: mobileNavOpen ? `${25 + idx * 14}ms` : '0ms',
                  }
                : undefined
            }
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold whitespace-nowrap ${
              staggerOpen
                ? `transition-[transform,opacity,background-color,color] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    mobileNavOpen
                      ? 'translate-x-0 opacity-100'
                      : '-translate-x-3 opacity-0'
                  }`
                : 'transition-colors duration-150'
            } ${
              active
                ? 'glass-btn-accent text-[#0c1206]'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              {item.logoVariant ? (
                <ModuleLogo
                  variant={item.logoVariant}
                  size="xs"
                  active={active}
                  paceMix={paceMetrics.mix}
                />
              ) : (
                <Icon className="h-4 w-4 shrink-0" />
              )}
              <span>{item.label}</span>
            </span>
            {item.id === 'due' && isAdmin && pendingDueTotal > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono leading-none ${
                  active
                    ? 'bg-[#0c1206]/15 text-[#0c1206]'
                    : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                {pendingDueTotal}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="glass-canvas min-h-screen flex text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="glass-panel hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-y-0 border-l-0 rounded-none z-20">
        <div className="h-14 flex items-center px-4 border-b border-slate-200/70 dark:border-slate-800/80">
          <button
            type="button"
            onClick={(e) => navigate('home', { event: e })}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <ApnaAutoLogo size="sm" paceMix={paceMetrics.mix} />
            <div className="min-w-0 leading-tight space-y-0.5">
              <span className="sr-only">APNA AUTO</span>
              <ApnaAutoWordmark className="h-[13px] w-auto" />
              <span className="block text-[10px] font-semibold tracking-wide text-lime-700 dark:text-lime-300 truncate">
                Fleet Manager
              </span>
            </div>
          </button>
        </div>
        {renderSidebarLinks()}
        <div className="p-4 border-t border-slate-200/70 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
          {userRole === 'owner'
            ? 'Owner session active'
            : userRole === 'manager'
            ? 'Manager sync active'
            : 'View-only sync active'}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      <div
        aria-hidden={!mobileNavOpen}
        data-mobile-drawer="true"
        className={`fixed inset-0 z-40 lg:hidden bg-slate-950/55 transition-opacity duration-[340ms] ease-[cubic-bezier(0.25,0.1,0.25,1)] ${
          mobileNavOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget) setMobileNavOpen(false);
        }}
      >
        <aside
          className={`glass-panel relative w-[17.5rem] -ml-6 pl-6 h-full rounded-none border-y-0 border-l-0 flex flex-col will-change-transform ${
            mobileNavOpen
              ? 'translate-x-0 transition-transform duration-[400ms] ease-[cubic-bezier(0.25,0.1,0.25,1)]'
              : '-translate-x-full transition-transform duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)]'
          }`}
        >
          <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200/70 dark:border-slate-800/80">
            <div className="flex items-center gap-2.5 min-w-0">
              <ApnaAutoLogo size="sm" paceMix={paceMetrics.mix} />
              <div className="min-w-0 leading-tight space-y-0.5">
                <span className="sr-only">APNA AUTO</span>
                <ApnaAutoWordmark className="h-[13px] w-auto" />
                <span className="block text-[10px] font-semibold text-lime-700 dark:text-lime-300 truncate">
                  Fleet Manager
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {renderSidebarLinks(true)}
        </aside>
      </div>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="glass-panel sticky top-0 z-10 h-14 rounded-none border-x-0 border-t-0 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 shrink-0"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1
              key={page}
              className="header-title-enter font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {PAGE_TITLES[page]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Display settings"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={isAdmin ? 'Admin Settings' : user.email || accountDisplayName}
              className="pace-profile-chip inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all hover:brightness-110 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAdmin ? (
                <>
                  <UserCheck className="pace-profile-chip-icon h-3.5 w-3.5 shrink-0" />
                  <span>Admin</span>
                </>
              ) : (
                <>
                  <User className="pace-profile-chip-icon h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[120px] sm:max-w-[180px] truncate">
                    {accountDisplayName}
                  </span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Viewport Container with Rubber-Band Overscroll Stretch */}
        <main
          ref={mainRubberRef}
          className="flex-1 w-full max-w-[1200px] mx-auto p-4 sm:p-6 overflow-x-clip"
        >
          <div key={page} className="view-enter">
          {(page === 'home' || ((page === 'users' || page === 'admin') && !isAdmin)) && (
            <DashboardView
              state={state}
              currentYm={ym}
              isAdmin={isAdmin}
              canQuickEntry={canQuickEntry}
              pace={paceMetrics}
              onNavigate={navigate}
            />
          )}

          {page === 'quick' && (
            <QuickEntryView
              state={state}
              isAdmin={isAdmin}
              canQuickEntry={canQuickEntry}
              onSubmitEntry={handleQuickSubmit}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'inc' && (
            <IncomeView
              state={state}
              ym={ym}
              isAdmin={isAdmin}
              onChangeYm={(nextYm) => {
                setYm(nextYm);
                logActivity(`Viewed Income (${nextYm})`, 'visit');
              }}
              onSetEntry={handleSetIncomeEntry}
              onSetDayEntries={handleSetDayEntries}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'rev' && (
            <RevenueView
              state={state}
              year={fiscalYear}
              onChangeYear={(nextYear) => {
                setFiscalYear(nextYear);
                logActivity(`Viewed Revenue (${nextYear})`, 'visit');
              }}
              onOpenMonth={(targetYm, event) => {
                navigate('inc', { ym: targetYm, event });
                logActivity(`Opened Income (${targetYm}) from Revenue`, 'visit');
              }}
            />
          )}

          {page === 'mt' && (
            <MaintenanceView
              state={state}
              isAdmin={isAdmin}
              onAddEntry={handleAddMaintenance}
              onUpdateEntry={handleUpdateMaintenance}
              onDeleteEntry={handleDeleteMaintenance}
              onConfirm={(message, action) => setConfirmState({ message, action })}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'due' && (
            <DueListView
              state={state}
              activeDriver={activeDriver}
              isAdmin={isAdmin}
              canAddEntry={canQuickEntry}
              onSelectDriver={(driver) => {
                setActiveDriver(driver);
                logActivity(`Viewed Due List: ${driver}`, 'visit');
              }}
              onAddEntry={handleAddDueEntry}
              onUpdateEntry={(id, driver, entry) =>
                runCloudWrite(async () => {
                  await updateDueEntryCloud(id, driver, entry);
                  logActivity(
                    `Updated Due entry: ${driver}`,
                    'entry',
                    `Date: ${entry.d} · Due Rs ${entry.du}, Rec Rs ${entry.re}`
                  );
                })
              }
              onApproveEntry={handleApproveDueEntry}
              onApproveAllForDriver={(driver) =>
                runCloudWrite(async () => {
                  await approveAllDueForDriverCloud(state.dr[driver] || []);
                  logActivity(`Approved all Due entries: ${driver}`, 'entry');
                })
              }
              onDeleteEntry={handleDeleteDueEntry}
              onRegisterPerson={(input: DuePersonRegistrationInput) =>
                runCloudWrite(async () => {
                  await registerDuePersonCloud({
                    ...input,
                    currentState: state,
                  });
                  logActivity(`Registered Due person: ${input.name}`, 'entry');
                })
              }
              onRenamePerson={(oldName, newName) =>
                runCloudWrite(async () => {
                  await renameDriverCloud(oldName, newName, state);
                  logActivity(`Renamed Due person: ${oldName} → ${newName}`, 'entry');
                })
              }
              onDeletePerson={(name) =>
                runCloudWrite(async () => {
                  await deleteDriverCloud(name, state);
                  logActivity(`Deleted Due person: ${name}`, 'entry');
                })
              }
              onConfirm={(message, action) => setConfirmState({ message, action })}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'docs' && (
            <VehicleDocumentsPanel
              state={state}
              canEdit={canEditDocs}
              onSaveDocRecord={handleSaveDocRecord}
              onDeleteDocRecord={handleDeleteDocRecord}
              onInspectVehicle={(vehicleLabel, docCount) =>
                logActivity(
                  `Viewed mParivahan: ${vehicleLabel}`,
                  'visit',
                  `Checked ${docCount} document(s)`
                )
              }
              onConfirm={(message, action) => setConfirmState({ message, action })}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'tracking' && <LiveTrackingView state={state} />}

          {page === 'users' && isAdmin && (
            <UsersView
              members={members}
              currentUserUid={user.uid}
              ownerName={accountDisplayName}
              ownerEmail={user.email || ''}
              onChangeRole={(memberUid, displayName, nextRole) =>
                runCloudWrite(async () => {
                  await updateFleetMemberRoleCloud(memberUid, nextRole);
                  const label =
                    nextRole === 'owner'
                      ? 'Owner'
                      : nextRole === 'manager'
                      ? 'Manager'
                      : 'General (View Only)';
                  logActivity(`Approved ${displayName} as ${label}`, 'admin', `UID: ${memberUid}`);
                  setNoticeMsg(`Approved ${displayName} as ${label}.`);
                })
              }
            />
          )}

          {page === 'admin' && isAdmin && (
              <AdminView
                state={state}
                onUpdateTarget={(nextTarget, effectiveYm) => {
                  const cleanYm = /^\d{4}-\d{2}$/.test(effectiveYm)
                    ? effectiveYm
                    : getLocalYm();
                  const nextHistory = { ...targetHistory };
                  const hasEarlierMilestone = Object.keys(nextHistory).some((k) => k < cleanYm);
                  if (!hasEarlierMilestone && !nextHistory['2000-01'] && cleanYm > '2000-01') {
                    nextHistory['2000-01'] = target;
                  }
                  nextHistory[cleanYm] = nextTarget;
                  const currentYmNow = getLocalYm();
                  const resolvedCurrentTarget = getTargetForMonth(
                    currentYmNow,
                    nextTarget,
                    nextHistory
                  );
                  runCloudWrite(async () => {
                    await updateFleetConfigCloud({
                      target: resolvedCurrentTarget,
                      targetHistory: nextHistory,
                    });
                    logActivity(
                      `Updated Monthly Target: Rs ${nextTarget} from ${cleanYm}`,
                      'admin',
                      `Historical months before ${cleanYm} preserved`
                    );
                  });
                }}
                onDeleteTargetMilestone={(ymKey) => {
                  const nextHistory = { ...targetHistory };
                  delete nextHistory[ymKey];
                  const remainingKeys = Object.keys(nextHistory).sort();
                  const currentYmNow = getLocalYm();
                  const fallback = remainingKeys.length > 0 ? nextHistory[remainingKeys[0]] : target;
                  const resolvedCurrentTarget = getTargetForMonth(
                    currentYmNow,
                    fallback,
                    nextHistory
                  );
                  runCloudWrite(async () => {
                    await updateFleetConfigCloud({
                      target: resolvedCurrentTarget,
                      targetHistory: nextHistory,
                    });
                    logActivity(`Removed Monthly Target milestone (${ymKey})`, 'admin');
                  });
                }}
                onOnboardVehicle={(input) =>
                  runCloudWrite(() =>
                    onboardVehicleCloud({
                      ...input,
                      currentState: state,
                    })
                  )
                }
                onExchangeVehicle={(
                  oldName,
                  newName,
                  newDailyAmount,
                  linkedGmail,
                  trackingUrl
                ) =>
                  runCloudWrite(() =>
                    exchangeVehicleCloud(
                      oldName,
                      newName,
                      newDailyAmount,
                      state,
                      linkedGmail,
                      trackingUrl
                    )
                  )
                }
                onSaveVehicleTracking={(vehicleName, linkedGmail, trackingUrl) =>
                  runCloudWrite(async () => {
                    await saveVehicleTrackingCloud(
                      vehicleName,
                      linkedGmail,
                      trackingUrl
                    );
                    logActivity(
                      `Updated Live Tracking: ${vehicleName}`,
                      'admin',
                      linkedGmail || (trackingUrl ? 'Tracking URL updated' : 'Cleared')
                    );
                  })
                }
                onToggleVehicleActive={(index) =>
                  runCloudWrite(() => {
                    const next = [...state.veh];
                    if (next[index]) {
                      const currentlyActive = next[index].active !== false;
                      next[index] = { ...next[index], active: !currentlyActive };
                    }
                    return updateFleetConfigCloud({ veh: next });
                  })
                }
                onDeleteVehicleWithOption={(vehName, deleteHistory) =>
                  runCloudWrite(() =>
                    deleteVehicleCloud(vehName, deleteHistory, state)
                  )
                }
                onSetIncomeCell={(targetYm, day, vehicle, amount) =>
                  handleSetIncomeEntry(targetYm, day, vehicle, amount)
                }
                onClearIncomeMonth={(targetYm) =>
                  runCloudWrite(() => clearIncomeMonthCloud(targetYm))
                }
                onAddMaintenance={handleAddMaintenance}
                onUpdateMaintenanceById={(id, entry) =>
                  runCloudWrite(() => updateMaintenanceCloud(id, entry))
                }
                onDeleteMaintenanceById={(id) =>
                  runCloudWrite(() => deleteMaintenanceCloud(id))
                }
                onAddDueEntryAdmin={(driver, entry) =>
                  runCloudWrite(() => addDueEntryCloud(driver, entry, true))
                }
                onUpdateDueEntryById={(id, driver, entry) =>
                  runCloudWrite(() => updateDueEntryCloud(id, driver, entry))
                }
                onApproveDueEntryById={(id) =>
                  runCloudWrite(() => approveDueEntryCloud(id))
                }
                onDeleteDueEntryById={(id) =>
                  runCloudWrite(() => deleteDueEntryCloud(id))
                }
                onAddDriver={(input: DuePersonRegistrationInput) =>
                  runCloudWrite(() =>
                    registerDuePersonCloud({
                      ...input,
                      currentState: state,
                    })
                  )
                }
                onRenameDriver={(oldDriver, newDriver) =>
                  runCloudWrite(() => renameDriverCloud(oldDriver, newDriver, state))
                }
                onDeleteDriver={(driverName) =>
                  runCloudWrite(() => deleteDriverCloud(driverName, state))
                }
                onDeleteDocRecord={handleDeleteDocRecord}
                onUpdateQuickEntry={(nextQf: QuickEntryConfig) =>
                  runCloudWrite(() => updateFleetConfigCloud({ qf: nextQf }))
                }
                onImportState={(nextState) => {
                  runCloudWrite(() => importBackupToCloud(nextState));
                }}
                onConfirm={(message, action) => setConfirmState({ message, action })}
                onNotice={setNoticeMsg}
              />
          )}
          </div>
        </main>
      </div>

      {/* Dialogs */}
      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={() => {
          setLoginOpen(false);
        }}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={uiSettings}
        userRole={userRole}
        userName={user.displayName}
        userEmail={user.email}
        notifEnabled={notifPrefs.enabled}
        onToggleNotifEnabled={handleToggleNotifEnabled}
        tapSoundEnabled={tapSoundEnabled}
        onToggleTapSound={() => {
          setTapSoundEnabled((prev) => {
            const next = !prev;
            saveUiTapSoundEnabled(next);
            if (next) playUiTapSound('accent');
            return next;
          });
        }}
        onToggleTheme={(event) => {
          const nextTheme = uiSettings.theme === 'dark' ? 'light' : 'dark';
          runThemeWipeTransition({
            nextTheme,
            event,
            commitState: () =>
              setUiSettings((prev) => ({
                ...prev,
                theme: nextTheme,
              })),
          });
        }}
        onChangeFontSize={(fs) =>
          setUiSettings((prev) => ({ ...prev, fs }))
        }
        onOpenLogin={() => setLoginOpen(true)}
        onLogout={handleSignOut}
        onNavigate={navigate}
      />

      {liveToast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm w-[calc(100vw-2rem)] modal-panel-in">
          <div className="glass-panel rounded-xl p-3.5 shadow-xl flex items-start gap-3">
            <div className="pace-tile-mini flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-500 dark:text-amber-300">
              <Bell className="h-4 w-4" />
            </div>
            <button
              type="button"
              onClick={(e) => {
                const target = liveToast;
                setLiveToast(null);
                navigate(target.page, { ym: target.ym, event: e });
              }}
              className="flex-1 text-left min-w-0 cursor-pointer"
            >
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                {liveToast.title}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                {liveToast.body}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-0.5 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <NoticeDialog message={noticeMsg} onClose={() => setNoticeMsg(null)} />

      <ConfirmDialog
        open={Boolean(confirmState)}
        message={confirmState?.message || ''}
        onConfirm={() => {
          confirmState?.action();
          setConfirmState(null);
        }}
        onCancel={() => setConfirmState(null)}
      />

      <OfflineIndicator />
    </div>
  );
}
