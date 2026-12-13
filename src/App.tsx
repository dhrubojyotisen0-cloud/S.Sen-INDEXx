import { useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  LayoutDashboard,
  Zap,
  Wallet,
  TrendingUp,
  Wrench,
  Receipt,
  ShieldCheck,
  Menu,
  X,
  SlidersHorizontal,
  UserCheck,
  User,
  Car,
  Loader2,
} from 'lucide-react';
import type {
  AppSettings,
  AppState,
  DueEntry,
  MaintenanceEntry,
  PageView,
  QuickEntryConfig,
  Vehicle,
  VehicleDocRecord,
} from './types/fleet';
import {
  createSeedState,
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
  registerDuePersonCloud,
  renameDriverCloud,
  saveDayIncomeEntriesCloud,
  saveIncomeCellCloud,
  saveVehicleDocCloud,
  subscribeFleetWorkspace,
  updateDueEntryCloud,
  updateFleetConfigCloud,
  updateMaintenanceCloud,
} from './services/fleetFirestore';
import { DashboardView } from './components/DashboardView';
import { QuickEntryView } from './components/QuickEntryView';
import { IncomeView } from './components/IncomeView';
import { RevenueView } from './components/RevenueView';
import { MaintenanceView } from './components/MaintenanceView';
import { DueListView, type DuePersonRegistrationInput } from './components/DueListView';
import { VehicleDocumentsPanel } from './components/VehicleDocumentsPanel';
import { AdminView } from './components/AdminView';
import { LoginModal } from './components/LoginModal';
import { SettingsModal } from './components/SettingsModal';
import { ConfirmDialog, NoticeDialog } from './components/Modal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const SETTINGS_STORAGE_KEY = 'va_ui_settings';

const PAGE_TITLES: Record<PageView, string> = {
  home: 'Dashboard',
  quick: 'Quick Entry',
  inc: 'Income',
  rev: 'Revenue',
  mt: 'Maintenance',
  due: 'Due List',
  docs: 'mParivahan',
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
  const [veh, setVeh] = useState<Vehicle[]>(seedDefaults.veh);
  const [qf, setQf] = useState<QuickEntryConfig>(
    seedDefaults.qf || { v: ['4532', '8087', '9996', 'Rohit'], a: [200, 380, 400, 450] }
  );
  const [drList, setDrList] = useState<string[]>(['SONJOY', 'ARUN']);
  const [inc, setInc] = useState<Record<string, Record<string, number>>>({});
  const [mt, setMt] = useState<MaintenanceEntry[]>([]);
  const [dueMap, setDueMap] = useState<Record<string, DueEntry[]>>({});
  const [docs, setDocs] = useState<Record<string, VehicleDocRecord>>({});

  const [page, setPage] = useState<PageView>('home');
  const [ym, setYm] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [fiscalYear, setFiscalYear] = useState<number>(() => new Date().getFullYear());
  const [activeDriver, setActiveDriver] = useState<string>('SONJOY');

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    action: () => void;
  } | null>(null);

  const joinedUidRef = useRef<string | null>(null);

  if (syncError) {
    throw syncError;
  }

  const isAdmin = isVerifiedAdminUser(user);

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

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        joinedUidRef.current = null;
        setCloudReady(false);
        if (page === 'admin') setPage('home');
      }
    });
    return unsub;
  }, [page]);

  // Bootstrap membership and attach live Firestore listeners once signed in
  const uid = user?.uid || null;
  const emailVerified = Boolean(user?.emailVerified);

  useEffect(() => {
    if (!authReady || !uid || !user) return;
    if (!emailVerified) {
      setAuthMsg('Please verify your Google account email to sync with the database.');
      return;
    }

    let cancelled = false;
    let unsubSync: (() => void) | null = null;

    const connect = async () => {
      try {
        if (joinedUidRef.current !== uid) {
          const localBootstrap = loadInitialState();
          await ensureWorkspaceAndJoin(user, localBootstrap);
          joinedUidRef.current = uid;
        }
        if (cancelled) return;

        unsubSync = subscribeFleetWorkspace({
          onConfig: (cfg) => {
            setTarget(cfg.target);
            setVeh(cfg.veh);
            setDrList(cfg.drList);
            setQf(cfg.qf);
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
      if (unsubSync) unsubSync();
    };
  }, [authReady, uid, emailVerified, user]);

  // Build combined AppState view for all existing UI components
  const state: AppState = useMemo(() => {
    const mergedDr: Record<string, DueEntry[]> = {};
    const allDriverNames = Array.from(new Set([...drList, ...Object.keys(dueMap)]));
    allDriverNames.forEach((name) => {
      mergedDr[name] = dueMap[name] || [];
    });

    return {
      target,
      veh,
      inc,
      mt,
      dr: mergedDr,
      docs,
      qf,
      set: uiSettings,
    };
  }, [target, veh, inc, mt, drList, dueMap, docs, qf, uiSettings]);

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
      await signOut(auth);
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

  const navigate = (nextPage: PageView, options?: { ym?: string }) => {
    if (options?.ym) setYm(options.ym);
    if (nextPage === 'admin' && !isAdmin) {
      setLoginOpen(true);
      return;
    }
    setPage(nextPage);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickSubmit = (dateStr: string, vehicle: string, amount: number): boolean => {
    const targetYm = dateStr.slice(0, 7);
    const dayNum = Number(dateStr.slice(8, 10));
    const key = ikey(dayNum, vehicle);
    const existing = state.inc[targetYm]?.[key];
    if (existing != null && !isAdmin) {
      return false;
    }
    runCloudWrite(() =>
      saveIncomeCellCloud(targetYm, dayNum, vehicle, amount, state.inc[targetYm])
    );
    setYm(targetYm);
    setPage('inc');
    return true;
  };

  const handleSetIncomeEntry = (
    targetYm: string,
    day: number,
    vehicle: string,
    amount: number | null
  ) => {
    runCloudWrite(() =>
      saveIncomeCellCloud(targetYm, day, vehicle, amount, state.inc[targetYm])
    );
  };

  const handleSetDayEntries = (
    targetYm: string,
    day: number,
    updates: Record<string, number | null>
  ) => {
    runCloudWrite(() => saveDayIncomeEntriesCloud(targetYm, day, updates));
  };

  const handleAddMaintenance = (entry: MaintenanceEntry) => {
    runCloudWrite(() => addMaintenanceCloud(entry));
  };

  const handleUpdateMaintenance = (index: number, entry: MaintenanceEntry) => {
    const id = state.mt[index]?.id;
    if (!id) {
      setNoticeMsg('Unable to locate maintenance record ID.');
      return;
    }
    runCloudWrite(() => updateMaintenanceCloud(id, entry));
  };

  const handleDeleteMaintenance = (index: number) => {
    const id = state.mt[index]?.id;
    if (!id) return;
    runCloudWrite(() => deleteMaintenanceCloud(id));
  };

  const handleAddDueEntry = (driver: string, entry: DueEntry) => {
    runCloudWrite(() => addDueEntryCloud(driver, entry, isAdmin));
  };

  const handleApproveDueEntry = (driver: string, index: number) => {
    const id = state.dr[driver]?.[index]?.id;
    if (!id) return;
    runCloudWrite(() => approveDueEntryCloud(id));
  };

  const handleDeleteDueEntry = (driver: string, index: number) => {
    const id = state.dr[driver]?.[index]?.id;
    if (!id) return;
    runCloudWrite(() => deleteDueEntryCloud(id));
  };

  const handleSaveDocRecord = (vehicleKey: string, record: VehicleDocRecord) => {
    runCloudWrite(() => saveVehicleDocCloud(vehicleKey, record));
  };

  const handleDeleteDocRecord = (vehicleKey: string) => {
    runCloudWrite(() => deleteVehicleDocCloud(vehicleKey));
  };

  // Auth loading / Google Sign-In Gate
  if (!authReady) {
    return (
      <div className="glass-canvas min-h-screen flex items-center justify-center p-4 text-slate-900 dark:text-slate-100">
        <div className="glass-panel rounded-2xl px-6 py-5 flex items-center gap-3">
          <Loader2 className="h-5 w-5 animate-spin text-lime-500" />
          <span className="text-sm font-medium">Loading Aupna Auto…</span>
        </div>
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

          <button
            type="button"
            disabled={authLoading}
            onClick={handleGoogleSignIn}
            className="glass-btn-accent inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-[#0c1206] disabled:opacity-60"
          >
            {authLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Signing in…</span>
              </>
            ) : (
              <span>Continue with Google</span>
            )}
          </button>

          <PWAInstallButton variant="full" />
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  if (!cloudReady) {
    return (
      <div className="glass-canvas min-h-screen flex items-center justify-center p-4 text-slate-900 dark:text-slate-100">
        <div className="glass-panel rounded-2xl px-6 py-5 flex items-center gap-3">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
          <span className="text-sm font-medium">Syncing live fleet database…</span>
        </div>
      </div>
    );
  }

  const accountDisplayName =
    user.displayName?.trim() ||
    (user.email ? user.email.split('@')[0] : 'User');

  const navItems: { id: PageView; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'home', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'quick', label: 'Quick Entry', icon: Zap },
    { id: 'inc', label: 'Income', icon: Wallet },
    { id: 'rev', label: 'Revenue', icon: TrendingUp },
    { id: 'mt', label: 'Maintenance', icon: Wrench },
    { id: 'due', label: 'Due List', icon: Receipt },
    { id: 'docs', label: 'mParivahan', icon: Car },
    ...(isAdmin ? [{ id: 'admin' as const, label: 'Admin Panel', icon: ShieldCheck }] : []),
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
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition-all duration-200 whitespace-nowrap ${
              active
                ? 'glass-btn-accent text-[#0c1206]'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon className="h-4 w-4 shrink-0" />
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
          {isAdmin ? 'Admin session active' : 'Live operator sync'}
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
              onNavigate={navigate}
            />
          )}

          {page === 'quick' && (
            <QuickEntryView
              state={state}
              isAdmin={isAdmin}
              onSubmitEntry={handleQuickSubmit}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'inc' && (
            <IncomeView
              state={state}
              ym={ym}
              isAdmin={isAdmin}
              onChangeYm={setYm}
              onSetEntry={handleSetIncomeEntry}
              onSetDayEntries={handleSetDayEntries}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'rev' && (
            <RevenueView
              state={state}
              year={fiscalYear}
              onChangeYear={setFiscalYear}
              onOpenMonth={(targetYm) => {
                setYm(targetYm);
                setPage('inc');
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
              onSelectDriver={setActiveDriver}
              onAddEntry={handleAddDueEntry}
              onUpdateEntry={(id, driver, entry) =>
                runCloudWrite(() => updateDueEntryCloud(id, driver, entry))
              }
              onApproveEntry={handleApproveDueEntry}
              onApproveAllForDriver={(driver) =>
                runCloudWrite(() => approveAllDueForDriverCloud(state.dr[driver] || []))
              }
              onDeleteEntry={handleDeleteDueEntry}
              onRegisterPerson={(input: DuePersonRegistrationInput) =>
                runCloudWrite(() =>
                  registerDuePersonCloud({
                    ...input,
                    currentState: state,
                  })
                )
              }
              onRenamePerson={(oldName, newName) =>
                runCloudWrite(() => renameDriverCloud(oldName, newName, state))
              }
              onDeletePerson={(name) =>
                runCloudWrite(() => deleteDriverCloud(name, state))
              }
              onConfirm={(message, action) => setConfirmState({ message, action })}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'docs' && (
            <VehicleDocumentsPanel
              state={state}
              onSaveDocRecord={handleSaveDocRecord}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'admin' && isAdmin && (
            <AdminView
              state={state}
              onUpdateTarget={(nextTarget) =>
                runCloudWrite(() => updateFleetConfigCloud({ target: nextTarget }))
              }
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
        isAdmin={isAdmin}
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
