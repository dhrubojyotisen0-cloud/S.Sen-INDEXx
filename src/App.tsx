import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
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
} from 'lucide-react';
import type {
  ActivityCategory,
  AppSettings,
  AppState,
  DueEntry,
  FleetMemberRecord,
  MaintenanceEntry,
  PageView,
  QuickEntryConfig,
  UserRole,
  Vehicle,
  VehicleDocRecord,
} from './types/fleet';
import {
  createSeedState,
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
  recordMemberActivityCloud,
  registerDuePersonCloud,
  renameDriverCloud,
  saveDayIncomeEntriesCloud,
  saveIncomeCellCloud,
  saveVehicleDocCloud,
  subscribeCurrentMemberRole,
  subscribeFleetMembersCloud,
  subscribeFleetWorkspace,
  updateDueEntryCloud,
  updateFleetConfigCloud,
  updateFleetMemberRoleCloud,
  updateMaintenanceCloud,
} from './services/fleetFirestore';
import { DashboardView } from './components/DashboardView';
import type { DuePersonRegistrationInput } from './components/DueListView';
import { LoginModal } from './components/LoginModal';
import { SettingsModal } from './components/SettingsModal';
import { ConfirmDialog, NoticeDialog } from './components/Modal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ModuleLogo, type ModuleLogoVariant } from './components/ModuleLogo';
import { AutoMechanicLoader } from './components/AutoMechanicLoader';

const loadQuickEntryView = () =>
  import('./components/QuickEntryView').then((m) => ({ default: m.QuickEntryView }));
const loadIncomeView = () =>
  import('./components/IncomeView').then((m) => ({ default: m.IncomeView }));
const loadRevenueView = () =>
  import('./components/RevenueView').then((m) => ({ default: m.RevenueView }));
const loadMaintenanceView = () =>
  import('./components/MaintenanceView').then((m) => ({ default: m.MaintenanceView }));
const loadDueListView = () =>
  import('./components/DueListView').then((m) => ({ default: m.DueListView }));
const loadVehicleDocumentsPanel = () =>
  import('./components/VehicleDocumentsPanel').then((m) => ({ default: m.VehicleDocumentsPanel }));
const loadUsersView = () =>
  import('./components/UsersView').then((m) => ({ default: m.UsersView }));
const loadAdminView = () =>
  import('./components/AdminView').then((m) => ({ default: m.AdminView }));

const PAGE_PRELOADERS: Partial<Record<PageView, () => Promise<unknown>>> = {
  quick: loadQuickEntryView,
  inc: loadIncomeView,
  rev: loadRevenueView,
  mt: loadMaintenanceView,
  due: loadDueListView,
  docs: loadVehicleDocumentsPanel,
  users: loadUsersView,
  admin: loadAdminView,
};

function preloadPage(pageId: PageView): void {
  const loader = PAGE_PRELOADERS[pageId];
  if (loader) {
    void loader().catch(() => {});
  }
}

const QuickEntryView = lazy(loadQuickEntryView);
const IncomeView = lazy(loadIncomeView);
const RevenueView = lazy(loadRevenueView);
const MaintenanceView = lazy(loadMaintenanceView);
const DueListView = lazy(loadDueListView);
const VehicleDocumentsPanel = lazy(loadVehicleDocumentsPanel);
const UsersView = lazy(loadUsersView);
const AdminView = lazy(loadAdminView);

const SETTINGS_STORAGE_KEY = 'va_ui_settings';
const WS_CACHE_PREFIX = 'va_ws_cache_v1_';
const ACTIVE_PAGE_KEY = 'va_active_page_v1';
const ACTIVE_YM_KEY = 'va_active_ym_v1';
const ACTIVE_YEAR_KEY = 'va_active_year_v1';
const ACTIVE_DRIVER_KEY = 'va_active_driver_v1';

const VALID_PAGES: readonly PageView[] = [
  'home',
  'quick',
  'inc',
  'rev',
  'mt',
  'due',
  'docs',
  'users',
  'admin',
];

function isValidPage(val: string | null | undefined): val is PageView {
  return Boolean(val && (VALID_PAGES as readonly string[]).includes(val));
}

function loadInitialPage(): PageView {
  try {
    const fromHash = window.location.hash.replace(/^#\/?/, '').trim();
    if (isValidPage(fromHash)) return fromHash;
    const fromStorage = localStorage.getItem(ACTIVE_PAGE_KEY);
    if (isValidPage(fromStorage)) return fromStorage;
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
  users: 'Users',
  admin: 'Admin Panel',
};

function loadLocalSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return {
        theme: parsed.theme === 'light' ? 'light' : 'dark',
        fs: parsed.fs === 13 || parsed.fs === 18 ? parsed.fs : 15,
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
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    action: () => void;
  } | null>(null);

  const joinedUidRef = useRef<string | null>(null);
  const userRef = useRef<FirebaseUser | null>(user);
  userRef.current = user;
  const lastActivityLogRef = useRef<{ action: string; at: number }>({ action: '', at: 0 });

  if (syncError) {
    throw syncError;
  }

  const userRole: UserRole = isVerifiedAdminUser(user) ? 'owner' : memberRole;
  const isAdmin = userRole === 'owner';
  const canQuickEntry = userRole === 'manager' || isAdmin;
  const canEditDocs = userRole === 'manager' || isAdmin;

  // Persist local per-device display settings & apply theme/font-size
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(uiSettings));
    } catch {
      // Ignore storage errors
    }
    const root = document.documentElement;
    if (uiSettings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.fontSize = `${uiSettings.fs}px`;
  }, [uiSettings]);

  // Firebase Auth listener (mount once — never tear down on navigation)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        joinedUidRef.current = null;
        setMemberRole('viewer');
        setMembers([]);
        setCloudReady(false);
      }
    });
    return unsub;
  }, []);

  // Persist active page across browser refreshes (localStorage + URL hash)
  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_PAGE_KEY, page);
      const targetHash = `#${page}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
    } catch {
      // Ignore storage/history errors
    }
  }, [page]);

  // Listen for browser back/forward hash changes
  useEffect(() => {
    const handleHashChange = () => {
      const next = window.location.hash.replace(/^#\/?/, '').trim();
      if (isValidPage(next)) {
        setPage(next);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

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

  // Quietly warm lazy view chunks once logged in so page navigation feels instant
  useEffect(() => {
    if (!cloudReady) return;
    const timer = window.setTimeout(() => {
      preloadPage('quick');
      preloadPage('inc');
      preloadPage('rev');
      preloadPage('mt');
      preloadPage('due');
      preloadPage('docs');
      if (isAdmin) {
        preloadPage('users');
        preloadPage('admin');
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [cloudReady, isAdmin]);

  // Build combined AppState view for all existing UI components
  const state: AppState = useMemo(() => {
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
      set: uiSettings,
    };
  }, [target, targetHistory, veh, inc, mt, drList, dueMap, docs, qf, uiSettings]);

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
        await recordMemberActivityCloud(uid, 'Signed out of Aupna Auto', 'auth').catch(() => {});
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
        localStorage.removeItem(ACTIVE_PAGE_KEY);
      } catch {
        // Ignore storage errors
      }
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

  const navigate = (nextPage: PageView, options?: { ym?: string }) => {
    if (options?.ym) setYm(options.ym);
    if ((nextPage === 'admin' || nextPage === 'users') && !isAdmin) {
      setLoginOpen(true);
      return;
    }
    setPage(nextPage);
    setMobileNavOpen(false);
    logActivity(`Opened ${PAGE_TITLES[nextPage]}`, 'visit');
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    runCloudWrite(async () => {
      await saveIncomeCellCloud(targetYm, day, vehicle, amount, state.inc[targetYm]);
      logActivity(
        amount === null
          ? `Cleared Income: ${vehicle}`
          : `Updated Income: ${vehicle} · Rs ${amount}`,
        'entry',
        `Date: ${targetYm}-${String(day).padStart(2, '0')}`
      );
    });
  };

  const handleSetDayEntries = (
    targetYm: string,
    day: number,
    updates: Record<string, number | null>
  ) => {
    const changeSummary = Object.entries(updates)
      .map(([v, amt]) => `${v}: ${amt === null ? 'Cleared' : `Rs ${amt}`}`)
      .join(', ');
    runCloudWrite(async () => {
      await saveDayIncomeEntriesCloud(targetYm, day, updates);
      logActivity(
        `Updated day Income (${targetYm}-${String(day).padStart(2, '0')})`,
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

  // Auth loading / Google Sign-In Gate
  if (!authReady) {
    return (
      <div className="glass-canvas min-h-screen flex items-center justify-center p-4 text-slate-900 dark:text-slate-100">
        <AutoMechanicLoader
          showLogo
          label="Starting Aupna Auto…"
          sublabel="Checking your session"
        />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="glass-canvas min-h-screen flex items-center justify-center p-4 text-slate-900 dark:text-slate-100">
        <div className="glass-panel max-w-md w-full rounded-2xl p-6 sm:p-7 space-y-5 text-center">
          <img
            src="/logo.png"
            alt="Aupna Auto"
            className="mx-auto h-20 w-20 rounded-2xl object-contain drop-shadow-md"
          />
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
              Aupna Auto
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
            <div className="rounded-2xl border border-lime-500/25 bg-lime-500/8 px-4 py-3">
              <AutoMechanicLoader
                compact
                label="Signing you in…"
                sublabel="Preparing your fleet dashboard"
              />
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

  if (!cloudReady) {
    return (
      <div className="glass-canvas min-h-screen flex items-center justify-center p-4 text-slate-900 dark:text-slate-100">
        <AutoMechanicLoader
          showLogo
          label="Loading workspace…"
          sublabel="Syncing live fleet data"
        />
      </div>
    );
  }

  const accountDisplayName =
    user.displayName?.trim() ||
    (user.email ? user.email.split('@')[0] : 'User');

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

  const renderSidebarLinks = () => (
    <nav className="flex-1 px-3 py-4 space-y-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = page === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => navigate(item.id)}
            onMouseEnter={() => preloadPage(item.id)}
            onFocus={() => preloadPage(item.id)}
            onTouchStart={() => preloadPage(item.id)}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition-all duration-200 whitespace-nowrap ${
              active
                ? 'glass-btn-accent text-[#0c1206]'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              {item.logoVariant ? (
                <ModuleLogo variant={item.logoVariant} size="xs" active={active} />
              ) : (
                <Icon className="h-4 w-4 shrink-0" />
              )}
              <span>{item.label}</span>
            </span>
            {item.id === 'due' && pendingDueTotal > 0 && (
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
            onClick={() => navigate('home')}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <img
              src="/logo.png"
              alt="Aupna Auto"
              className="h-8 w-8 rounded-lg object-contain shrink-0"
            />
            <div className="min-w-0 leading-tight">
              <span className="block font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                Aupna Auto
              </span>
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
        className={`fixed inset-0 z-40 lg:hidden bg-slate-950/60 backdrop-blur-[3px] transition-opacity duration-200 ease-out ${
          mobileNavOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget) setMobileNavOpen(false);
        }}
      >
        <aside
          className={`glass-panel w-64 h-full rounded-none border-y-0 border-l-0 flex flex-col transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200/70 dark:border-slate-800/80">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/logo.png"
                alt="Aupna Auto"
                className="h-8 w-8 rounded-lg object-contain shrink-0"
              />
              <div className="min-w-0 leading-tight">
                <span className="block font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  Aupna Auto
                </span>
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
          {renderSidebarLinks()}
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
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                isAdmin
                  ? 'border border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'border border-lime-500/35 bg-lime-500/12 text-slate-800 dark:text-lime-200 hover:bg-lime-500/20'
              }`}
            >
              {isAdmin ? (
                <>
                  <UserCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Admin</span>
                </>
              ) : (
                <>
                  <User className="h-3.5 w-3.5 text-lime-700 dark:text-lime-300 shrink-0" />
                  <span className="max-w-[120px] sm:max-w-[180px] truncate">
                    {accountDisplayName}
                  </span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Viewport Container */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto p-4 sm:p-6 overflow-x-clip">
          <div key={page} className="view-enter">
          {page === 'home' && (
            <DashboardView
              state={state}
              currentYm={ym}
              canQuickEntry={canQuickEntry}
              onNavigate={navigate}
              onPrefetchPage={preloadPage}
            />
          )}

          {page !== 'home' && (
            <Suspense
              fallback={
                <div className="flex min-h-[260px] items-center justify-center">
                  <AutoMechanicLoader
                    compact
                    label={`Loading ${PAGE_TITLES[page]}…`}
                  />
                </div>
              }
            >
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
                  onOpenMonth={(targetYm) => {
                    setYm(targetYm);
                    setPage('inc');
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
            </Suspense>
          )}

          {page === 'users' && isAdmin && (
            <Suspense
              fallback={
                <div className="flex min-h-[260px] items-center justify-center">
                  <AutoMechanicLoader
                    compact
                    label="Loading Users…"
                  />
                </div>
              }
            >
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
            </Suspense>
          )}

          {page === 'admin' && isAdmin && (
            <Suspense
              fallback={
                <div className="flex min-h-[260px] items-center justify-center">
                  <AutoMechanicLoader
                    compact
                    label="Loading Admin Panel…"
                  />
                </div>
              }
            >
              <AdminView
                state={state}
                onUpdateTarget={(nextTarget, effectiveYm) => {
                  const cleanYm = /^\d{4}-\d{2}$/.test(effectiveYm)
                    ? effectiveYm
                    : new Date().toISOString().slice(0, 7);
                  const nextHistory = { ...targetHistory };
                  const hasEarlierMilestone = Object.keys(nextHistory).some((k) => k < cleanYm);
                  if (!hasEarlierMilestone && !nextHistory['2000-01'] && cleanYm > '2000-01') {
                    nextHistory['2000-01'] = target;
                  }
                  nextHistory[cleanYm] = nextTarget;
                  const currentYmNow = new Date().toISOString().slice(0, 7);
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
                  const currentYmNow = new Date().toISOString().slice(0, 7);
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
                onExchangeVehicle={(oldName, newName, newDailyAmount) =>
                  runCloudWrite(() =>
                    exchangeVehicleCloud(oldName, newName, newDailyAmount, state)
                  )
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
            </Suspense>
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
        onToggleTheme={() =>
          setUiSettings((prev) => ({
            ...prev,
            theme: prev.theme === 'dark' ? 'light' : 'dark',
          }))
        }
        onChangeFontSize={(fs) =>
          setUiSettings((prev) => ({ ...prev, fs }))
        }
        onOpenLogin={() => setLoginOpen(true)}
        onLogout={handleSignOut}
        onNavigate={navigate}
      />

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
