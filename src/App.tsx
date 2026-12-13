import { useEffect, useState } from 'react';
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
} from 'lucide-react';
import type {
  AppState,
  DueEntry,
  MaintenanceEntry,
  PageView,
  QuickEntryConfig,
  Vehicle,
  VehicleDocRecord,
} from './types/fleet';
import {
  ikey,
  loadInitialState,
  saveState,
} from './data/seed';
import { DashboardView } from './components/DashboardView';
import { QuickEntryView } from './components/QuickEntryView';
import { IncomeView } from './components/IncomeView';
import { RevenueView } from './components/RevenueView';
import { MaintenanceView } from './components/MaintenanceView';
import { DueListView } from './components/DueListView';
import { VehicleDocumentsPanel } from './components/VehicleDocumentsPanel';
import { AdminView } from './components/AdminView';
import { LoginModal } from './components/LoginModal';
import { SettingsModal } from './components/SettingsModal';
import { ConfirmDialog, NoticeDialog } from './components/Modal';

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

export default function App() {
  const [state, setState] = useState<AppState>(() => loadInitialState());
  const [page, setPage] = useState<PageView>('home');
  const [isAdmin, setIsAdmin] = useState(false);
  const [ym, setYm] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [fiscalYear, setFiscalYear] = useState<number>(() => new Date().getFullYear());
  const [activeDriver, setActiveDriver] = useState<string>(() => {
    const initial = loadInitialState();
    return Object.keys(initial.dr)[0] || 'SONJOY';
  });

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    action: () => void;
  } | null>(null);

  // Sync theme & font size onto document root
  useEffect(() => {
    const root = document.documentElement;
    if (state.set.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.fontSize = `${state.set.fs}px`;
  }, [state.set.theme, state.set.fs]);

  const updateState = (updater: (prev: AppState) => AppState) => {
    setState((prev) => {
      const next = updater(prev);
      saveState(next);
      return next;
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
  };

  const handleQuickSubmit = (dateStr: string, vehicle: string, amount: number): boolean => {
    const targetYm = dateStr.slice(0, 7);
    const dayNum = Number(dateStr.slice(8, 10));
    const key = ikey(dayNum, vehicle);
    const existing = state.inc[targetYm]?.[key];
    if (existing != null && !isAdmin) {
      return false;
    }
    updateState((prev) => ({
      ...prev,
      inc: {
        ...prev.inc,
        [targetYm]: {
          ...(prev.inc[targetYm] || {}),
          [key]: amount,
        },
      },
    }));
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
    updateState((prev) => {
      const monthObj = { ...(prev.inc[targetYm] || {}) };
      const key = ikey(day, vehicle);
      if (amount === null || Number.isNaN(amount)) {
        delete monthObj[key];
      } else {
        monthObj[key] = amount;
      }
      return {
        ...prev,
        inc: {
          ...prev.inc,
          [targetYm]: monthObj,
        },
      };
    });
  };

  const handleSetDayEntries = (
    targetYm: string,
    day: number,
    updates: Record<string, number | null>
  ) => {
    updateState((prev) => {
      const monthObj = { ...(prev.inc[targetYm] || {}) };
      Object.entries(updates).forEach(([vehName, amount]) => {
        const key = ikey(day, vehName);
        if (amount === null || Number.isNaN(amount)) {
          delete monthObj[key];
        } else {
          monthObj[key] = amount;
        }
      });
      return {
        ...prev,
        inc: {
          ...prev.inc,
          [targetYm]: monthObj,
        },
      };
    });
  };

  const handleAddMaintenance = (entry: MaintenanceEntry) => {
    updateState((prev) => ({ ...prev, mt: [...prev.mt, entry] }));
  };

  const handleUpdateMaintenance = (index: number, entry: MaintenanceEntry) => {
    updateState((prev) => {
      const next = [...prev.mt];
      next[index] = entry;
      return { ...prev, mt: next };
    });
  };

  const handleDeleteMaintenance = (index: number) => {
    updateState((prev) => ({
      ...prev,
      mt: prev.mt.filter((_, idx) => idx !== index),
    }));
  };

  const handleAddDueEntry = (driver: string, entry: DueEntry) => {
    updateState((prev) => ({
      ...prev,
      dr: {
        ...prev.dr,
        [driver]: [...(prev.dr[driver] || []), entry],
      },
    }));
  };

  const handleApproveDueEntry = (driver: string, index: number) => {
    updateState((prev) => {
      const list = [...(prev.dr[driver] || [])];
      if (list[index]) {
        list[index] = { ...list[index], ok: true };
      }
      return { ...prev, dr: { ...prev.dr, [driver]: list } };
    });
  };

  const handleDeleteDueEntry = (driver: string, index: number) => {
    updateState((prev) => ({
      ...prev,
      dr: {
        ...prev.dr,
        [driver]: (prev.dr[driver] || []).filter((_, i) => i !== index),
      },
    }));
  };

  const handleSaveDocRecord = (vehicle: string, record: VehicleDocRecord) => {
    updateState((prev) => ({
      ...prev,
      docs: {
        ...(prev.docs || {}),
        [vehicle]: record,
      },
    }));
  };

  const handleDeleteDocRecord = (vehicle: string) => {
    updateState((prev) => {
      const nextDocs = { ...(prev.docs || {}) };
      delete nextDocs[vehicle];
      return { ...prev, docs: nextDocs };
    });
  };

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
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              active
                ? 'glass-btn-blue text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="glass-canvas min-h-screen flex text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="glass-panel hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-y-0 border-l-0 rounded-none z-20">
        <div className="h-14 flex items-center px-5 border-b border-slate-200/70 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap"
          >
            Vehicle Accounts
          </button>
        </div>
        {renderSidebarLinks()}
        <div className="p-4 border-t border-slate-200/70 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
          {isAdmin ? 'Admin session active' : 'Standard operator view'}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-slate-950/60 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <aside className="glass-panel w-64 h-full rounded-none border-y-0 border-l-0 flex flex-col">
            <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200/70 dark:border-slate-800/80">
              <span className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Vehicle Accounts
              </span>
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
      )}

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
            <h1 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {PAGE_TITLES[page]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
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
              onClick={() => (isAdmin ? setSettingsOpen(true) : setLoginOpen(true))}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                isAdmin
                  ? 'border border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'glass-btn-blue text-white'
              }`}
            >
              {isAdmin ? (
                <>
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Admin</span>
                </>
              ) : (
                <>
                  <User className="h-3.5 w-3.5" />
                  <span>Admin Login</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Viewport Container */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto p-4 sm:p-6">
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
              onApproveEntry={handleApproveDueEntry}
              onDeleteEntry={handleDeleteDueEntry}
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
              onUpdateTarget={(target) => updateState((prev) => ({ ...prev, target }))}
              onAddVehicle={(v: Vehicle) =>
                updateState((prev) => ({ ...prev, veh: [...prev.veh, v] }))
              }
              onUpdateVehicleAmount={(index, amount) =>
                updateState((prev) => {
                  const next = [...prev.veh];
                  if (next[index]) next[index] = { ...next[index], e: amount };
                  return { ...prev, veh: next };
                })
              }
              onToggleVehicleActive={(index) =>
                updateState((prev) => {
                  const next = [...prev.veh];
                  if (next[index]) {
                    const currentlyActive = next[index].active !== false;
                    next[index] = { ...next[index], active: !currentlyActive };
                  }
                  return { ...prev, veh: next };
                })
              }
              onDeleteVehicle={(index) =>
                updateState((prev) => ({
                  ...prev,
                  veh: prev.veh.filter((_, i) => i !== index),
                }))
              }
              onDeleteDocRecord={handleDeleteDocRecord}
              onAddDriver={(name) =>
                updateState((prev) => ({
                  ...prev,
                  dr: { ...prev.dr, [name]: [] },
                }))
              }
              onUpdateQuickEntry={(qf: QuickEntryConfig) =>
                updateState((prev) => ({ ...prev, qf }))
              }
              onImportState={(nextState) => {
                saveState(nextState);
                setState(nextState);
              }}
              onConfirm={(message, action) => setConfirmState({ message, action })}
              onNotice={setNoticeMsg}
            />
          )}
        </main>
      </div>

      {/* Dialogs */}
      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={() => {
          setIsAdmin(true);
          setLoginOpen(false);
        }}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={state.set}
        isAdmin={isAdmin}
        onToggleTheme={() =>
          updateState((prev) => ({
            ...prev,
            set: {
              ...prev.set,
              theme: prev.set.theme === 'dark' ? 'light' : 'dark',
            },
          }))
        }
        onChangeFontSize={(fs) =>
          updateState((prev) => ({
            ...prev,
            set: { ...prev.set, fs },
          }))
        }
        onOpenLogin={() => setLoginOpen(true)}
        onLogout={() => {
          setIsAdmin(false);
          if (page === 'admin') setPage('home');
        }}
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
    </div>
  );
}
