import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  LayoutDashboard,
  Menu,
  X,
  UserCheck,
  User,
  Users,
  ShieldCheck,
  Lock,
  MapPin,
  EyeOff,
} from 'lucide-react';
import { SteeringWheelIcon } from './components/SteeringWheelIcon';
import type {
  AccountApprovalStatus,
  ActivityCategory,
  AppSettings,
  AppState,
  BackupTrigger,
  DueEntry,
  FleetBackupMeta,
  FleetBackupSnapshot,
  FleetMemberRecord,
  FleetNotificationKind,
  FleetNotificationRecord,
  MaintenanceEntry,
  OfflineOutboxItem,
  PageView,
  VehicleLogRecord,
  PendingAdminChange,
  PendingIncomeSubmission,
  QuickEntryConfig,
  UserRole,
  Vehicle,
  VehicleDocRecord,
  ViewerBannerConfig,
} from './types/fleet';
import {
  createSeedState,
  formatCurrency,
  getLocalYm,
  getTargetForMonth,
  loadInitialState,
} from './data/seed';
import {
  ADMIN_EMAIL,
  auth,
  getAuthMethod,
  googleProvider,
  isVerifiedAccount,
  isVerifiedAdminUser,
} from './firebase';
import {
  addDueEntryCloud,
  addMaintenanceCloud,
  approveAllDueForDriverCloud,
  approveDueEntryCloud,
  approvePendingIncomeCloud,
  checkIncomeCellHasExistingEntryCloud,
  clearIncomeMonthCloud,
  createCloudBackupSnapshot,
  deleteCloudBackupSnapshot,
  deleteDriverCloud,
  deleteDueEntryCloud,
  deleteFleetMemberCloud,
  deleteMaintenanceCloud,
  deleteVehicleCloud,
  deleteVehicleDocCloud,
  ensureWorkspaceAndJoin,
  exchangeVehicleCloud,
  makeInvertedDocId,
  makeSafeDocId,
  onboardVehicleCloud,
  publishFleetNotificationCloud,
  recordMemberActivityCloud,
  registerDuePersonCloud,
  registerViewerVehicleOnceCloud,
  rejectPendingIncomeCloud,
  renameDriverCloud,
  resolvePendingAdminChangeCloud,
  restoreBackupToCloud,
  saveDayIncomeEntriesCloud,
  saveIncomeCellCloud,
  saveOnboardingProfileCloud,
  saveVehicleDocCloud,
  saveVehicleLogCloud,
  saveVehicleTrackingCloud,
  makeVehicleLogKey,
  submitPendingAdminChangeCloud,
  submitPendingIncomeCloud,
  subscribeCloudBackups,
  subscribeCurrentMemberAccess,
  subscribeFleetMembersCloud,
  subscribeFleetNotificationsCloud,
  subscribeFleetWorkspace,
  subscribePendingAdminChangesCloud,
  subscribePendingIncomeCloud,
  subscribeVehicleLogsCloud,
  updateAutoBackupConfigCloud,
  updateDueEntryCloud,
  updateFleetConfigCloud,
  updateFleetMemberAdminAccessCloud,
  updateFleetMemberApprovalStatusCloud,
  updateFleetMemberRoleCloud,
  updateMaintenanceCloud,
  updateMemberBannerSettingsCloud,
  clearDocImageSessionCache,
  deletePushSubscriptionCloud,
  disablePushSubscriptionCloud,
  listPushSubscriptionsCloud,
  upsertPushSubscriptionCloud,
} from './services/fleetFirestore';
import {
  clearSheetsAccessToken,
  tryAutoAppendIncomeToSheet,
} from './services/googleSheetsBackup';
import {
  buildBackupSnapshot,
  computeBackupHealthStatus,
  deleteLocalSnapshot,
  getLatest2AmIstSlot,
  getNext2AmIstInfo,
  loadLocalAutoBackup2Am,
  loadLocalSnapshots,
  mergeCloudAndLocalSnapshots,
  saveLocalAutoBackup2Am,
  saveLocalSnapshot,
  touchLocalUpdatedAt,
} from './services/backupManager';
import {
  appendOfflineOutboxItem,
  clearCachedUserProfile,
  clearFullWorkspaceCache,
  isLikelyNetworkOfflineError,
  loadCachedUserProfile,
  loadFullWorkspaceCache,
  loadOfflineOutbox,
  removeOfflineOutboxItem,
  saveCachedUserProfile,
  saveFullWorkspaceCache,
  saveOfflineOutbox,
  type CachedUserProfile,
} from './services/offlineOutbox';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { DashboardView } from './components/DashboardView';
import { QuickEntryView } from './components/QuickEntryView';
import { IncomeView } from './components/IncomeView';
import { RevenueView } from './components/RevenueView';
import { MaintenanceView } from './components/MaintenanceView';
import { DueListView, type DuePersonRegistrationInput } from './components/DueListView';
import { VehicleDocumentsPanel } from './components/VehicleDocumentsPanel';
import { LiveTrackingView } from './components/LiveTrackingView';
import { VehicleView } from './components/VehicleView';
import { UsersView } from './components/UsersView';
import { AdminView } from './components/AdminView';
import { AdminLockGate } from './components/AdminLockGate';
import { PendingAdminChangesPanel } from './components/PendingAdminChangesPanel';
import { LoginModal } from './components/LoginModal';
import { SettingsModal } from './components/SettingsModal';
import { BackupManagerPanel } from './components/BackupManagerPanel';
import { ConfirmDialog, Modal, NoticeDialog } from './components/Modal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ModuleLogo, type ModuleLogoVariant } from './components/ModuleLogo';
import { ApnaAutoLogo, ApnaAutoWordmark } from './components/ApnaAutoBrand';
import { AppBootLoader } from './components/AppBootLoader';
import { FIRST_SPLASH_STORAGE_KEY, FirstOpenSplash } from './components/FirstOpenSplash';
import { OnboardingAuthFlow } from './components/OnboardingAuthFlow';
import { AccessGateScreen } from './components/AccessGateScreen';
import { NotificationCenter } from './components/NotificationCenter';
import { SectionErrorBoundary } from './components/SectionErrorBoundary';
import { createIdempotencyKey } from './utils/idempotency';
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
import {
  runPageNavigationTransition,
  type PageTransitionOrigin,
} from './utils/pageTransition';
import { useRubberBandScroll } from './utils/useRubberBandScroll';
import {
  loadUiTapSoundEnabled,
  playUiTapSound,
  saveUiTapSoundEnabled,
} from './utils/uiSound';
import {
  computePushSubId,
  detectDevicePlatformLabel,
  ensureBrowserPushSubscription,
  fetchPushConfig,
  getActiveBrowserPushEndpoint,
  getNotificationPermission,
  hasDispatchedNotifId,
  isEmbeddedOrPreviewEnvironment,
  isIOSDevice,
  isPushSupported,
  isStandalonePWA,
  isWebPushAvailable,
  loadDeviceNotificationPrefs,
  markDailyReminderSent,
  markDispatchedNotifId,
  playNotificationChime,
  requestPhoneNotificationPermission,
  saveDeviceNotificationPrefs,
  sendBackgroundWebPush,
  shouldSendDailyReminder,
  showDeviceNotification,
  type DeviceNotificationPrefs,
} from './services/deviceNotifications';

const SETTINGS_STORAGE_KEY = 'va_ui_settings';
const PRIVACY_MODE_STORAGE_KEY = 'va_privacy_mode_v1';
const LAST_ACCOUNT_ROLE_KEY = 'va_last_account_role_v1';
const ACTIVE_ACCOUNT_SNAPSHOT_KEY = 'va_active_account_snapshot_v1';

function isValidUserRole(val: unknown): val is UserRole {
  return val === 'owner' || val === 'manager' || val === 'viewer';
}

function loadLastAccountRole(): UserRole | null {
  try {
    const raw = localStorage.getItem(LAST_ACCOUNT_ROLE_KEY);
    return isValidUserRole(raw) ? raw : null;
  } catch {
    return null;
  }
}

function saveLastAccountRole(role: UserRole | null): void {
  try {
    if (role) {
      localStorage.setItem(LAST_ACCOUNT_ROLE_KEY, role);
    } else {
      localStorage.removeItem(LAST_ACCOUNT_ROLE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}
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
  return 'Apna360';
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
  vehicle: 'Vehicle',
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
  const [vehicleLogs, setVehicleLogs] = useState<Record<string, VehicleLogRecord>>({});
  const [memberRole, setMemberRole] = useState<UserRole>('viewer');
  const [memberAdminPanelAllowed, setMemberAdminPanelAllowed] = useState<boolean>(true);
  const [memberApprovalStatus, setMemberApprovalStatus] = useState<AccountApprovalStatus>('approved');
  const [memberApprovalRequestedAtMs, setMemberApprovalRequestedAtMs] = useState<number | null>(null);
  const [memberAccessResolved, setMemberAccessResolved] = useState<boolean>(false);
  const [memberDocExists, setMemberDocExists] = useState<boolean>(true);
  const [requestingReapproval, setRequestingReapproval] = useState<boolean>(false);
  const [memberOnboardingDone, setMemberOnboardingDone] = useState<boolean>(true);
  const [memberSavedName, setMemberSavedName] = useState<string>('');
  const [memberAssignedVehicle, setMemberAssignedVehicle] = useState<string | undefined>(undefined);
  const [memberBannerConfig, setMemberBannerConfig] = useState<ViewerBannerConfig | undefined>(undefined);
  const [members, setMembers] = useState<FleetMemberRecord[]>([]);

  const [page, setPage] = useState<PageView>(() => loadInitialPage());
  const [ym, setYm] = useState<string>(() => loadInitialYm());
  const [fiscalYear, setFiscalYear] = useState<number>(() => loadInitialFiscalYear());
  const [activeDriver, setActiveDriver] = useState<string>(() => loadInitialDriver());

  const isOnline = useOnlineStatus();
  const [cachedProfile, setCachedProfile] = useState<CachedUserProfile | null>(() =>
    loadCachedUserProfile()
  );
  const [privacyMode, setPrivacyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PRIVACY_MODE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [lastAccountRole, setLastAccountRole] = useState<UserRole | null>(() =>
    loadLastAccountRole()
  );
  const [backupModalOpen, setBackupModalOpen] = useState(false);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [pendingNavPage, setPendingNavPage] = useState<PageView | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bootDone, setBootDone] = useState(false);
  const [firstSplashDone, setFirstSplashDone] = useState(() => {
    try {
      return window.localStorage.getItem(FIRST_SPLASH_STORAGE_KEY) === '1';
    } catch {
      return true;
    }
  });
  const [cachedDisplayName, setCachedDisplayName] = useState<string>(() => loadLastUserName());
  const [tapSoundEnabled, setTapSoundEnabled] = useState<boolean>(() => loadUiTapSoundEnabled());
  const [notifications, setNotifications] = useState<FleetNotificationRecord[]>([]);
  const [pendingIncome, setPendingIncome] = useState<PendingIncomeSubmission[]>([]);
  const [pendingAdminChanges, setPendingAdminChanges] = useState<PendingAdminChange[]>([]);
  const [offlineOutbox, setOfflineOutbox] = useState<OfflineOutboxItem[]>([]);
  const [syncingOutbox, setSyncingOutbox] = useState(false);

  const [cloudBackups, setCloudBackups] = useState<FleetBackupSnapshot[]>([]);
  const [localSnapshots, setLocalSnapshots] = useState<FleetBackupSnapshot[]>(() =>
    loadLocalSnapshots()
  );
  const [backupMeta, setBackupMeta] = useState<FleetBackupMeta>(() => ({
    autoBackup2Am: loadLocalAutoBackup2Am(),
    lastBackupAt: null,
    lastBackupTrigger: null,
    lastBackupSlot: '',
    lastBackupBy: '',
    fleetUpdatedAt: null,
  }));
  const [backupBusy, setBackupBusy] = useState(false);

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
    title?: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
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
  const pendingAdminHydratedRef = useRef(false);
  const seenPendingAdminIdsRef = useRef<Set<string>>(new Set());
  const autoPromptAttemptedRef = useRef(false);
  const flushingOutboxRef = useRef(false);
  const autoBackupInFlightSlotRef = useRef<string | null>(null);
  const mainRubberRef = useRef<HTMLElement | null>(null);
  useRubberBandScroll(mainRubberRef);
  const desktopNavRef = useRef<HTMLElement | null>(null);
  const mobileNavListRef = useRef<HTMLElement | null>(null);
  const navSlideTimerRef = useRef<number | null>(null);
  const sessionStartRef = useRef<number>(Date.now());

  if (syncError) {
    throw syncError;
  }

  const offlineBypassSession = !user && !isOnline && Boolean(cachedProfile);
  const effectiveUid = user?.uid || (offlineBypassSession ? cachedProfile?.uid || null : null);

  const isSuperAdmin = user
    ? isVerifiedAdminUser(user)
    : offlineBypassSession
    ? (cachedProfile?.email || '').toLowerCase() === ADMIN_EMAIL
    : false;
  const effectiveApprovalStatus: AccountApprovalStatus = isSuperAdmin
    ? 'approved'
    : user
      ? memberApprovalStatus
      : offlineBypassSession
        ? cachedProfile?.approvalStatus || 'approved'
        : 'approved';
  const effectiveApprovalRequestedAtMs = user
    ? memberApprovalRequestedAtMs
    : offlineBypassSession
      ? cachedProfile?.approvalRequestedAtMs || null
      : null;
  const realRole: UserRole = user
    ? isSuperAdmin
      ? 'owner'
      : memberRole
    : offlineBypassSession
    ? cachedProfile?.role || 'viewer'
    : 'viewer';
  const userRole = realRole;
  const isOwnerRole = realRole === 'owner' && !isSuperAdmin;
  const effectiveAdminPanelAllowed = user
    ? isSuperAdmin || memberAdminPanelAllowed
    : offlineBypassSession
    ? isSuperAdmin || cachedProfile?.adminPanelAllowed !== false
    : false;
  const isOwnerAdminAllowed = isSuperAdmin || (isOwnerRole && effectiveAdminPanelAllowed);
  const realIsAdmin = isOwnerAdminAllowed;
  const isManager = realRole === 'manager';
  const isViewer = realRole === 'viewer';
  const isAdmin = realIsAdmin && !privacyMode;
  const canManageUsers = isSuperAdmin && !privacyMode;
  const canManageOps = (isOwnerAdminAllowed || isOwnerRole || isManager) && !privacyMode;
  const canAccessAdminPanel = isOwnerAdminAllowed && !privacyMode;
  const canQuickEntry = isSuperAdmin || isOwnerRole || isManager;
  const canEditDocs = canManageOps;
  const isAdminCardLocked = isViewer || isManager || (isOwnerRole && !effectiveAdminPanelAllowed);
  const ADMIN_IDLE_TIMEOUT_MS = 30_000;
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const adminGraceUntilRef = useRef<number>(0);
  const adminGraceTimerRef = useRef<number | null>(null);
  const lastAdminActivityRef = useRef<number>(0);
  const wasOnAdminRef = useRef(false);

  const lockAdminImmediately = useCallback(() => {
    if (adminGraceTimerRef.current !== null) {
      window.clearTimeout(adminGraceTimerRef.current);
      adminGraceTimerRef.current = null;
    }
    adminGraceUntilRef.current = 0;
    lastAdminActivityRef.current = 0;
    setAdminUnlocked(false);
  }, []);

  const handleUnlockAdmin = useCallback(() => {
    if (adminGraceTimerRef.current !== null) {
      window.clearTimeout(adminGraceTimerRef.current);
      adminGraceTimerRef.current = null;
    }
    const now = Date.now();
    wasOnAdminRef.current = true;
    lastAdminActivityRef.current = now;
    adminGraceUntilRef.current = now + ADMIN_IDLE_TIMEOUT_MS;
    setAdminUnlocked(true);
  }, []);

  const togglePrivacyMode = () => {
    setPrivacyMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(PRIVACY_MODE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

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
          (nextUser.email ? nextUser.email.split('@')[0] : 'Apna360');
        setCachedDisplayName(name);
        try {
          localStorage.setItem(LAST_USER_NAME_KEY, name);
        } catch {
          // Ignore storage write errors
        }
      } else {
        joinedUidRef.current = null;
        setMemberRole('viewer');
        setMemberAdminPanelAllowed(true);
        setMemberApprovalStatus('approved');
        setMemberApprovalRequestedAtMs(null);
        setMemberAccessResolved(false);
        setMemberDocExists(true);
        setRequestingReapproval(false);
        setMembers([]);
        setNotifications([]);
        setPendingIncome([]);
        setCloudBackups([]);
        setVehicleLogs({});
        notifHydratedRef.current = false;
        seenStreamIdsRef.current.clear();
        autoPromptAttemptedRef.current = false;
        if (navigator.onLine) {
          setCloudReady(false);
          setBootDone(false);
        }
      }
    });
    return unsub;
  }, []);

  // Persist lightweight signed-in profile only after access status resolves so removed/pending users never cache approved access
  useEffect(() => {
    if (!user || (!isVerifiedAdminUser(user) && !memberAccessResolved)) return;
    const profile: CachedUserProfile = {
      uid: user.uid,
      email: user.email || '',
      displayName:
        user.displayName?.trim() ||
        (user.email ? user.email.split('@')[0] : 'Apna360'),
      role: isVerifiedAdminUser(user) ? 'owner' : memberRole,
      adminPanelAllowed: isVerifiedAdminUser(user) ? true : memberAdminPanelAllowed,
      approvalStatus: isVerifiedAdminUser(user) ? 'approved' : memberApprovalStatus,
      approvalRequestedAtMs:
        memberApprovalRequestedAtMs && memberApprovalRequestedAtMs > 0
          ? memberApprovalRequestedAtMs
          : undefined,
      cachedAtMs: Date.now(),
    };
    setCachedProfile(profile);
    saveCachedUserProfile(profile);
  }, [user, memberAccessResolved, memberRole, memberAdminPanelAllowed, memberApprovalStatus, memberApprovalRequestedAtMs]);

  // Load device offline outbox for the active/cached user
  useEffect(() => {
    if (!effectiveUid) {
      setOfflineOutbox([]);
      return;
    }
    setOfflineOutbox(loadOfflineOutbox(effectiveUid));
  }, [effectiveUid]);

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

  // Redirect away from admin-only, restricted viewer, or quick-entry views if user lacks access or turns on Privacy Mode
  useEffect(() => {
    if (!authReady) return;
    if ((!effectiveUid || (cloudReady && !canManageUsers)) && page === 'users') {
      replacePageHistory('home');
      setPage('home');
    } else if ((!effectiveUid || (cloudReady && !canAccessAdminPanel)) && page === 'admin') {
      replacePageHistory('home');
      setPage('home');
    } else if (cloudReady && !canQuickEntry && page === 'quick') {
      replacePageHistory('home');
      setPage('home');
    } else if (cloudReady && isViewer && (page === 'inc' || page === 'rev' || page === 'tracking')) {
      replacePageHistory('home');
      setPage('home');
    }
  }, [authReady, effectiveUid, cloudReady, canManageUsers, isViewer, canAccessAdminPanel, canQuickEntry, page]);

  // Keep Admin Panel unlocked for 30s of activity; auto-lock & return to Dashboard after 30s idle
  useEffect(() => {
    if (!canAccessAdminPanel || !effectiveUid) {
      wasOnAdminRef.current = false;
      lockAdminImmediately();
      return;
    }

    if (page === 'admin') {
      wasOnAdminRef.current = true;
    } else if (wasOnAdminRef.current) {
      wasOnAdminRef.current = false;
    }

    if (!adminUnlocked) {
      if (adminGraceTimerRef.current !== null) {
        window.clearTimeout(adminGraceTimerRef.current);
        adminGraceTimerRef.current = null;
      }
      return;
    }

    const expireAdminSession = () => {
      if (adminGraceTimerRef.current !== null) {
        window.clearTimeout(adminGraceTimerRef.current);
        adminGraceTimerRef.current = null;
      }
      adminGraceUntilRef.current = 0;
      lastAdminActivityRef.current = 0;
      wasOnAdminRef.current = false;
      setAdminUnlocked(false);
      if (pageRef.current === 'admin') {
        replacePageHistory('home');
        setPage('home');
      }
    };

    // Guard against throttled background timers when returning after >30s
    if (adminGraceUntilRef.current > 0 && Date.now() >= adminGraceUntilRef.current) {
      expireAdminSession();
      return;
    }

    const scheduleIdleTimer = () => {
      if (adminGraceTimerRef.current !== null) {
        window.clearTimeout(adminGraceTimerRef.current);
      }
      const now = Date.now();
      adminGraceUntilRef.current = now + ADMIN_IDLE_TIMEOUT_MS;
      lastAdminActivityRef.current = now;
      adminGraceTimerRef.current = window.setTimeout(
        expireAdminSession,
        ADMIN_IDLE_TIMEOUT_MS
      );
    };

    scheduleIdleTimer();

    const handleActivity = () => {
      if (Date.now() - lastAdminActivityRef.current < 1_000) return;
      scheduleIdleTimer();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (adminGraceUntilRef.current > 0 && Date.now() >= adminGraceUntilRef.current) {
          expireAdminSession();
        }
      }
    };

    const activityEvents: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
      'mousemove',
    ];
    activityEvents.forEach((evt) =>
      window.addEventListener(evt, handleActivity, { passive: true })
    );
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      activityEvents.forEach((evt) => window.removeEventListener(evt, handleActivity));
      document.removeEventListener('visibilitychange', handleVisibility);
      if (adminGraceTimerRef.current !== null) {
        window.clearTimeout(adminGraceTimerRef.current);
        adminGraceTimerRef.current = null;
      }
    };
  }, [page, canAccessAdminPanel, effectiveUid, adminUnlocked, lockAdminImmediately]);

  useEffect(() => {
    wasOnAdminRef.current = false;
    lockAdminImmediately();
  }, [effectiveUid, lockAdminImmediately]);

  // Remember the previously used account role whenever the active account changes
  useEffect(() => {
    if (!effectiveUid || !cloudReady) return;
    try {
      const rawPrev = localStorage.getItem(ACTIVE_ACCOUNT_SNAPSHOT_KEY);
      if (rawPrev) {
        const parsedPrev = JSON.parse(rawPrev) as { uid?: string; role?: unknown };
        if (parsedPrev?.uid && parsedPrev.uid !== effectiveUid && isValidUserRole(parsedPrev.role)) {
          setLastAccountRole(parsedPrev.role);
          saveLastAccountRole(parsedPrev.role);
        }
      }
      localStorage.setItem(
        ACTIVE_ACCOUNT_SNAPSHOT_KEY,
        JSON.stringify({ uid: effectiveUid, role: userRole })
      );
    } catch {
      // Ignore storage errors
    }
  }, [effectiveUid, cloudReady, userRole]);

  // Warm-load full workspace cache when offline so every ledger works without internet
  useEffect(() => {
    if (!effectiveUid) return;
    const shouldUseFullCache = !isOnline || !user;
    if (!shouldUseFullCache && cloudReady) return;
    const fullCache = loadFullWorkspaceCache(effectiveUid);
    if (fullCache) {
      setTarget(fullCache.target);
      setTargetHistory(fullCache.targetHistory || {});
      setVeh(fullCache.veh);
      setDrList(Object.keys(fullCache.dr || {}));
      setInc(fullCache.inc || {});
      setMt(fullCache.mt || []);
      setDueMap(fullCache.dr || {});
      setDocs(fullCache.docs || {});
      if (fullCache.qf) setQf(fullCache.qf);
      setCloudReady(true);
    } else if (!isOnline) {
      const cfg = loadWorkspaceCache(effectiveUid);
      if (cfg) {
        setTarget(cfg.target);
        setTargetHistory(cfg.targetHistory || {});
        setVeh(cfg.veh);
        setDrList(cfg.drList);
        setQf(cfg.qf);
      }
      setCloudReady(true);
    }
  }, [effectiveUid, isOnline, user, cloudReady]);

  // Bootstrap membership and attach live Firestore listeners once signed in
  const uid = user?.uid || null;
  const emailVerified = isVerifiedAccount(user);

  useEffect(() => {
    const activeUser = userRef.current;
    if (!authReady || !uid || !activeUser) return;
    if (!emailVerified) {
      return;
    }

    // Instant warm boot from full/config cache
    const fullCache = loadFullWorkspaceCache(uid);
    const cachedConfig = loadWorkspaceCache(uid);
    if (fullCache) {
      setTarget(fullCache.target);
      setTargetHistory(fullCache.targetHistory || {});
      setVeh(fullCache.veh);
      setDrList(Object.keys(fullCache.dr || {}));
      setInc(fullCache.inc || {});
      setMt(fullCache.mt || []);
      setDueMap(fullCache.dr || {});
      setDocs(fullCache.docs || {});
      if (fullCache.qf) setQf(fullCache.qf);
      setCloudReady(true);
    } else if (cachedConfig) {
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
    let unsubPendingIncome: (() => void) | null = null;
    let unsubPendingAdmin: (() => void) | null = null;
    let unsubVehicleLogs: (() => void) | null = null;

    const safeAsyncError = (err: Error) => {
      if (isLikelyNetworkOfflineError(err)) return;
      setSyncError(err);
    };

    const connect = async () => {
      try {
        const canSubscribeImmediately =
          Boolean(fullCache || cachedConfig) || isVerifiedAdminUser(activeUser);

        if (joinedUidRef.current !== uid) {
          if (canSubscribeImmediately) {
            joinedUidRef.current = uid;
            void ensureWorkspaceAndJoin(activeUser, () => loadInitialState()).catch(() => {});
          } else {
            const joinRes = await ensureWorkspaceAndJoin(activeUser, () => loadInitialState());
            joinedUidRef.current = uid;
            if (joinRes?.isNewMember) {
              setMemberOnboardingDone(false);
            }
          }
        }
        if (cancelled) return;

        const isPrimary = isVerifiedAdminUser(activeUser);
        const startWorkspaceListeners = () => {
          if (unsubSync) return;
          unsubSync = subscribeFleetWorkspace({
            onConfig: (cfg) => {
              setTarget(cfg.target);
              setTargetHistory(cfg.targetHistory || {});
              setVeh(cfg.veh);
              setDrList(cfg.drList);
              setQf(cfg.qf);
              setBackupMeta(cfg.backupMeta);
              saveLocalAutoBackup2Am(cfg.backupMeta.autoBackup2Am);
              saveWorkspaceCache(uid, cfg);
              setCloudReady(true);
            },
            onIncome: (nextInc) => setInc(nextInc),
            onMaintenance: (nextMt) => setMt(nextMt),
            onDueEntries: (nextDue) => setDueMap(nextDue),
            onVehicleDocs: (nextDocs) => setDocs(nextDocs),
            onAsyncError: safeAsyncError,
          });

          unsubNotifs = subscribeFleetNotificationsCloud(
            (items) => {
              if (!notifHydratedRef.current) {
                items.forEach((n) => seenStreamIdsRef.current.add(n.id));
                notifHydratedRef.current = true;
              }
              setNotifications(items);
            },
            safeAsyncError
          );

          const effectiveIsAdmin = isPrimary || realIsAdmin;

          unsubPendingIncome = subscribePendingIncomeCloud(
            { isAdmin: effectiveIsAdmin, uid },
            (items) => setPendingIncome(items),
            safeAsyncError
          );

          unsubPendingAdmin = subscribePendingAdminChangesCloud(
            { isAdmin: effectiveIsAdmin, uid },
            (items) => setPendingAdminChanges(items),
            safeAsyncError
          );

          unsubVehicleLogs = subscribeVehicleLogsCloud(
            (nextLogs) => setVehicleLogs(nextLogs),
            safeAsyncError
          );
        };

        const stopWorkspaceListeners = () => {
          if (unsubSync) {
            unsubSync();
            unsubSync = null;
          }
          if (unsubNotifs) {
            unsubNotifs();
            unsubNotifs = null;
          }
          if (unsubPendingIncome) {
            unsubPendingIncome();
            unsubPendingIncome = null;
          }
          if (unsubPendingAdmin) {
            unsubPendingAdmin();
            unsubPendingAdmin = null;
          }
          if (unsubVehicleLogs) {
            unsubVehicleLogs();
            unsubVehicleLogs = null;
          }
        };

        unsubRole = subscribeCurrentMemberAccess(
          uid,
          activeUser.email,
          ({
            exists,
            role: nextRole,
            adminPanelAllowed,
            onboardingCompleted,
            approvalStatus,
            approvalRequestedAtMs,
            displayName,
            assignedVehicle,
            bannerConfig,
          }) => {
            setMemberRole(nextRole);
            setMemberAdminPanelAllowed(adminPanelAllowed);
            setMemberApprovalStatus(approvalStatus);
            setMemberApprovalRequestedAtMs(approvalRequestedAtMs);
            setMemberAssignedVehicle(assignedVehicle);
            setMemberBannerConfig(bannerConfig);
            setMemberDocExists(isPrimary || exists);
            setMemberAccessResolved(true);
            if (!isPrimary && !exists) {
              // Removed account: clear any stale cached approved/role state right away
              const pendingProfile: CachedUserProfile = {
                uid,
                email: activeUser.email || '',
                displayName: activeUser.displayName?.trim() || memberSavedName || 'User',
                role: 'viewer',
                adminPanelAllowed: false,
                approvalStatus: 'pending',
                cachedAtMs: Date.now(),
              };
              setCachedProfile(pendingProfile);
              saveCachedUserProfile(pendingProfile);
            }
            if (displayName && displayName.trim() && displayName !== 'User') {
              setMemberSavedName(displayName.trim());
            }
            const localOnboardDone = (() => {
              try {
                return localStorage.getItem(`aa_onboarding_done_${uid}`) === '1';
              } catch {
                return false;
              }
            })();
            setMemberOnboardingDone(isPrimary || onboardingCompleted || localOnboardDone);

            if (isPrimary || approvalStatus === 'approved') {
              startWorkspaceListeners();
            } else {
              // Strictly disconnect fleet listeners when user is pending or blocked
              stopWorkspaceListeners();
              setCloudReady(true);
            }
          },
          safeAsyncError
        );
      } catch (err) {
        if (!cancelled && !isLikelyNetworkOfflineError(err)) {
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
      if (unsubPendingIncome) unsubPendingIncome();
      if (unsubPendingAdmin) unsubPendingAdmin();
      if (unsubVehicleLogs) unsubVehicleLogs();
    };
  }, [authReady, uid, emailVerified, realIsAdmin]);

  // Subscribe to workspace members (Admin-only) & cloud backup snapshots (Admin + allowed Owners)
  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !cloudReady || (!isSuperAdmin && !realIsAdmin)) {
      setMembers([]);
      setCloudBackups([]);
      return;
    }
    const safeErr = (err: Error) => {
      if (!isLikelyNetworkOfflineError(err)) setSyncError(err);
    };
    const unsubMembers = isSuperAdmin
      ? subscribeFleetMembersCloud((list) => setMembers(list), safeErr)
      : () => {
          setMembers([]);
        };
    const unsubBackups = realIsAdmin
      ? subscribeCloudBackups((snaps) => setCloudBackups(snaps), safeErr)
      : () => {
          setCloudBackups([]);
        };
    return () => {
      unsubMembers();
      unsubBackups();
    };
  }, [authReady, uid, emailVerified, cloudReady, isSuperAdmin, realIsAdmin]);

  // Base synced workspace (official cloud state without unapproved offline drafts)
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

  // Persist full workspace snapshot for offline-first zero-blocker startup
  useEffect(() => {
    if (!effectiveUid || !cloudReady) return;
    if (!isOnline && !user) return;
    saveFullWorkspaceCache(effectiveUid, { ...workspaceCore, set: uiSettings });
  }, [effectiveUid, cloudReady, workspaceCore, uiSettings, isOnline, user]);

  // Merge non-income offline outbox items so entries remain visible immediately on this phone
  // (Income entries held offline stay in offlineOutbox -> shown in Quick Entry / Income Held strip
  // and require Owner approval before changing Dashboard totals)
  const offlineIncomeItems = useMemo(
    () =>
      offlineOutbox.filter(
        (item): item is Extract<OfflineOutboxItem, { kind: 'income' }> => item.kind === 'income'
      ),
    [offlineOutbox]
  );

  const displayWorkspace = useMemo(() => {
    if (offlineOutbox.length === 0) return workspaceCore;

    const mergedDr: Record<string, DueEntry[]> = {};
    Object.entries(workspaceCore.dr).forEach(([k, list]) => {
      mergedDr[k] = [...list];
    });
    const mergedMt = [...workspaceCore.mt];
    const mergedDocs = { ...workspaceCore.docs };

    for (const item of offlineOutbox) {
      if (item.kind === 'due') {
        if (!mergedDr[item.driver]) mergedDr[item.driver] = [];
        mergedDr[item.driver].push({
          ...item.entry,
          id: `off_${item.id}`,
          ok: false,
        });
      } else if (item.kind === 'maintenance') {
        mergedMt.push({
          ...item.entry,
          id: `off_${item.id}`,
        });
      } else if (item.kind === 'doc') {
        mergedDocs[item.vehicleKey] = item.record;
      }
    }

    return {
      ...workspaceCore,
      dr: mergedDr,
      mt: mergedMt,
      docs: mergedDocs,
    };
  }, [workspaceCore, offlineOutbox]);

  const state: AppState = useMemo(
    () => ({
      ...displayWorkspace,
      set: uiSettings,
    }),
    [displayWorkspace, uiSettings]
  );

  const autoBackup2Am = user && isOnline ? backupMeta.autoBackup2Am : loadLocalAutoBackup2Am();
  const backupSnapshots = useMemo(
    () => mergeCloudAndLocalSnapshots(cloudBackups, localSnapshots),
    [cloudBackups, localSnapshots]
  );
  const backupHealth = useMemo(
    () =>
      computeBackupHealthStatus({
        cloudSnaps: cloudBackups,
        localSnaps: localSnapshots,
        cloudMeta: backupMeta,
        autoBackup2Am,
      }),
    [cloudBackups, localSnapshots, backupMeta, autoBackup2Am]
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

  // Automatically request OS notification permission after sign-in (skipped silently in preview/iframe)
  useEffect(() => {
    if (!cloudReady || !notifPrefs.enabled) return;
    if (isEmbeddedOrPreviewEnvironment()) {
      setNotifPermission('unsupported');
      return;
    }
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

  // Real-time incoming notification feed hydrates inside subscribeFleetNotificationsCloud's first snapshot

  const routeForNotificationKind = (kind: FleetNotificationKind): PageView => {
    switch (kind) {
      case 'due':
        return 'due';
      case 'maintenance':
        return 'mt';
      case 'docs':
        return 'docs';
      case 'vehicle':
        return 'vehicle';
      case 'admin':
        return 'admin';
      case 'income':
      default:
        return 'inc';
    }
  };

  // Real-time incoming fleet notification dispatcher (alerts all fleet members' devices)
  useEffect(() => {
    if (!cloudReady) return;

    if (!notifHydratedRef.current) {
      notifications.forEach((n) => seenStreamIdsRef.current.add(n.id));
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
    const livePerm = getNotificationPermission();

    for (const n of freshItems) {
      // Allow pending serverTimestamp (null) and up to 5 min clock skew across phones
      if (n.createdAt !== null && n.createdAt < sessionStartRef.current - 5 * 60 * 1000) continue;
      if (hasDispatchedNotifId(n.id)) continue;

      if (uid && n.actorUid && n.actorUid === uid) {
        markDispatchedNotifId(n.id);
        continue;
      }

      const fp = `${n.kind}|${n.vehicle || ''}|${n.amount ?? ''}|${n.dateStr || ''}|${n.title}`;
      const selfTs = selfNotifRef.current.get(fp);
      if (selfTs && nowMs - selfTs < 15000) {
        selfNotifRef.current.delete(fp);
        markDispatchedNotifId(n.id);
        continue;
      }

      // Admin & login-approval notifications are strictly for Admin / Manager only (never normal users)
      if (n.kind === 'admin' && !isSuperAdmin && !realIsAdmin && !isManager) {
        markDispatchedNotifId(n.id);
        continue;
      }

      // Daily / Quick Entry income notifications are strictly for Admin / Owner / Manager only
      if (n.kind === 'income' && isViewer) {
        markDispatchedNotifId(n.id);
        continue;
      }

      markDispatchedNotifId(n.id);
      if (!notifPrefs.enabled) continue;

      const rawTargetPage = routeForNotificationKind(n.kind);
      const targetPage: PageView =
        isViewer && (rawTargetPage === 'inc' || rawTargetPage === 'rev' || rawTargetPage === 'admin' || rawTargetPage === 'users' || rawTargetPage === 'quick')
          ? 'home'
          : rawTargetPage;
      const resolvedTitle = n.title;
      const resolvedBody = n.body;
      const displayTitle = privacyMode ? 'Apna360' : resolvedTitle;
      const displayBody = privacyMode ? '' : resolvedBody;

      setLiveToast({
        id: n.id,
        title: displayTitle,
        body: displayBody,
        page: privacyMode ? 'home' : targetPage,
        ym:
          !privacyMode && !isViewer && n.kind === 'income' && n.dateStr && /^\d{4}-\d{2}/.test(n.dateStr)
            ? n.dateStr.slice(0, 7)
            : undefined,
      });

      if (notifPrefs.sound) {
        playNotificationChime();
      }
      if (livePerm === 'granted') {
        void showDeviceNotification({
          title: resolvedTitle,
          body: resolvedBody,
          tag: `apna-${n.kind}-${n.id}`,
          url: privacyMode ? './#home' : `./#${targetPage}`,
          privacyMode,
        });
      }
    }
  }, [cloudReady, notifications, notifPrefs.enabled, notifPrefs.sound, privacyMode, uid, isViewer, isSuperAdmin, realIsAdmin, isManager]);

  // Auto-dismiss live in-app toast banner
  useEffect(() => {
    if (!liveToast) return;
    const timer = window.setTimeout(() => setLiveToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [liveToast]);

  // Real-time Owner notification when a Manager submits an Admin Panel change for approval
  useEffect(() => {
    if (!cloudReady || !realIsAdmin) {
      pendingAdminHydratedRef.current = false;
      seenPendingAdminIdsRef.current.clear();
      return;
    }

    if (!pendingAdminHydratedRef.current) {
      for (const item of pendingAdminChanges) {
        seenPendingAdminIdsRef.current.add(item.id);
      }
      pendingAdminHydratedRef.current = true;
      return;
    }

    const livePerm = getNotificationPermission();
    for (const item of pendingAdminChanges) {
      if (seenPendingAdminIdsRef.current.has(item.id)) continue;
      seenPendingAdminIdsRef.current.add(item.id);
      if (item.submittedBy === uid) continue;
      if (!notifPrefs.enabled) continue;

      const title = 'Approval Needed';
      const body = `${item.submittedByName}: ${item.summary}`;

      setLiveToast({
        id: item.id,
        title: privacyMode ? 'Apna360' : title,
        body: privacyMode ? '' : body,
        page: privacyMode ? 'home' : 'admin',
      });

      if (notifPrefs.sound) {
        playNotificationChime();
      }
      if (livePerm === 'granted') {
        void showDeviceNotification({
          title,
          body,
          tag: `apna-adm-${item.id}`,
          url: privacyMode ? './#home' : './#admin',
          privacyMode,
        });
      }
    }
  }, [cloudReady, realIsAdmin, pendingAdminChanges, uid, notifPrefs.enabled, notifPrefs.sound, privacyMode]);

  // Daily phone reminder for Slow Revenue Pace and mParivahan Expired/Expiring docs
  useEffect(() => {
    if (
      !cloudReady ||
      effectiveApprovalStatus !== 'approved' ||
      !notifPrefs.enabled ||
      getNotificationPermission() !== 'granted'
    ) {
      return;
    }

    if (
      !isViewer &&
      revenuePace.isSlow &&
      shouldSendDailyReminder('rev-pace', todayStatus.todayStr)
    ) {
      markDailyReminderSent('rev-pace', todayStatus.todayStr);
      void showDeviceNotification({
        title: revenuePace.headline,
        body: revenuePace.detail,
        tag: 'apna360-rev-pace',
        url: privacyMode ? './#home' : './#rev',
        privacyMode,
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
        title: `Papers Alert · ${docAlerts.expiredCount} expired, ${docAlerts.expiringCount} soon`,
        body: topList || 'Check vehicle papers.',
        tag: 'apna360-doc-alert',
        url: privacyMode ? './#home' : './#docs',
        privacyMode,
      });
    }
  }, [
    cloudReady,
    effectiveApprovalStatus,
    isViewer,
    notifPrefs.enabled,
    notifPermission,
    privacyMode,
    revenuePace.isSlow,
    revenuePace.headline,
    revenuePace.detail,
    docAlerts.urgentItems,
    docAlerts.expiredCount,
    docAlerts.expiringCount,
    todayStatus.todayStr,
  ]);

  // Automatically register & sync W3C Web Push subscription when explicitly supported & configured (silent no-op otherwise)
  useEffect(() => {
    if (
      !cloudReady ||
      !uid ||
      !emailVerified ||
      !isOnline ||
      effectiveApprovalStatus !== 'approved' ||
      isEmbeddedOrPreviewEnvironment() ||
      !isPushSupported()
    ) {
      return;
    }
    let cancelled = false;

    const syncPushSub = async () => {
      const livePerm = getNotificationPermission();
      if (livePerm !== 'granted' || !notifPrefs.enabled) {
        const existingEndpoint = await getActiveBrowserPushEndpoint();
        if (existingEndpoint && !cancelled) {
          const subId = await computePushSubId(uid, existingEndpoint);
          await disablePushSubscriptionCloud(subId);
        }
        return;
      }

      const cfg = await fetchPushConfig();
      if (cancelled || !cfg.configured || !cfg.publicKey) return;

      const keys = await ensureBrowserPushSubscription(cfg.publicKey);
      if (cancelled || !keys) return;

      const subId = await computePushSubId(uid, keys.endpoint);
      if (cancelled) return;

      await upsertPushSubscriptionCloud({
        id: subId,
        endpoint: keys.endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        enabled: notifPrefs.enabled,
        privacyMode,
        platform: detectDevicePlatformLabel(),
      }).catch(() => {
        // Keep app usable if push subscription sync fails temporarily
      });
    };

    void syncPushSub();
    return () => {
      cancelled = true;
    };
  }, [cloudReady, uid, emailVerified, isOnline, effectiveApprovalStatus, notifPrefs.enabled, notifPermission, privacyMode]);

  const handleToggleNotifEnabled = () => {
    const livePerm = getNotificationPermission();
    setNotifPrefs((prev) => {
      const next = { ...prev, enabled: !prev.enabled };
      saveDeviceNotificationPrefs(next);
      if (next.enabled) {
        if (isEmbeddedOrPreviewEnvironment() || livePerm === 'unsupported') {
          setNoticeMsg('In-app alerts enabled.');
        } else if (livePerm === 'denied') {
          setNoticeMsg('In-app alerts enabled (browser push is off).');
        } else if (livePerm === 'default') {
          if (isIOSDevice() && !isStandalonePWA()) {
            setNoticeMsg('In-app alerts enabled.');
          } else {
            void requestPhoneNotificationPermission().then(setNotifPermission);
          }
        }
      }
      return next;
    });
  };

  const handleSwitchAccount = async () => {
    const prevLastRole = lastAccountRole;
    const prevUid = uid || effectiveUid;
    const prevRole = userRole;
    if (prevUid) {
      setLastAccountRole(prevRole);
      saveLastAccountRole(prevRole);
    }
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (prevUid && cred.user.uid === prevUid) {
        setLastAccountRole(prevLastRole);
        saveLastAccountRole(prevLastRole);
      } else {
        setMemberRole('viewer');
        setMemberAdminPanelAllowed(true);
        setMemberApprovalStatus('approved');
        setMemberApprovalRequestedAtMs(null);
        setMemberAccessResolved(false);
        setMemberOnboardingDone(true);
        setMemberSavedName('');
        setCloudReady(false);
        setBootDone(false);
        replacePageHistory('home');
        setPage('home');
      }
    } catch (err) {
      setLastAccountRole(prevLastRole);
      saveLastAccountRole(prevLastRole);
      const code = (err as { code?: string })?.code || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        const msg = err instanceof Error ? err.message : 'Unable to switch account right now.';
        setNoticeMsg(msg);
      }
    }
  };

  const handleSignOut = async () => {
    try {
      if (uid || effectiveUid) {
        setLastAccountRole(userRole);
        saveLastAccountRole(userRole);
      }
      if (uid && emailVerified) {
        await recordMemberActivityCloud(uid, 'Signed out of Apna360', 'auth').catch(() => {});
      }
      const targetUid = uid || effectiveUid;
      if (targetUid) {
        try {
          localStorage.removeItem(`${WS_CACHE_PREFIX}${targetUid}`);
        } catch {
          // Ignore storage removal errors
        }
        clearFullWorkspaceCache(targetUid);
        saveOfflineOutbox(targetUid, []);
      }
      clearDocImageSessionCache();
      clearSheetsAccessToken();
      setOfflineOutbox([]);
      clearCachedUserProfile();
      setCachedProfile(null);
      setMemberApprovalStatus('approved');
      setMemberApprovalRequestedAtMs(null);
      setMemberAccessResolved(false);
      setMemberOnboardingDone(true);
      setMemberSavedName('');
      setCloudReady(false);
      setBootDone(false);
      if (targetUid && isOnline) {
        const activeEndpoint = await getActiveBrowserPushEndpoint();
        if (activeEndpoint) {
          const subId = await computePushSubId(targetUid, activeEndpoint);
          await disablePushSubscriptionCloud(subId);
        }
      }
      await signOut(auth).catch(() => {});
      try {
        localStorage.removeItem(ACTIVE_ACCOUNT_SNAPSHOT_KEY);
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

  const runCloudWrite = (fn: () => Promise<void>, offlineFallback?: () => void) => {
    fn().catch((err) => {
      if (isLikelyNetworkOfflineError(err)) {
        if (offlineFallback) {
          offlineFallback();
        }
        return;
      }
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
    if (!uid || !emailVerified || !isOnline) return;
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

  const getActorName = () => {
    const activeUser = userRef.current;
    return (
      memberSavedName.trim() ||
      activeUser?.displayName?.trim() ||
      (activeUser?.email ? activeUser.email.split('@')[0] : cachedProfile?.displayName || 'Member')
    );
  };

  const dispatchBackgroundWebPush = async (
    kind: FleetNotificationKind,
    title: string,
    body: string
  ) => {
    const activeUser = userRef.current;
    if (!activeUser || !isOnline || !isWebPushAvailable()) return;
    try {
      const [idToken, subs] = await Promise.all([
        activeUser.getIdToken(),
        listPushSubscriptionsCloud(),
      ]);
      const targets = subs.filter((s) => {
        if (!s.uid || s.uid === activeUser.uid) return false;
        if (kind === 'income' || kind === 'admin') {
          const member = members.find((m) => m.uid === s.uid);
          if (member && member.role === 'viewer') return false;
        }
        return true;
      });
      if (!idToken || targets.length === 0) return;

      const targetPage = routeForNotificationKind(kind);
      const res = await sendBackgroundWebPush({
        idToken,
        subscriptions: targets.map((s) => ({
          id: s.id,
          uid: s.uid,
          endpoint: s.endpoint,
          p256dh: s.p256dh,
          auth: s.auth,
          privacyMode: s.privacyMode,
        })),
        title,
        body,
        url: `./#${targetPage}`,
        tag: `apna-${kind}-${Date.now()}`,
      });
      if (res.expiredIds.length > 0 && realIsAdmin) {
        await Promise.allSettled(res.expiredIds.map((id) => deletePushSubscriptionCloud(id)));
      }
    } catch {
      // Keep fleet mutations resilient if background push endpoint is unavailable
    }
  };

  const pushFleetNotification = (
    kind: FleetNotificationKind,
    title: string,
    body: string,
    meta?: { vehicle?: string; amount?: number; dateStr?: string }
  ) => {
    if (!isOnline) return;
    const actorName = getActorName();
    const cleanTitle = title.trim().slice(0, 120) || 'Apna360 Update';
    const fp = `${kind}|${meta?.vehicle || ''}|${meta?.amount !== undefined ? Math.round(meta.amount) : ''}|${meta?.dateStr || ''}|${cleanTitle}`;
    selfNotifRef.current.set(fp, Date.now());
    void publishFleetNotificationCloud({
      kind,
      title: cleanTitle,
      body,
      actorName,
      vehicle: meta?.vehicle,
      amount: meta?.amount,
      dateStr: meta?.dateStr,
    });
    void dispatchBackgroundWebPush(kind, cleanTitle, body);
  };

  const pushIncomeNotification = (
    vehicle: string,
    amount: number,
    dateStr: string,
    sourceLabel: string
  ) => {
    const actorName = getActorName();
    const isApproved = /approved/i.test(sourceLabel);
    pushFleetNotification(
      'income',
      `${vehicle} · ₹${formatCurrency(amount)} ${isApproved ? 'Approved' : 'Received'}`,
      `${formatEntryDateShort(dateStr)} · By ${actorName}`,
      { vehicle, amount, dateStr }
    );
  };

  const accountDisplayName = user
    ? memberSavedName ||
      user.displayName?.trim() ||
      (user.email ? user.email.split('@')[0] : user.phoneNumber || 'User')
    : cachedProfile?.displayName || cachedDisplayName;

  // Auto-flush held offline entries seamlessly as soon as internet reconnects
  useEffect(() => {
    if (!isOnline || !uid || !emailVerified || !cloudReady || effectiveApprovalStatus !== 'approved') return;
    const pendingItems = loadOfflineOutbox(uid);
    if (pendingItems.length === 0 || flushingOutboxRef.current) return;

    let cancelled = false;
    flushingOutboxRef.current = true;
    setSyncingOutbox(true);

    const flush = async () => {
      let syncedCount = 0;
      let heldForApprovalCount = 0;
      try {
        for (const item of pendingItems) {
          if (cancelled || !navigator.onLine) break;
          if (item.kind === 'income') {
            const dateStr = `${item.ym}-${String(item.day).padStart(2, '0')}`;
            if (item.amount === null || item.amount <= 0) {
              if (realIsAdmin || isManager) {
                await saveIncomeCellCloud(
                  item.ym,
                  item.day,
                  item.vehicle,
                  null,
                  workspaceCore.inc[item.ym]
                );
                pushFleetNotification(
                  'income',
                  `${item.vehicle} · Income Cleared`,
                  `${formatEntryDateShort(dateStr)} · By ${getActorName()}`,
                  { vehicle: item.vehicle, dateStr }
                );
                syncedCount += 1;
              }
            } else {
              const hasExisting = await checkIncomeCellHasExistingEntryCloud(
                item.ym,
                item.day,
                item.vehicle
              );
              if (realIsAdmin || isManager) {
                if (realIsAdmin && hasExisting) {
                  // Offline Owner collision routes safely to Approval Queue
                  await submitPendingIncomeCloud({
                    id: item.id,
                    ym: item.ym,
                    day: item.day,
                    vehicle: item.vehicle,
                    amount: item.amount,
                    source: item.source,
                    submittedByName: item.submittedByName,
                    submittedRole: item.submittedRole,
                    submittedOffline: true,
                    createdAtMs: item.createdAtMs,
                  });
                  heldForApprovalCount += 1;
                } else {
                  await saveIncomeCellCloud(
                    item.ym,
                    item.day,
                    item.vehicle,
                    item.amount,
                    workspaceCore.inc[item.ym]
                  );
                  pushIncomeNotification(item.vehicle, item.amount, dateStr, item.source);
                  syncedCount += 1;
                }
              } else {
                await submitPendingIncomeCloud({
                  id: item.id,
                  ym: item.ym,
                  day: item.day,
                  vehicle: item.vehicle,
                  amount: item.amount,
                  source: item.source,
                  submittedByName: item.submittedByName,
                  submittedRole: item.submittedRole,
                  submittedOffline: true,
                  createdAtMs: item.createdAtMs,
                });
                heldForApprovalCount += 1;
              }
            }
          } else if (item.kind === 'due') {
            await addDueEntryCloud(
              item.driver,
              item.entry,
              item.isAdminAtCreation && realIsAdmin,
              `outbox_idem_${item.id}`.slice(0, 128)
            );
            const parts = [
              item.entry.du > 0 ? `Due ₹${formatCurrency(item.entry.du)}` : '',
              item.entry.re > 0 ? `Rec ₹${formatCurrency(item.entry.re)}` : '',
            ].filter(Boolean);
            pushFleetNotification(
              'due',
              `${item.driver} · ${parts.join(', ') || 'Due Updated'}`,
              `${item.entry.r ? `${item.entry.r} · ` : ''}${formatEntryDateShort(item.entry.d)} · By ${getActorName()}`,
              { amount: item.entry.du > 0 ? item.entry.du : item.entry.re || 0, dateStr: item.entry.d }
            );
            syncedCount += 1;
          } else if (item.kind === 'maintenance') {
            await addMaintenanceCloud(item.entry, `outbox_idem_${item.id}`.slice(0, 128));
            pushFleetNotification(
              'maintenance',
              `${item.entry.v} · Engine Oil / Service`,
              `${item.entry.b ? `${item.entry.b} · ` : ''}${item.entry.c ? `${formatCurrency(item.entry.c)} km · ` : ''}${formatEntryDateShort(item.entry.d)} · By ${getActorName()}`,
              { vehicle: item.entry.v, dateStr: item.entry.d }
            );
            syncedCount += 1;
          } else if (item.kind === 'doc') {
            await saveVehicleDocCloud(item.vehicleKey, item.record);
            const label = item.record.vehicle || item.vehicleKey;
            pushFleetNotification(
              'docs',
              `${label} · Papers Updated`,
              `${item.record.items?.length || 0} papers saved · By ${getActorName()}`,
              { vehicle: label, dateStr: item.record.updatedAt }
            );
            syncedCount += 1;
          }

          setOfflineOutbox(removeOfflineOutboxItem(uid, item.id));
        }

        if (!cancelled && (syncedCount > 0 || heldForApprovalCount > 0)) {
          const total = syncedCount + heldForApprovalCount;
          setLiveToast({
            id: `sync_${Date.now()}`,
            title: privacyMode ? 'Apna360' : `Offline Sync Complete (${total})`,
            body: privacyMode
              ? ''
              : heldForApprovalCount > 0
                ? `${syncedCount} synced directly · ${heldForApprovalCount} awaiting Owner approval.`
                : `${syncedCount} offline ${syncedCount === 1 ? 'entry' : 'entries'} synced to cloud.`,
            page: privacyMode ? 'home' : heldForApprovalCount > 0 ? 'home' : 'inc',
          });
        }
      } catch (err) {
        if (!isLikelyNetworkOfflineError(err) && !cancelled) {
          setNoticeMsg(
            err instanceof Error ? err.message : 'Unable to sync one offline entry.'
          );
        }
      } finally {
        flushingOutboxRef.current = false;
        if (!cancelled) {
          setSyncingOutbox(false);
        }
      }
    };

    void flush();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, uid, emailVerified, cloudReady, effectiveApprovalStatus, offlineOutbox.length, realIsAdmin, isManager]);

  // Backup snapshot helper (Cloud + Local or Local-only fallback)
  const createBackupSnapshot = async (
    trigger: BackupTrigger = 'manual',
    scheduleSlot = '',
    customLabel?: string,
    stateOverride?: AppState
  ) => {
    setBackupBusy(true);
    try {
      const targetState: AppState = stateOverride || {
        ...workspaceCore,
        set: uiSettings,
      };
      const canCloud = Boolean(isOnline && uid && emailVerified && realIsAdmin);
      const snap = buildBackupSnapshot({
        state: targetState,
        trigger,
        source: canCloud ? 'cloud' : 'local',
        label: customLabel,
        scheduleSlot,
        createdBy: effectiveUid || 'local',
        createdByName: accountDisplayName || 'Admin',
      });

      if (canCloud) {
        try {
          await createCloudBackupSnapshot(snap);
          setLocalSnapshots(saveLocalSnapshot({ ...snap, source: 'cloud' }));
          return { source: 'cloud' as const, snapshot: snap };
        } catch (err) {
          if (!isLikelyNetworkOfflineError(err)) {
            setNoticeMsg(
              err instanceof Error ? err.message : 'Cloud backup unavailable; saved Local-only.'
            );
          }
        }
      }

      const localSnap: FleetBackupSnapshot = { ...snap, source: 'local' };
      setLocalSnapshots(saveLocalSnapshot(localSnap));
      return { source: 'local' as const, snapshot: localSnap };
    } finally {
      setBackupBusy(false);
    }
  };

  const createBackupSnapshotRef = useRef(createBackupSnapshot);
  createBackupSnapshotRef.current = createBackupSnapshot;
  const backupMetaRef = useRef(backupMeta);
  backupMetaRef.current = backupMeta;
  const cloudBackupsRef = useRef(cloudBackups);
  cloudBackupsRef.current = cloudBackups;
  const localSnapshotsRef = useRef(localSnapshots);
  localSnapshotsRef.current = localSnapshots;
  const backupBusyRef = useRef(backupBusy);
  backupBusyRef.current = backupBusy;

  // Missed 2:00 AM IST catch-up backup check + live recurring 2:00 AM IST scheduler
  useEffect(() => {
    if (!cloudReady || !bootDone || !autoBackup2Am || !effectiveUid) return;
    if (user && !realIsAdmin) return;

    const canSyncCloud = Boolean(isOnline && uid && emailVerified && realIsAdmin);

    const runSlotCatchupIfNeeded = (trigger: BackupTrigger) => {
      if (backupBusyRef.current) return;
      const latestSlot = getLatest2AmIstSlot();
      const hasCloud =
        backupMetaRef.current.lastBackupSlot === latestSlot.slotKey ||
        cloudBackupsRef.current.some((s) => s.scheduleSlot === latestSlot.slotKey);
      const hasLocal = localSnapshotsRef.current.some(
        (s) => s.scheduleSlot === latestSlot.slotKey
      );
      const needsRun = canSyncCloud ? !hasCloud : !hasCloud && !hasLocal;
      if (!needsRun) return;
      if (autoBackupInFlightSlotRef.current === latestSlot.slotKey) return;
      autoBackupInFlightSlotRef.current = latestSlot.slotKey;
      void createBackupSnapshotRef.current(trigger, latestSlot.slotKey).finally(() => {
        autoBackupInFlightSlotRef.current = null;
      });
    };

    const needsInitialCatchup = canSyncCloud
      ? backupHealth.missedCloudRun
      : backupHealth.missedScheduledRun;
    if (needsInitialCatchup) {
      runSlotCatchupIfNeeded('catchup');
    }

    let timer: number | null = null;
    let cancelled = false;

    const scheduleNext2Am = () => {
      if (cancelled) return;
      const next2Am = getNext2AmIstInfo();
      const timerDelay = Math.min(next2Am.delayMs, 2_147_000_000);
      timer = window.setTimeout(() => {
        if (cancelled) return;
        runSlotCatchupIfNeeded('auto_2am');
        scheduleNext2Am();
      }, timerDelay);
    };

    scheduleNext2Am();

    const handleWakeCheck = () => {
      if (document.visibilityState === 'visible') {
        runSlotCatchupIfNeeded('catchup');
      }
    };

    document.addEventListener('visibilitychange', handleWakeCheck);
    window.addEventListener('focus', handleWakeCheck);

    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleWakeCheck);
      window.removeEventListener('focus', handleWakeCheck);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cloudReady,
    bootDone,
    autoBackup2Am,
    isOnline,
    uid,
    emailVerified,
    backupHealth.missedScheduledRun,
    backupHealth.missedCloudRun,
    backupHealth.latest2AmSlotKey,
    effectiveUid,
    realIsAdmin,
  ]);

  const handleToggleAutoBackup2Am = () => {
    if (user && !realIsAdmin) {
      setNoticeMsg('Only the Admin account can change backend Backup settings.');
      return;
    }
    const previous = autoBackup2Am;
    const next = !previous;
    setConfirmState({
      title: next ? 'Enable Backup' : 'Turn Off Backup',
      message: next
        ? 'Enable daily automatic backup at 2:00 AM IST? Your data will be saved to the cloud backend every night.'
        : 'Daily automatic backup at 2:00 AM IST is currently enabled. Are you sure you want to turn it off?',
      confirmLabel: 'OK',
      danger: !next,
      action: () => {
        saveLocalAutoBackup2Am(next);
        setBackupMeta((prev) => ({ ...prev, autoBackup2Am: next }));
        if (isOnline && uid && emailVerified && realIsAdmin) {
          void updateAutoBackupConfigCloud(next).catch((err) => {
            if (isLikelyNetworkOfflineError(err)) return;
            saveLocalAutoBackup2Am(previous);
            setBackupMeta((prev) => ({ ...prev, autoBackup2Am: previous }));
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
              setNoticeMsg('Failed to save backup setting to backend.');
            }
          });
        }
      },
    });
  };

  const handleRestoreBackupState = (nextState: AppState, label: string) => {
    const runRestore = async () => {
      await createBackupSnapshot(
        'pre_restore',
        '',
        'Pre-Restore Safety Snapshot'
      );
      setBackupBusy(true);
      try {
        setTarget(nextState.target);
        setTargetHistory(nextState.targetHistory || {});
        setVeh(nextState.veh);
        setDrList(Object.keys(nextState.dr || {}));
        setInc(nextState.inc || {});
        setMt(nextState.mt || []);
        setDueMap(nextState.dr || {});
        setDocs(nextState.docs || {});
        if (nextState.qf) setQf(nextState.qf);
        if (effectiveUid) {
          saveFullWorkspaceCache(effectiveUid, { ...nextState, set: uiSettings });
        }
        touchLocalUpdatedAt();

        if (isOnline && uid && emailVerified && realIsAdmin) {
          await restoreBackupToCloud(nextState);
          logActivity(`Restored backup: ${label}`, 'admin');
        }
        setNoticeMsg(
          `Restored ${label}. A Pre-Restore Safety Snapshot was saved automatically first.`
        );
      } catch (err) {
        if (!isLikelyNetworkOfflineError(err)) {
          setNoticeMsg(err instanceof Error ? err.message : 'Restore failed.');
        } else {
          setNoticeMsg(
            `Restored ${label} locally. Reconnect to sync changes to cloud.`
          );
        }
      } finally {
        setBackupBusy(false);
      }
    };

    void runRestore();
  };

  const handleDeleteBackupSnapshot = (snap: FleetBackupSnapshot) => {
    setLocalSnapshots(deleteLocalSnapshot(snap.id));
    if (snap.source === 'cloud' && isOnline && uid && emailVerified && realIsAdmin) {
      runCloudWrite(() => deleteCloudBackupSnapshot(snap.id));
    }
    setNoticeMsg(`Deleted snapshot "${snap.label}".`);
  };

  const navigate = (
    nextPage: PageView,
    options?: {
      ym?: string;
      event?: SyntheticEvent;
      origin?: PageTransitionOrigin;
      instant?: boolean;
    }
  ) => {
    if (isViewer && (nextPage === 'admin' || nextPage === 'users' || nextPage === 'inc' || nextPage === 'rev' || nextPage === 'quick' || nextPage === 'tracking')) {
      setMobileNavOpen(false);
      setPendingNavPage(null);
      if (!effectiveUid) {
        setLoginOpen(true);
      } else {
        setNoticeMsg('Access restricted.');
      }
      return;
    }
    if (isManager && (nextPage === 'admin' || nextPage === 'users')) {
      setMobileNavOpen(false);
      setPendingNavPage(null);
      setNoticeMsg('Access restricted.');
      return;
    }
    if (nextPage === 'users' && !canManageUsers) {
      if (options?.ym) setYm(options.ym);
      setMobileNavOpen(false);
      if (!effectiveUid) {
        setLoginOpen(true);
      } else if (!isSuperAdmin) {
        setNoticeMsg('Access restricted.');
      } else {
        setNoticeMsg('Turn off Privacy Mode to open User Management.');
      }
      return;
    }
    if (nextPage === 'admin' && !canAccessAdminPanel) {
      if (options?.ym) setYm(options.ym);
      setMobileNavOpen(false);
      if (!effectiveUid) {
        setLoginOpen(true);
      } else if (!realIsAdmin) {
        setNoticeMsg('Access restricted.');
      } else {
        setNoticeMsg('Turn off Privacy Mode to open Admin Panel.');
      }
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

    const isIncRevSwitch =
      (pageRef.current === 'inc' && nextPage === 'rev') ||
      (pageRef.current === 'rev' && nextPage === 'inc');

    if (options?.instant || isIncRevSwitch) {
      setMobileNavOpen(false);
      setPendingNavPage(null);
      if (options?.ym) setYm(options.ym);
      if (nextPage !== pageRef.current) {
        pushPageHistory(nextPage);
        setPage(nextPage);
      }
      return;
    }

    runPageNavigationTransition({
      event: options?.event,
      origin: options?.origin,
      commitState: () => {
        setMobileNavOpen(false);
        setPendingNavPage(null);
        if (options?.ym) setYm(options.ym);
        if (nextPage !== pageRef.current) {
          pushPageHistory(nextPage);
          setPage(nextPage);
        }
      },
    });
  };

  const rawHighlightedNavPage = pendingNavPage ?? page;
  const highlightedNavPage = rawHighlightedNavPage === 'rev' ? 'inc' : rawHighlightedNavPage;

  useLayoutEffect(() => {
    const syncNavPill = (navEl: HTMLElement | null) => {
      if (!navEl) return;
      const activeBtn = navEl.querySelector<HTMLElement>(
        `[data-nav-id="${highlightedNavPage}"]`
      );
      if (!activeBtn) {
        navEl.style.setProperty('--nav-pill-o', '0');
        return;
      }
      navEl.style.setProperty('--nav-pill-y', `${activeBtn.offsetTop}px`);
      navEl.style.setProperty('--nav-pill-h', `${activeBtn.offsetHeight}px`);
      navEl.style.setProperty('--nav-pill-o', '1');
    };
    syncNavPill(desktopNavRef.current);
    syncNavPill(mobileNavListRef.current);
  }, [highlightedNavPage, isAdmin, isManager, isViewer, mobileNavOpen, bootDone]);

  useEffect(() => {
    return () => {
      if (navSlideTimerRef.current !== null) {
        window.clearTimeout(navSlideTimerRef.current);
      }
    };
  }, []);

  const handleSidebarNavClick = (
    nextPage: PageView,
    event: ReactMouseEvent<HTMLButtonElement>
  ) => {
    if (navSlideTimerRef.current !== null) {
      window.clearTimeout(navSlideTimerRef.current);
      navSlideTimerRef.current = null;
    }

    if (isViewer && (nextPage === 'admin' || nextPage === 'users' || nextPage === 'inc' || nextPage === 'rev' || nextPage === 'quick' || nextPage === 'tracking')) {
      setPendingNavPage(null);
      setMobileNavOpen(false);
      if (!effectiveUid) {
        setLoginOpen(true);
      } else {
        setNoticeMsg('Access restricted.');
      }
      return;
    }

    if (isManager && (nextPage === 'admin' || nextPage === 'users')) {
      setPendingNavPage(null);
      setMobileNavOpen(false);
      setNoticeMsg('Access restricted.');
      return;
    }

    if (nextPage === 'users' && !canManageUsers) {
      setPendingNavPage(null);
      setMobileNavOpen(false);
      if (!effectiveUid) {
        setLoginOpen(true);
      } else if (!isSuperAdmin) {
        setNoticeMsg('Access restricted.');
      } else {
        setNoticeMsg('Turn off Privacy Mode to open User Management.');
      }
      return;
    }

    if (nextPage === 'admin' && !canAccessAdminPanel) {
      setPendingNavPage(null);
      setMobileNavOpen(false);
      if (!effectiveUid) {
        setLoginOpen(true);
      } else if (!realIsAdmin) {
        setNoticeMsg('Access restricted.');
      } else {
        setNoticeMsg('Turn off Privacy Mode to open Admin Panel.');
      }
      return;
    }

    if (nextPage === pageRef.current) {
      setPendingNavPage(null);
      setMobileNavOpen(false);
      return;
    }

    if (pageRef.current === 'rev' && nextPage === 'inc') {
      navigate('inc', { instant: true });
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const capturedOrigin: PageTransitionOrigin = {
      x: event.clientX > 0 ? event.clientX : rect.left + rect.width / 2,
      y: event.clientY > 0 ? event.clientY : rect.top + rect.height / 2,
      startRadius: Math.min(48, Math.max(18, Math.min(rect.width, rect.height) * 0.42)),
    };

    setPendingNavPage(nextPage);
    navSlideTimerRef.current = window.setTimeout(() => {
      navSlideTimerRef.current = null;
      navigate(nextPage, { origin: capturedOrigin });
    }, 235);
  };

  const queueOfflineIncome = (params: {
    ym: string;
    day: number;
    vehicle: string;
    amount: number | null;
    source: 'Quick Entry' | 'Income';
  }) => {
    if (!effectiveUid) return;
    const nowMs = Date.now();
    const item: OfflineOutboxItem = {
      id: makeInvertedDocId('pinc_0', nowMs),
      kind: 'income',
      ym: params.ym,
      day: params.day,
      vehicle: params.vehicle,
      amount: params.amount,
      source: params.source,
      submittedBy: effectiveUid,
      submittedByName: accountDisplayName,
      submittedRole: realIsAdmin ? 'owner' : 'manager',
      createdAtMs: nowMs,
    };
    setOfflineOutbox(appendOfflineOutboxItem(effectiveUid, item));
    touchLocalUpdatedAt();
  };

  const handleQuickSubmit = (dateStr: string, vehicle: string, amount: number): boolean => {
    if (!canQuickEntry) {
      setNoticeMsg('View-only account: only a Manager or Owner can submit Quick Entries.');
      return false;
    }
    const targetYm = dateStr.slice(0, 7);
    const dayNum = Number(dateStr.slice(8, 10));

    // Offline path: hold cleanly on user's phone, Entry OK! Auto-syncs when online.
    if (!isOnline || !uid || !emailVerified) {
      queueOfflineIncome({
        ym: targetYm,
        day: dayNum,
        vehicle,
        amount,
        source: 'Quick Entry',
      });
      setYm(targetYm);
      return true;
    }

    // Online Owner & Manager path: direct entry with real-time notification to Owner & fleet
    runCloudWrite(
      async () => {
        await saveIncomeCellCloud(targetYm, dayNum, vehicle, amount, workspaceCore.inc[targetYm]);
        touchLocalUpdatedAt();
        pushIncomeNotification(vehicle, amount, dateStr, 'Quick Entry');
        logActivity(
          `Quick Entry: ${vehicle} · Rs ${amount}`,
          'entry',
          `Entry date: ${dateStr} · Submitted via Quick Entry`
        );
        if (uid) {
          void tryAutoAppendIncomeToSheet({
            uid,
            ym: targetYm,
            day: dayNum,
            vehicle,
            amount,
            source: 'Quick Entry',
          });
        }
      },
      () =>
        queueOfflineIncome({
          ym: targetYm,
          day: dayNum,
          vehicle,
          amount,
          source: 'Quick Entry',
        })
    );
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

    if (!isOnline || !uid || !emailVerified) {
      if (amount !== null && amount > 0) {
        queueOfflineIncome({
          ym: targetYm,
          day,
          vehicle,
          amount,
          source: 'Income',
        });
        setNoticeMsg('Entry OK · Held on this phone and will sync automatically when online.');
      } else if (realIsAdmin || isManager) {
        queueOfflineIncome({
          ym: targetYm,
          day,
          vehicle,
          amount: null,
          source: 'Income',
        });
        setNoticeMsg('Saved offline · Cell clear queued for next reconnect.');
      }
      return;
    }

    runCloudWrite(
      async () => {
        await saveIncomeCellCloud(targetYm, day, vehicle, amount, workspaceCore.inc[targetYm]);
        touchLocalUpdatedAt();
        if (amount !== null && amount > 0) {
          pushIncomeNotification(vehicle, amount, dateStr, 'Income');
          if (uid) {
            void tryAutoAppendIncomeToSheet({
              uid,
              ym: targetYm,
              day,
              vehicle,
              amount,
              source: 'Income',
            });
          }
        } else {
          pushFleetNotification(
            'income',
            `${vehicle} · Income Cleared`,
            `${formatEntryDateShort(dateStr)} · By ${getActorName()}`,
            { vehicle, dateStr }
          );
        }
        logActivity(
          amount === null
            ? `Cleared Income: ${vehicle}`
            : `Updated Income: ${vehicle} · Rs ${amount}`,
          'entry',
          `Date: ${dateStr}`
        );
      },
      () =>
        queueOfflineIncome({
          ym: targetYm,
          day,
          vehicle,
          amount,
          source: 'Income',
        })
    );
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

    if (!isOnline || !uid || !emailVerified) {
      let queuedCount = 0;
      Object.entries(updates).forEach(([v, amt]) => {
        if ((amt !== null && amt > 0) || realIsAdmin || isManager) {
          queueOfflineIncome({
            ym: targetYm,
            day,
            vehicle: v,
            amount: amt,
            source: 'Income',
          });
          queuedCount += 1;
        }
      });
      if (queuedCount > 0) {
        setNoticeMsg('Entry OK · Saved offline on this phone. Syncs automatically when online.');
      }
      return;
    }

    runCloudWrite(
      async () => {
        await saveDayIncomeEntriesCloud(targetYm, day, updates);
        touchLocalUpdatedAt();
        if (changedIncome.length === 1) {
          pushIncomeNotification(
            changedIncome[0].vehicle,
            changedIncome[0].amount,
            dateStr,
            'Income'
          );
        } else if (changedIncome.length > 1) {
          const totalAmt = changedIncome.reduce((s, item) => s + item.amount, 0);
          const actorName = getActorName();
          const listStr = changedIncome
            .map((item) => `${item.vehicle} ₹${formatCurrency(item.amount)}`)
            .join(', ');
          pushFleetNotification(
            'income',
            `Today Total · ₹${formatCurrency(totalAmt)}`,
            `${listStr} · ${formatEntryDateShort(dateStr)} · By ${actorName}`,
            { amount: totalAmt, dateStr }
          );
        } else {
          const clearedVehicles = Object.entries(updates)
            .filter(([, amt]) => amt === null)
            .map(([v]) => v);
          if (clearedVehicles.length > 0) {
            pushFleetNotification(
              'income',
              `${clearedVehicles.join(', ')} · Income Cleared`,
              `${formatEntryDateShort(dateStr)} · By ${getActorName()}`,
              { vehicle: clearedVehicles.length === 1 ? clearedVehicles[0] : undefined, dateStr }
            );
          }
        }
        logActivity(
          `Updated day Income (${dateStr})`,
          'entry',
          changeSummary || undefined
        );
      },
      () => {
        Object.entries(updates).forEach(([v, amt]) => {
          if (amt !== null && amt > 0) {
            queueOfflineIncome({
              ym: targetYm,
              day,
              vehicle: v,
              amount: amt,
              source: 'Income',
            });
          }
        });
      }
    );
  };

  const handleApprovePendingIncome = (sub: PendingIncomeSubmission) => {
    const competingIds = pendingIncome
      .filter(
        (p) =>
          p.id !== sub.id &&
          p.ym === sub.ym &&
          p.day === sub.day &&
          p.vehicle === sub.vehicle
      )
      .map((p) => p.id);
    const dateStr = `${sub.ym}-${String(sub.day).padStart(2, '0')}`;
    runCloudWrite(async () => {
      await approvePendingIncomeCloud(sub, competingIds);
      touchLocalUpdatedAt();
      pushIncomeNotification(sub.vehicle, sub.amount, dateStr, `${sub.source} Approved`);
      if (uid) {
        void tryAutoAppendIncomeToSheet({
          uid,
          ym: sub.ym,
          day: sub.day,
          vehicle: sub.vehicle,
          amount: sub.amount,
          source: `${sub.source} Approved`,
        });
      }
      logActivity(
        `Approved pending Income: ${sub.vehicle} · Rs ${sub.amount}`,
        'admin',
        `Date: ${dateStr} · Submitted by ${sub.submittedByName}`
      );
      setNoticeMsg(`Approved Rs ${formatCurrency(sub.amount)} for ${sub.vehicle}.`);
    });
  };

  const handleRejectPendingIncome = (id: string) => {
    const target = pendingIncome.find((p) => p.id === id);
    runCloudWrite(async () => {
      await rejectPendingIncomeCloud(id);
      logActivity('Dismissed pending Income entry', 'admin');
      pushFleetNotification(
        'admin',
        target ? `${target.vehicle} · Pending Entry Dismissed` : 'Pending Entry Dismissed',
        `By ${getActorName()}`
      );
      setNoticeMsg('Pending Income entry removed.');
    });
  };

  const pendingMembers = useMemo(
    () =>
      isSuperAdmin
        ? members.filter(
            (m) =>
              m.email.toLowerCase() !== ADMIN_EMAIL &&
              m.approvalStatus === 'pending'
          )
        : [],
    [isSuperAdmin, members]
  );

  const handleApproveMember = (
    memberUid: string,
    displayName: string,
    role: UserRole
  ) =>
    runCloudWrite(async () => {
      await updateFleetMemberApprovalStatusCloud(
        memberUid,
        'approved',
        role,
        role === 'owner' ? true : undefined
      );
      const label =
        role === 'owner'
          ? 'Owner'
          : role === 'manager'
          ? 'Manager'
          : 'General (View Only)';
      logActivity(`Approved ${displayName} as ${label}`, 'admin', `UID: ${memberUid}`);
      pushFleetNotification(
        'admin',
        `${displayName} Approved`,
        `Role: ${label} · By ${getActorName()}`
      );
      setNoticeMsg(`${displayName} approved as ${label}.`);
    });

  const handleSetMemberBlockStatus = (
    memberUid: string,
    displayName: string,
    blocked: boolean
  ) =>
    runCloudWrite(async () => {
      await updateFleetMemberApprovalStatusCloud(
        memberUid,
        blocked ? 'blocked' : 'approved'
      );
      logActivity(
        `${blocked ? 'Temporarily blocked' : 'Unblocked'} ${displayName}`,
        'admin',
        `UID: ${memberUid} (Data preserved)`
      );
      pushFleetNotification(
        'admin',
        `${displayName} ${blocked ? 'Paused' : 'Restored'}`,
        `Access ${blocked ? 'paused' : 'restored'} · By ${getActorName()}`
      );
      setNoticeMsg(
        `${displayName} ${blocked ? 'blocked (they now see App Under Maintenance — all entries stay safe).' : 'unblocked and restored.'}`
      );
    });

  const handleRemoveMember = (memberUid: string, displayName: string) =>
    runCloudWrite(async () => {
      await deleteFleetMemberCloud(memberUid);
      logActivity(
        `Completely removed ${displayName} (data preserved)`,
        'admin',
        `UID: ${memberUid}`
      );
      pushFleetNotification(
        'admin',
        `${displayName} Removed`,
        `Account removed · By ${getActorName()}`
      );
      setNoticeMsg(
        `${displayName} completely removed. They will go straight to the Approval page if they open or sign in again. All entries remain safe.`
      );
    });

  const handleAddMaintenance = (entry: MaintenanceEntry) => {
    const queueLocal = () => {
      if (!effectiveUid) return;
      const item: OfflineOutboxItem = {
        id: makeSafeDocId('offmt'),
        kind: 'maintenance',
        entry,
        createdAtMs: Date.now(),
      };
      setOfflineOutbox(appendOfflineOutboxItem(effectiveUid, item));
      touchLocalUpdatedAt();
      setNoticeMsg('Entry OK · Maintenance held offline and will sync automatically when online.');
    };

    if (!isOnline || !uid || !emailVerified) {
      queueLocal();
      return;
    }

    const idemKey = createIdempotencyKey('mt');
    runCloudWrite(
      async () => {
        await addMaintenanceCloud(entry, idemKey);
        touchLocalUpdatedAt();
        pushFleetNotification(
          'maintenance',
          `${entry.v} · Engine Oil / Service`,
          `${entry.b ? `${entry.b} · ` : ''}${entry.c ? `${formatCurrency(entry.c)} km · ` : ''}${formatEntryDateShort(entry.d)} · By ${getActorName()}`,
          { vehicle: entry.v, dateStr: entry.d }
        );
        logActivity(
          `Added Maintenance: ${entry.v}`,
          'entry',
          `Date: ${entry.d}${entry.b ? ` · ${entry.b}` : ''}`
        );
      },
      queueLocal
    );
  };

  const handleUpdateMaintenance = (index: number, entry: MaintenanceEntry) => {
    const id = state.mt[index]?.id;
    if (!id || id.startsWith('off_')) {
      setNoticeMsg('This offline maintenance entry will be editable once synced online.');
      return;
    }
    runCloudWrite(async () => {
      await updateMaintenanceCloud(id, entry);
      touchLocalUpdatedAt();
      pushFleetNotification(
        'maintenance',
        `${entry.v} · Service Updated`,
        `${entry.b ? `${entry.b} · ` : ''}${entry.c ? `${formatCurrency(entry.c)} km · ` : ''}${formatEntryDateShort(entry.d)} · By ${getActorName()}`,
        { vehicle: entry.v, dateStr: entry.d }
      );
      logActivity(`Updated Maintenance: ${entry.v}`, 'entry', `Date: ${entry.d}`);
    });
  };

  const handleDeleteMaintenance = (index: number) => {
    const row = state.mt[index];
    const id = row?.id;
    if (!id) return;
    if (id.startsWith('off_') && effectiveUid) {
      setOfflineOutbox(removeOfflineOutboxItem(effectiveUid, id.slice(4)));
      return;
    }
    runCloudWrite(async () => {
      await deleteMaintenanceCloud(id);
      touchLocalUpdatedAt();
      pushFleetNotification(
        'maintenance',
        `${row.v} · Service Deleted`,
        `${formatEntryDateShort(row.d)} · By ${getActorName()}`,
        { vehicle: row.v, dateStr: row.d }
      );
      logActivity(`Deleted Maintenance: ${row.v}`, 'entry', `Date: ${row.d}`);
    });
  };

  const handleAddDueEntry = (driver: string, entry: DueEntry) => {
    const queueLocal = () => {
      if (!effectiveUid) return;
      const item: OfflineOutboxItem = {
        id: makeSafeDocId('offdue'),
        kind: 'due',
        driver,
        entry,
        isAdminAtCreation: realIsAdmin,
        createdAtMs: Date.now(),
      };
      setOfflineOutbox(appendOfflineOutboxItem(effectiveUid, item));
      touchLocalUpdatedAt();
      setNoticeMsg('Entry OK · Due entry held offline and will sync automatically when online.');
    };

    if (!isOnline || !uid || !emailVerified) {
      queueLocal();
      return;
    }

    const idemKey = createIdempotencyKey('due');
    runCloudWrite(
      async () => {
        await addDueEntryCloud(driver, entry, realIsAdmin, idemKey);
        touchLocalUpdatedAt();
        const parts = [
          entry.du > 0 ? `Due ₹${formatCurrency(entry.du)}` : '',
          entry.re > 0 ? `Rec ₹${formatCurrency(entry.re)}` : '',
        ].filter(Boolean);
        pushFleetNotification(
          'due',
          `${driver} · ${parts.join(', ') || 'Due Updated'}`,
          `${entry.r ? `${entry.r} · ` : ''}${formatEntryDateShort(entry.d)} · By ${getActorName()}`,
          { amount: entry.du > 0 ? entry.du : entry.re || 0, dateStr: entry.d }
        );
        logActivity(
          `Added Due entry: ${driver}${parts.length > 0 ? ` · ${parts.join(', ')}` : ''}`,
          'entry',
          `Date: ${entry.d}${entry.r ? ` · ${entry.r}` : ''}`
        );
      },
      queueLocal
    );
  };

  const handleApproveDueEntry = (driver: string, index: number) => {
    const row = state.dr[driver]?.[index];
    const id = row?.id;
    if (!id || id.startsWith('off_')) return;
    runCloudWrite(async () => {
      await approveDueEntryCloud(id);
      touchLocalUpdatedAt();
      const parts = [
        row.du > 0 ? `Due ₹${formatCurrency(row.du)}` : '',
        row.re > 0 ? `Rec ₹${formatCurrency(row.re)}` : '',
      ].filter(Boolean);
      pushFleetNotification(
        'due',
        `${driver} · Due Approved`,
        `${parts.join(', ') || 'Entry'} · By ${getActorName()}`,
        { amount: row.du > 0 ? row.du : row.re || 0, dateStr: row.d }
      );
      logActivity(`Approved Due entry: ${driver}`, 'entry');
    });
  };

  const handleDeleteDueEntry = (driver: string, index: number) => {
    const row = state.dr[driver]?.[index];
    const id = row?.id;
    if (!id) return;
    if (id.startsWith('off_') && effectiveUid) {
      setOfflineOutbox(removeOfflineOutboxItem(effectiveUid, id.slice(4)));
      return;
    }
    runCloudWrite(async () => {
      await deleteDueEntryCloud(id);
      touchLocalUpdatedAt();
      pushFleetNotification(
        'due',
        `${driver} · Due Deleted`,
        `${formatEntryDateShort(row.d)} · By ${getActorName()}`,
        { dateStr: row.d }
      );
      logActivity(`Deleted Due entry: ${driver}`, 'entry');
    });
  };

  const handleSaveDocRecord = (
    vehicleKey: string,
    record: VehicleDocRecord,
    actionKind: 'scan' | 'edit' = 'scan'
  ) => {
    const queueLocal = () => {
      if (!effectiveUid) return;
      const item: OfflineOutboxItem = {
        id: makeSafeDocId('offdoc'),
        kind: 'doc',
        vehicleKey,
        record,
        createdAtMs: Date.now(),
      };
      setOfflineOutbox(appendOfflineOutboxItem(effectiveUid, item));
      touchLocalUpdatedAt();
      setNoticeMsg('Saved offline on this device. Will sync automatically when online.');
    };

    if (!isOnline || !uid || !emailVerified) {
      queueLocal();
      return;
    }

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
    runCloudWrite(
      async () => {
        await saveVehicleDocCloud(vehicleKey, record);
        touchLocalUpdatedAt();
        const label = record.vehicle || vehicleKey;
        pushFleetNotification(
          'docs',
          `${label} · Papers Updated`,
          `${record.items?.length || 0} papers saved · By ${getActorName()}`,
          { vehicle: label, dateStr: record.updatedAt }
        );
        logActivity(
          `${actionKind === 'edit' ? 'Edited' : 'Scanned'} mParivahan: ${label}`,
          'doc',
          fullDetail || undefined
        );
      },
      queueLocal
    );
  };

  const handleDeleteDocRecord = (vehicleKey: string) => {
    runCloudWrite(async () => {
      await deleteVehicleDocCloud(vehicleKey);
      touchLocalUpdatedAt();
      pushFleetNotification(
        'docs',
        `${vehicleKey} · Papers Deleted`,
        `By ${getActorName()}`,
        { vehicle: vehicleKey }
      );
      logActivity(`Deleted mParivahan: ${vehicleKey}`, 'doc');
    });
  };

  // First-time Splash Popup (GetYourGuide-style) + 2-Step Get Started & Gmail/Apple Login
  if (authReady && !effectiveUid) {
    return (
      <>
        <OnboardingAuthFlow
          mode="signin"
          paceMix={paceMetrics.mix}
          offlinePendingCount={offlineOutbox.length}
          syncingOutbox={syncingOutbox}
        />
        {!firstSplashDone && (
          <FirstOpenSplash onFinish={() => setFirstSplashDone(true)} />
        )}
      </>
    );
  }

  // Skip extra onboarding forms for pending/blocked users so the 24-hour approval timer starts immediately
  if (user && !isSuperAdmin && memberAccessResolved && !memberOnboardingDone && effectiveApprovalStatus === 'approved') {
    const authMethod = getAuthMethod(user);
    return (
      <OnboardingAuthFlow
        mode="onboarding"
        user={user}
        authMethod={authMethod}
        paceMix={paceMetrics.mix}
        offlinePendingCount={offlineOutbox.length}
        syncingOutbox={syncingOutbox}
        onSwitchAccount={() => void handleSignOut()}
        onCompleteOnboarding={async (profile) => {
          await saveOnboardingProfileCloud(user, profile);
          try {
            localStorage.setItem(`aa_onboarding_done_${user.uid}`, '1');
          } catch {
            // Ignore storage errors
          }
          setMemberSavedName(profile.displayName);
          setMemberOnboardingDone(true);

          if (memberApprovalStatus === 'pending') {
            const viaLabel =
              profile.authMethod === 'phone'
                ? 'Phone OTP'
                : profile.authMethod === 'apple'
                  ? 'Apple ID'
                  : 'Gmail';
            void publishFleetNotificationCloud({
              kind: 'admin',
              title: 'New Login Request',
              body: `${profile.displayName} (${viaLabel}) waiting for approval`,
              actorName: profile.displayName,
            }).catch(() => {});
          }
        }}
      />
    );
  }

  // Strict Zero-Access Gate for Deactivated / Blocked or Unapproved Users
  if (effectiveUid && !isSuperAdmin && (effectiveApprovalStatus === 'blocked' || effectiveApprovalStatus === 'pending')) {
    if (!user || memberAccessResolved) {
      return (
        <AccessGateScreen
          status={effectiveApprovalStatus}
          userName={accountDisplayName}
          contactLabel={user?.email || user?.phoneNumber || cachedProfile?.email || accountDisplayName}
          requestedAtMs={effectiveApprovalRequestedAtMs}
          needsReRequest={Boolean(user && effectiveApprovalStatus === 'pending' && !memberDocExists)}
          requestingApproval={requestingReapproval}
          onRequestApproval={
            user && effectiveApprovalStatus === 'pending' && !memberDocExists
              ? () => {
                  if (requestingReapproval) return;
                  setRequestingReapproval(true);
                  void (async () => {
                    try {
                      await ensureWorkspaceAndJoin(user, () => loadInitialState());
                      const authMethod = getAuthMethod(user);
                      const viaLabel =
                        authMethod === 'phone'
                          ? 'Phone OTP'
                          : authMethod === 'apple'
                          ? 'Apple ID'
                          : 'Gmail';
                      await publishFleetNotificationCloud({
                        kind: 'admin',
                        title: 'Login Request Again',
                        body: `${accountDisplayName} (${viaLabel}) waiting for approval`,
                        actorName: accountDisplayName,
                      }).catch(() => {});
                    } catch {
                      // Error handled by listener / UI
                    } finally {
                      setRequestingReapproval(false);
                    }
                  })();
                }
              : undefined
          }
          paceMix={paceMetrics.mix}
          onSignOut={() => void handleSignOut()}
        />
      );
    }
  }

  // Creative Scramble-Name -> 100% -> Green Checkmark Portal Loader
  if ((!authReady && !offlineBypassSession) || !effectiveUid || !cloudReady || !bootDone) {
    return (
      <AppBootLoader
        userName={accountDisplayName}
        paceMix={paceMetrics.mix}
        ready={Boolean((authReady || offlineBypassSession) && effectiveUid && cloudReady)}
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

  const rawNavItems: {
    id: PageView;
    label: string;
    icon: typeof LayoutDashboard | typeof SteeringWheelIcon;
    logoVariant?: ModuleLogoVariant;
    locked?: boolean;
  }[] = [
    { id: 'home', label: 'Dashboard', icon: LayoutDashboard, logoVariant: 'home' },
    ...(!isViewer && (canAccessAdminPanel || isAdminCardLocked)
      ? [
          {
            id: 'admin' as const,
            label: 'Admin',
            icon: ShieldCheck,
            logoVariant: 'admin' as const,
            locked: isAdminCardLocked,
          },
        ]
      : []),
    ...(isViewer
      ? [{ id: 'vehicle' as const, label: 'Vehicle', icon: SteeringWheelIcon, logoVariant: 'vehicle' as const }]
      : []),
    ...(!isViewer
      ? [{ id: 'inc' as const, label: 'Income', icon: LayoutDashboard, logoVariant: 'rev' as const }]
      : []),
    { id: 'mt', label: 'Maintenance', icon: LayoutDashboard, logoVariant: 'mt' },
    { id: 'docs', label: 'mParivahan', icon: LayoutDashboard, logoVariant: 'docs' },
    { id: 'due', label: 'Due List', icon: LayoutDashboard, logoVariant: 'due' },
    ...(!isViewer
      ? [
          { id: 'tracking' as const, label: 'Live Tracking', icon: MapPin, logoVariant: 'tracking' as const },
          { id: 'vehicle' as const, label: 'Vehicle', icon: SteeringWheelIcon, logoVariant: 'vehicle' as const },
        ]
      : []),
  ];
  const navItems = [
    ...rawNavItems.filter((item) => !item.locked),
    ...(isViewer ? [] : rawNavItems.filter((item) => item.locked)),
  ];

  const pendingDueTotal = Object.values(state.dr).reduce(
    (sum, entries) => sum + entries.filter((e) => !e.ok).length,
    0
  );

  const renderSidebarLinks = (
    navRef: RefObject<HTMLElement | null>,
    staggerOpen = false
  ) => (
    <nav
      ref={navRef}
      className="relative flex-1 px-3 py-4 space-y-1 overflow-y-auto overscroll-contain"
    >
      <span
        aria-hidden="true"
        className="nav-sliding-pill glass-btn-accent pointer-events-none absolute left-3 right-3 top-0 z-0 rounded-lg"
      />
      {navItems.map((item, idx) => {
        const Icon = item.icon;
        const active = highlightedNavPage === item.id;
        return (
          <button
            key={item.id}
            data-nav-id={item.id}
            type="button"
            onClick={(e) => handleSidebarNavClick(item.id, e)}
            style={
              staggerOpen
                ? {
                    transitionDelay: mobileNavOpen ? `${25 + idx * 14}ms` : '0ms',
                  }
                : undefined
            }
            className={`relative z-10 flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold whitespace-nowrap ${
              staggerOpen
                ? `transition-[transform,opacity,background-color,color] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    mobileNavOpen
                      ? 'translate-x-0 opacity-100'
                      : '-translate-x-3 opacity-0'
                  }`
                : 'transition-colors duration-200'
            } ${
              active
                ? 'text-[#0c1206]'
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
            {item.locked && (
              <Lock className="h-3.5 w-3.5 shrink-0 opacity-65" aria-label="Restricted" />
            )}
            {item.id === 'due' && isAdmin && pendingDueTotal > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-mono leading-none ${
                  active
                    ? 'bg-[#0c1206]/15 text-[#0c1206]'
                    : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                {pendingDueTotal}
              </span>
            )}
            {item.id === 'admin' && isAdmin && pendingAdminChanges.length > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-mono leading-none ${
                  active
                    ? 'bg-[#0c1206]/15 text-[#0c1206]'
                    : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                {pendingAdminChanges.length}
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
            className="flex flex-col justify-center text-left min-w-0 gap-1"
          >
            <span className="sr-only">Apna360</span>
            <ApnaAutoWordmark className="h-[15px] w-auto" />
            <span className="block text-[10px] font-semibold tracking-wide text-lime-700 dark:text-lime-300 leading-none truncate">
              Fleet Manager
            </span>
          </button>
        </div>
        {renderSidebarLinks(desktopNavRef)}
        <div className="p-4 border-t border-slate-200/70 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
          {isSuperAdmin
            ? 'Admin session active'
            : userRole === 'owner'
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
          if (e.target === e.currentTarget) {
            if (navSlideTimerRef.current !== null) {
              window.clearTimeout(navSlideTimerRef.current);
              navSlideTimerRef.current = null;
            }
            setPendingNavPage(null);
            setMobileNavOpen(false);
          }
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
            <div className="flex flex-col justify-center min-w-0 gap-1">
              <span className="sr-only">Apna360</span>
              <ApnaAutoWordmark className="h-[15px] w-auto" />
              <span className="block text-[10px] font-semibold text-lime-700 dark:text-lime-300 leading-none truncate">
                Fleet Manager
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (navSlideTimerRef.current !== null) {
                  window.clearTimeout(navSlideTimerRef.current);
                  navSlideTimerRef.current = null;
                }
                setPendingNavPage(null);
                setMobileNavOpen(false);
              }}
              aria-label="Close navigation"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {renderSidebarLinks(mobileNavListRef, true)}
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
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="compact" />
            {effectiveUid && (
              <NotificationCenter
                uid={effectiveUid}
                notifications={notifications}
                isViewer={isViewer}
                canSeeAdminAlerts={isSuperAdmin || realIsAdmin || isManager}
                privacyMode={privacyMode}
                onNavigate={navigate}
              />
            )}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={canManageUsers ? 'Admin Settings' : user?.email || accountDisplayName}
              className="pace-profile-chip inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all hover:brightness-110 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {canManageUsers ? (
                <>
                  <UserCheck className="pace-profile-chip-icon h-3.5 w-3.5 shrink-0" />
                  <span>Admin</span>
                </>
              ) : privacyMode ? (
                <>
                  <EyeOff className="pace-profile-chip-icon h-3.5 w-3.5 shrink-0" />
                  <span>Public</span>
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
          <SectionErrorBoundary
            key={`eb_${page}`}
            sectionName={page.toUpperCase()}
          >
          <div key={page} className="view-enter">
          {(page === 'home' ||
            (page === 'users' && !canManageUsers) ||
            (page === 'admin' && !canAccessAdminPanel) ||
            (isViewer && (page === 'inc' || page === 'rev' || page === 'quick' || page === 'tracking'))) && (
            <DashboardView
              state={state}
              currentYm={ym}
              isAdmin={isAdmin}
              isViewer={isViewer}
              isManager={isManager}
              canAccessAdmin={canAccessAdminPanel}
              adminCardLocked={isAdminCardLocked}
              canQuickEntry={canQuickEntry}
              pace={paceMetrics}
              privacyMode={privacyMode}
              onTogglePrivacyMode={togglePrivacyMode}
              pendingIncome={realIsAdmin ? pendingIncome : []}
              pendingMembers={isSuperAdmin ? pendingMembers : []}
              offlinePendingCount={offlineOutbox.length}
              syncingOutbox={syncingOutbox}
              onApprovePendingIncome={handleApprovePendingIncome}
              onRejectPendingIncome={handleRejectPendingIncome}
              onApproveMember={isSuperAdmin ? handleApproveMember : undefined}
              onSetMemberBlockStatus={isSuperAdmin ? handleSetMemberBlockStatus : undefined}
              onRemoveMember={isSuperAdmin ? handleRemoveMember : undefined}
              onNavigate={navigate}
              viewerName={accountDisplayName}
              viewerEmail={user?.email || cachedProfile?.email || ''}
              viewerUid={effectiveUid || ''}
              assignedVehicle={memberAssignedVehicle}
              bannerConfig={memberBannerConfig}
              onRegisterVehicleOnce={
                user && isViewer
                  ? async (vehicleKey) => {
                      await registerViewerVehicleOnceCloud(vehicleKey);
                      setMemberAssignedVehicle(vehicleKey);
                      pushFleetNotification(
                        'admin',
                        `${vehicleKey} · Viewer Linked`,
                        `${accountDisplayName} linked vehicle`,
                        { vehicle: vehicleKey }
                      );
                      setNoticeMsg(`Vehicle ${vehicleKey} registered to your account.`);
                    }
                  : undefined
              }
              vehicleLogs={vehicleLogs}
              notifications={notifications}
            />
          )}

          {page === 'quick' && !isViewer && (
            <QuickEntryView
              state={state}
              isAdmin={canQuickEntry}
              canQuickEntry={canQuickEntry}
              isOnline={isOnline}
              privacyMode={privacyMode}
              paceMix={paceMetrics.mix}
              pendingSubmissions={pendingIncome}
              offlineIncomeItems={offlineIncomeItems}
              onSubmitEntry={handleQuickSubmit}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'inc' && !isViewer && (
            <IncomeView
              state={state}
              ym={ym}
              isAdmin={canManageOps}
              privacyMode={privacyMode}
              pendingSubmissions={pendingIncome}
              offlineIncomeItems={offlineIncomeItems}
              onApprovePendingIncome={realIsAdmin ? handleApprovePendingIncome : undefined}
              onRejectPendingIncome={realIsAdmin ? handleRejectPendingIncome : undefined}
              onChangeYm={(nextYm) => {
                setYm(nextYm);
                logActivity(`Viewed Income (${nextYm})`, 'visit');
              }}
              onSetEntry={handleSetIncomeEntry}
              onSetDayEntries={handleSetDayEntries}
              onOpenRevenue={(event) => {
                const yr = Number(ym.slice(0, 4));
                if (Number.isFinite(yr) && yr > 2000) {
                  setFiscalYear(yr);
                }
                navigate('rev', { event, instant: true });
              }}
              onNotice={setNoticeMsg}
            />
          )}

          {page === 'rev' && !isViewer && (
            <RevenueView
              state={state}
              year={fiscalYear}
              privacyMode={privacyMode}
              paceMix={paceMetrics.mix}
              onChangeYear={(nextYear) => {
                setFiscalYear(nextYear);
                logActivity(`Viewed Revenue (${nextYear})`, 'visit');
              }}
              onOpenMonth={(targetYm, event) => {
                navigate('inc', { ym: targetYm, event, instant: true });
                logActivity(`Opened Income (${targetYm}) from Revenue`, 'visit');
              }}
              onOpenIncome={(event) => {
                navigate('inc', { ym, event, instant: true });
              }}
            />
          )}

          {page === 'mt' && (
            <MaintenanceView
              state={state}
              isAdmin={canManageOps}
              privacyMode={privacyMode}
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
              privacyMode={privacyMode}
              onSelectDriver={(driver) => {
                setActiveDriver(driver);
                logActivity(`Viewed Due List: ${driver}`, 'visit');
              }}
              onAddEntry={handleAddDueEntry}
              onUpdateEntry={(id, driver, entry) =>
                runCloudWrite(async () => {
                  await updateDueEntryCloud(id, driver, entry);
                  touchLocalUpdatedAt();
                  const parts = [
                    entry.du > 0 ? `Due ₹${formatCurrency(entry.du)}` : '',
                    entry.re > 0 ? `Rec ₹${formatCurrency(entry.re)}` : '',
                  ].filter(Boolean);
                  pushFleetNotification(
                    'due',
                    `${driver} · ${parts.join(', ') || 'Due Updated'}`,
                    `${formatEntryDateShort(entry.d)} · By ${getActorName()}`,
                    { amount: entry.du > 0 ? entry.du : entry.re || 0, dateStr: entry.d }
                  );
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
                  touchLocalUpdatedAt();
                  pushFleetNotification(
                    'due',
                    `${driver} · All Dues Approved`,
                    `By ${getActorName()}`
                  );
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
                  touchLocalUpdatedAt();
                  pushFleetNotification(
                    'due',
                    `${input.name} · Added to Due List`,
                    `By ${getActorName()}`
                  );
                  logActivity(`Registered Due person: ${input.name}`, 'entry');
                })
              }
              onRenamePerson={(oldName, newName) =>
                runCloudWrite(async () => {
                  await renameDriverCloud(oldName, newName, state);
                  touchLocalUpdatedAt();
                  pushFleetNotification(
                    'due',
                    `${oldName} → ${newName}`,
                    `Renamed in Due List · By ${getActorName()}`
                  );
                  logActivity(`Renamed Due person: ${oldName} → ${newName}`, 'entry');
                })
              }
              onDeletePerson={(name) =>
                runCloudWrite(async () => {
                  await deleteDriverCloud(name, state);
                  touchLocalUpdatedAt();
                  pushFleetNotification(
                    'due',
                    `${name} · Removed from Due List`,
                    `By ${getActorName()}`
                  );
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
              paceMix={paceMetrics.mix}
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

          {page === 'tracking' && !isViewer && (
            <LiveTrackingView state={state} paceMix={paceMetrics.mix} />
          )}

          {page === 'vehicle' && (
            <VehicleView
              state={state}
              vehicleLogs={vehicleLogs}
              uid={effectiveUid || 'guest'}
              isViewer={isViewer}
              canEdit={canManageOps}
              paceMix={paceMetrics.mix}
              onSaveVehicleLog={async (vehicleName, patch) => {
                const existingLog = vehicleLogs[makeVehicleLogKey(vehicleName)];
                await saveVehicleLogCloud(vehicleName, patch, existingLog);
                const actor = getActorName();
                if (patch.dayOverride) {
                  const dateStr = `${patch.dayOverride.ym}-${String(patch.dayOverride.day).padStart(2, '0')}`;
                  const statusLabel =
                    patch.dayOverride.status === 'full'
                      ? 'Full'
                      : patch.dayOverride.status === 'half'
                      ? 'Half'
                      : patch.dayOverride.status === 'leave'
                      ? 'Leave'
                      : patch.dayOverride.status === 'extra'
                      ? 'Extra'
                      : 'Cleared';
                  pushFleetNotification(
                    'vehicle',
                    `${vehicleName} · Marked ${statusLabel}`,
                    `${formatEntryDateShort(dateStr)} · By ${actor}`,
                    { vehicle: vehicleName, dateStr }
                  );
                } else {
                  const prevDriver = (existingLog?.currentDriver || '').trim();
                  const nextDriver =
                    patch.currentDriver !== undefined ? patch.currentDriver.trim() : prevDriver;
                  const prevPlate = (existingLog?.plateNumber || '').trim();
                  const nextPlate =
                    patch.plateNumber !== undefined ? patch.plateNumber.trim() : prevPlate;
                  if (patch.currentDriver !== undefined && nextDriver !== prevDriver) {
                    pushFleetNotification(
                      'vehicle',
                      `${vehicleName} · Driver Changed`,
                      `${nextDriver ? `Driver: ${nextDriver}` : 'Driver cleared'} · By ${actor}`,
                      { vehicle: vehicleName }
                    );
                  } else if (patch.plateNumber !== undefined && nextPlate !== prevPlate) {
                    pushFleetNotification(
                      'vehicle',
                      `${vehicleName} · Number Updated`,
                      `${nextPlate || vehicleName} · By ${actor}`,
                      { vehicle: vehicleName }
                    );
                  }
                }
                logActivity(
                  patch.dayOverride
                    ? `Updated Vehicle ${vehicleName} day record`
                    : `Updated Vehicle ${vehicleName} details`,
                  'admin',
                  patch.dayOverride
                    ? `${patch.dayOverride.ym} Day ${patch.dayOverride.day}`
                    : patch.currentDriver
                    ? `Driver: ${patch.currentDriver}`
                    : undefined
                );
              }}
            />
          )}

          {page === 'users' && canManageUsers && user && (
            <UsersView
              members={members}
              currentUserUid={user.uid}
              ownerName={accountDisplayName}
              ownerEmail={user.email || ''}
              paceMix={paceMetrics.mix}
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
                  pushFleetNotification(
                    'admin',
                    `${displayName} · Role Changed`,
                    `Now ${label} · By ${getActorName()}`
                  );
                  setNoticeMsg(`Approved ${displayName} as ${label}.`);
                })
              }
              onToggleAdminPanelAccess={(memberUid, displayName, allowed) =>
                runCloudWrite(async () => {
                  await updateFleetMemberAdminAccessCloud(memberUid, allowed);
                  logActivity(
                    `${allowed ? 'Allowed' : 'Blocked'} Admin Panel access for ${displayName}`,
                    'admin',
                    `UID: ${memberUid}`
                  );
                  pushFleetNotification(
                    'admin',
                    `${displayName} · Admin ${allowed ? 'On' : 'Off'}`,
                    `By ${getActorName()}`
                  );
                  setNoticeMsg(
                    `Admin Panel ${allowed ? 'allowed' : 'blocked'} for ${displayName}.`
                  );
                })
              }
              onApproveMember={handleApproveMember}
              onSetMemberBlockStatus={handleSetMemberBlockStatus}
              onRemoveMember={handleRemoveMember}
            />
          )}

          {page === 'users' && canManageUsers && !user && (
            <div className="glass-panel rounded-2xl p-8 text-center space-y-2.5 max-w-md mx-auto">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
                <Users className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                User Management Requires Internet
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Connect to the internet to view fleet members or update User roles. All local income, maintenance, and due ledgers remain available offline.
              </p>
            </div>
          )}

          {page === 'admin' && canAccessAdminPanel && !adminUnlocked && effectiveUid && (
            <AdminLockGate
              uid={effectiveUid}
              userName={user?.displayName || cachedProfile?.displayName}
              userEmail={user?.email || cachedProfile?.email}
              roleLabel={isSuperAdmin ? 'Admin' : 'Owner'}
              onUnlock={handleUnlockAdmin}
              onBack={() => navigate('home')}
            />
          )}

          {page === 'admin' && canAccessAdminPanel && adminUnlocked && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 px-3.5 py-2">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>
                    {isSuperAdmin ? 'Admin Panel' : 'Owner Admin Panel'} unlocked — changes save immediately
                  </span>
                </span>
                <button
                  type="button"
                  onClick={lockAdminImmediately}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5 text-emerald-500" />
                  <span>Lock Panel</span>
                </button>
              </div>

              <PendingAdminChangesPanel
                items={pendingAdminChanges}
                isOwner={realIsAdmin}
                onApprove={async (item) => {
                  const p = item.payload || {};
                  try {
                    switch (item.actionType) {
                      case 'update_target': {
                        const nextTarget = Number(p.nextTarget) || 0;
                        const cleanYm =
                          typeof p.effectiveYm === 'string' && /^\d{4}-\d{2}$/.test(p.effectiveYm)
                            ? p.effectiveYm
                            : getLocalYm();
                        const nextHistory = { ...targetHistory };
                        const hasEarlier = Object.keys(nextHistory).some((k) => k < cleanYm);
                        if (!hasEarlier && !nextHistory['2000-01'] && cleanYm > '2000-01') {
                          nextHistory['2000-01'] = target;
                        }
                        nextHistory[cleanYm] = nextTarget;
                        const resolvedCurrentTarget = getTargetForMonth(
                          getLocalYm(),
                          nextTarget,
                          nextHistory
                        );
                        await updateFleetConfigCloud({
                          target: resolvedCurrentTarget,
                          targetHistory: nextHistory,
                        });
                        break;
                      }
                      case 'delete_target_milestone': {
                        const ymKey = String(p.ymKey || '');
                        const nextHistory = { ...targetHistory };
                        delete nextHistory[ymKey];
                        const remainingKeys = Object.keys(nextHistory).sort();
                        const fallback =
                          remainingKeys.length > 0 ? nextHistory[remainingKeys[0]] : target;
                        const resolvedCurrentTarget = getTargetForMonth(
                          getLocalYm(),
                          fallback,
                          nextHistory
                        );
                        await updateFleetConfigCloud({
                          target: resolvedCurrentTarget,
                          targetHistory: nextHistory,
                        });
                        break;
                      }
                      case 'onboard_vehicle': {
                        await onboardVehicleCloud({
                          name: String(p.name || ''),
                          dailyAmount: Number(p.dailyAmount) || 0,
                          autoSetupAll: Boolean(p.autoSetupAll),
                          startKm: typeof p.startKm === 'number' ? p.startKm : undefined,
                          openingDue: typeof p.openingDue === 'number' ? p.openingDue : undefined,
                          initialIncomeAmount:
                            typeof p.initialIncomeAmount === 'number'
                              ? p.initialIncomeAmount
                              : undefined,
                          initialIncomeDate:
                            typeof p.initialIncomeDate === 'string'
                              ? p.initialIncomeDate
                              : undefined,
                          linkedGmail:
                            typeof p.linkedGmail === 'string' ? p.linkedGmail : undefined,
                          trackingUrl:
                            typeof p.trackingUrl === 'string' ? p.trackingUrl : undefined,
                          currentState: state,
                        });
                        break;
                      }
                      case 'exchange_vehicle': {
                        await exchangeVehicleCloud(
                          String(p.oldName || ''),
                          String(p.newName || ''),
                          Number(p.newDailyAmount) || 0,
                          state,
                          typeof p.linkedGmail === 'string' ? p.linkedGmail : undefined,
                          typeof p.trackingUrl === 'string' ? p.trackingUrl : undefined
                        );
                        break;
                      }
                      case 'save_vehicle_tracking': {
                        await saveVehicleTrackingCloud(
                          String(p.vehicleName || ''),
                          String(p.linkedGmail || ''),
                          String(p.trackingUrl || '')
                        );
                        break;
                      }
                      case 'toggle_vehicle_active': {
                        const idx = Number(p.index);
                        const next = [...state.veh];
                        if (next[idx]) {
                          next[idx] = {
                            ...next[idx],
                            active: typeof p.nextActive === 'boolean' ? p.nextActive : next[idx].active === false,
                          };
                          await updateFleetConfigCloud({ veh: next });
                        }
                        break;
                      }
                      case 'delete_vehicle': {
                        await deleteVehicleCloud(
                          String(p.vehName || ''),
                          Boolean(p.deleteHistory),
                          state
                        );
                        break;
                      }
                      case 'set_income_cell': {
                        const targetYm = String(p.ym || '');
                        const dayNum = Number(p.day) || 1;
                        const vehStr = String(p.vehicle || '');
                        const amtVal = p.amount === null ? null : Number(p.amount);
                        await saveIncomeCellCloud(
                          targetYm,
                          dayNum,
                          vehStr,
                          amtVal,
                          workspaceCore.inc[targetYm]
                        );
                        if (uid && amtVal !== null && amtVal > 0) {
                          void tryAutoAppendIncomeToSheet({
                            uid,
                            ym: targetYm,
                            day: dayNum,
                            vehicle: vehStr,
                            amount: amtVal,
                            source: 'Admin Approved',
                          });
                        }
                        break;
                      }
                      case 'clear_income_month': {
                        await clearIncomeMonthCloud(String(p.ym || ''));
                        break;
                      }
                      case 'add_maintenance': {
                        await addMaintenanceCloud(p.entry as MaintenanceEntry);
                        break;
                      }
                      case 'update_maintenance': {
                        await updateMaintenanceCloud(
                          String(p.id || ''),
                          p.entry as MaintenanceEntry
                        );
                        break;
                      }
                      case 'delete_maintenance': {
                        await deleteMaintenanceCloud(String(p.id || ''));
                        break;
                      }
                      case 'add_due_entry': {
                        await addDueEntryCloud(
                          String(p.driver || ''),
                          p.entry as DueEntry,
                          true
                        );
                        break;
                      }
                      case 'update_due_entry': {
                        await updateDueEntryCloud(
                          String(p.id || ''),
                          String(p.driver || ''),
                          p.entry as DueEntry
                        );
                        break;
                      }
                      case 'approve_due_entry': {
                        await approveDueEntryCloud(String(p.id || ''));
                        break;
                      }
                      case 'delete_due_entry': {
                        await deleteDueEntryCloud(String(p.id || ''));
                        break;
                      }
                      case 'add_driver': {
                        await registerDuePersonCloud({
                          ...(p.input as DuePersonRegistrationInput),
                          currentState: state,
                        });
                        break;
                      }
                      case 'rename_driver': {
                        await renameDriverCloud(
                          String(p.oldDriver || ''),
                          String(p.newDriver || ''),
                          state
                        );
                        break;
                      }
                      case 'delete_driver': {
                        await deleteDriverCloud(String(p.driverName || ''), state);
                        break;
                      }
                      case 'delete_doc_record': {
                        await deleteVehicleDocCloud(String(p.key || ''));
                        break;
                      }
                      case 'update_quick_entry': {
                        await updateFleetConfigCloud({ qf: p.qf as QuickEntryConfig });
                        break;
                      }
                    }
                    await resolvePendingAdminChangeCloud(item.id, 'approved');
                    touchLocalUpdatedAt();
                    pushFleetNotification(
                      'admin',
                      'Change Approved',
                      `${item.summary} · By ${getActorName()}`
                    );
                    logActivity(`Approved Manager change: ${item.summary}`, 'admin');
                    setNoticeMsg(`Approved and applied: ${item.summary}`);
                  } catch (err) {
                    setNoticeMsg(
                      err instanceof Error ? err.message : 'Failed to apply approved change.'
                    );
                  }
                }}
                onReject={async (item) => {
                  try {
                    await resolvePendingAdminChangeCloud(item.id, 'rejected');
                    pushFleetNotification(
                      'admin',
                      'Change Rejected',
                      `${item.summary} · By ${getActorName()}`
                    );
                    logActivity(`Rejected Manager change: ${item.summary}`, 'admin');
                    setNoticeMsg(`Rejected request: ${item.summary}`);
                  } catch (err) {
                    setNoticeMsg(
                      err instanceof Error ? err.message : 'Failed to reject request.'
                    );
                  }
                }}
              />

              <AdminView
              state={state}
              uid={effectiveUid || 'anon'}
              isOwner={realIsAdmin}
              isSuperAdmin={canManageUsers}
              paceMix={paceMetrics.mix}
              members={members}
              currentUserUid={user?.uid || ''}
              ownerName={accountDisplayName}
              ownerEmail={user?.email || ''}
              hasOnlineUser={Boolean(user)}
              onChangeMemberRole={(memberUid, displayName, nextRole) =>
                runCloudWrite(async () => {
                  await updateFleetMemberRoleCloud(memberUid, nextRole);
                  const label =
                    nextRole === 'owner'
                      ? 'Owner'
                      : nextRole === 'manager'
                      ? 'Manager'
                      : 'General (View Only)';
                  logActivity(`Approved ${displayName} as ${label}`, 'admin', `UID: ${memberUid}`);
                  pushFleetNotification(
                    'admin',
                    `${displayName} · Role Changed`,
                    `Now ${label} · By ${getActorName()}`
                  );
                  setNoticeMsg(`Approved ${displayName} as ${label}.`);
                })
              }
              onToggleMemberAdminPanelAccess={(memberUid, displayName, allowed) =>
                runCloudWrite(async () => {
                  await updateFleetMemberAdminAccessCloud(memberUid, allowed);
                  logActivity(
                    `${allowed ? 'Allowed' : 'Blocked'} Admin Panel access for ${displayName}`,
                    'admin',
                    `UID: ${memberUid}`
                  );
                  pushFleetNotification(
                    'admin',
                    `${displayName} · Admin ${allowed ? 'On' : 'Off'}`,
                    `By ${getActorName()}`
                  );
                  setNoticeMsg(
                    `Admin Panel ${allowed ? 'allowed' : 'blocked'} for ${displayName}.`
                  );
                })
              }
              onApproveMember={handleApproveMember}
              onSetMemberBlockStatus={handleSetMemberBlockStatus}
              onRemoveMember={handleRemoveMember}
              onSaveMemberBanner={(memberUid, displayName, params) =>
                runCloudWrite(async () => {
                  await updateMemberBannerSettingsCloud(memberUid, params);
                  logActivity(
                    `Updated Dashboard banner for ${displayName}`,
                    'admin',
                    params.assignedVehicle
                      ? `Locked vehicle: ${params.assignedVehicle}`
                      : 'Vehicle unlocked'
                  );
                  pushFleetNotification(
                    'admin',
                    `Banner Updated · ${displayName}`,
                    `${params.assignedVehicle ? `Locked to ${params.assignedVehicle}` : 'Vehicle unlocked'} · By ${getActorName()}`,
                    { vehicle: params.assignedVehicle || undefined }
                  );
                  setNoticeMsg(
                    `Banner updated for ${displayName}${
                      params.assignedVehicle ? ` (locked to ${params.assignedVehicle})` : ' (vehicle unlocked)'
                    }.`
                  );
                })
              }
              backupSnapshots={backupSnapshots}
              backupLatestAt={backupHealth.latestBackupAt}
              backupLatestUpdatedAt={backupHealth.latestUpdatedAt}
              backupLatestSource={backupHealth.latestSource}
              backupLatestTrigger={backupHealth.latestTrigger}
              autoBackup2Am={autoBackup2Am}
              backupMissedRun={backupHealth.missedScheduledRun}
              next2AmLabel={backupHealth.next2AmLabel}
              backupBusy={backupBusy}
              onToggleAutoBackup2Am={handleToggleAutoBackup2Am}
              onCreateBackupSnapshot={() => {
                if (!realIsAdmin) {
                  setNoticeMsg('Only the Owner can create cloud backup snapshots.');
                  return;
                }
                void createBackupSnapshot('manual').then((res) => {
                  pushFleetNotification(
                    'admin',
                    'Backup Saved',
                    `${res.source === 'cloud' ? 'Cloud-synced' : 'Local'} · By ${getActorName()}`
                  );
                  setNoticeMsg(
                    `Backup snapshot saved (${res.source === 'cloud' ? 'Cloud-synced' : 'Local-only'}).`
                  );
                });
              }}
              onRestoreBackupState={(nextState, label) => {
                if (!realIsAdmin) {
                  setNoticeMsg('Only the Owner can restore backups.');
                  return;
                }
                handleRestoreBackupState(nextState, label);
                pushFleetNotification(
                  'admin',
                  'Backup Restored',
                  `${label} · By ${getActorName()}`
                );
              }}
              onDeleteBackupSnapshot={(snap) => {
                if (!realIsAdmin) {
                  setNoticeMsg('Only the Owner can delete backup snapshots.');
                  return;
                }
                handleDeleteBackupSnapshot(snap);
              }}
              onPreResetBackup={async (reason) => {
                if (!realIsAdmin) return;
                await createBackupSnapshot('pre_reset', '', reason);
              }}
              onUpdateTarget={(nextTarget, effectiveYm) => {
                const cleanYm = /^\d{4}-\d{2}$/.test(effectiveYm)
                  ? effectiveYm
                  : getLocalYm();
                if (!realIsAdmin) {
                  runCloudWrite(async () => {
                    await submitPendingAdminChangeCloud({
                      actionType: 'update_target',
                      summary: `Update Monthly Target to Rs ${formatCurrency(nextTarget)} from ${cleanYm}`,
                      payload: { nextTarget, effectiveYm: cleanYm },
                      submittedByName: accountDisplayName || 'Manager',
                      submittedRole: 'manager',
                    });
                    pushFleetNotification(
                      'admin',
                      'Manager Change Request',
                      `Target ₹${formatCurrency(nextTarget)} (${cleanYm}) · By ${getActorName()}`,
                      { amount: nextTarget }
                    );
                    setNoticeMsg(
                      'Monthly Target request sent to Owner for approval. Live target will not change until approved.'
                    );
                  });
                  return;
                }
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
                  touchLocalUpdatedAt();
                  pushFleetNotification(
                    'admin',
                    `Target · ₹${formatCurrency(nextTarget)}`,
                    `From ${cleanYm} · By ${getActorName()}`,
                    { amount: nextTarget }
                  );
                  logActivity(
                    `Updated Monthly Target: Rs ${nextTarget} from ${cleanYm}`,
                    'admin',
                    `Historical months before ${cleanYm} preserved`
                  );
                  setNoticeMsg(`Monthly Target saved: Rs ${formatCurrency(nextTarget)} from ${cleanYm}.`);
                });
              }}
              onDeleteTargetMilestone={(ymKey) => {
                if (!realIsAdmin) {
                  runCloudWrite(async () => {
                    await submitPendingAdminChangeCloud({
                      actionType: 'delete_target_milestone',
                      summary: `Remove Monthly Target milestone (${ymKey})`,
                      payload: { ymKey },
                      submittedByName: accountDisplayName || 'Manager',
                      submittedRole: 'manager',
                    });
                    pushFleetNotification(
                      'admin',
                      'Manager Change Request',
                      `Remove Target (${ymKey}) · By ${getActorName()}`
                    );
                    setNoticeMsg('Request sent to Owner for approval.');
                  });
                  return;
                }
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
                  touchLocalUpdatedAt();
                  pushFleetNotification(
                    'admin',
                    `Target Removed · ${ymKey}`,
                    `By ${getActorName()}`
                  );
                  logActivity(`Removed Monthly Target milestone (${ymKey})`, 'admin');
                });
              }}
              onSaveVehicleTracking={(vehicleName, linkedGmail, trackingUrl) => {
                if (!realIsAdmin) {
                  runCloudWrite(async () => {
                    await submitPendingAdminChangeCloud({
                      actionType: 'save_vehicle_tracking',
                      summary: `Update Live Tracking link for ${vehicleName}`,
                      payload: { vehicleName, linkedGmail, trackingUrl },
                      submittedByName: accountDisplayName || 'Manager',
                      submittedRole: 'manager',
                    });
                    pushFleetNotification(
                      'admin',
                      'Manager Change Request',
                      `Tracking link for ${vehicleName} · By ${getActorName()}`,
                      { vehicle: vehicleName }
                    );
                    setNoticeMsg('Tracking link update sent to Owner for approval.');
                  });
                  return;
                }
                runCloudWrite(async () => {
                  await saveVehicleTrackingCloud(
                    vehicleName,
                    linkedGmail,
                    trackingUrl
                  );
                  touchLocalUpdatedAt();
                  pushFleetNotification(
                    'admin',
                    `${vehicleName} · Tracking Updated`,
                    `By ${getActorName()}`,
                    { vehicle: vehicleName }
                  );
                  logActivity(
                    `Updated Live Tracking: ${vehicleName}`,
                    'admin',
                    linkedGmail || (trackingUrl ? 'Tracking URL updated' : 'Cleared')
                  );
                });
              }}
              onSetIncomeCell={(targetYm, day, vehicle, amount) => {
                if (!realIsAdmin) {
                  runCloudWrite(async () => {
                    await submitPendingAdminChangeCloud({
                      actionType: 'set_income_cell',
                      summary:
                        amount === null
                          ? `Clear income for ${vehicle} on ${day} (${targetYm})`
                          : `Set income for ${vehicle} on ${day} (${targetYm}) to Rs ${formatCurrency(amount)}`,
                      payload: { ym: targetYm, day, vehicle, amount },
                      submittedByName: accountDisplayName || 'Manager',
                      submittedRole: 'manager',
                    });
                    pushFleetNotification(
                      'admin',
                      'Manager Change Request',
                      `${vehicle} income edit (${targetYm}-${String(day).padStart(2, '0')}) · By ${getActorName()}`,
                      { vehicle }
                    );
                    setNoticeMsg('Income change sent to Owner for approval.');
                  });
                  return;
                }
                handleSetIncomeEntry(targetYm, day, vehicle, amount);
              }}
              onClearIncomeMonth={(targetYm) => {
                if (!realIsAdmin) {
                  runCloudWrite(async () => {
                    await submitPendingAdminChangeCloud({
                      actionType: 'clear_income_month',
                      summary: `Clear all income entries for ${targetYm}`,
                      payload: { ym: targetYm },
                      submittedByName: accountDisplayName || 'Manager',
                      submittedRole: 'manager',
                    });
                    pushFleetNotification(
                      'admin',
                      'Manager Change Request',
                      `Clear ${targetYm} income · By ${getActorName()}`
                    );
                    setNoticeMsg('Clear month request sent to Owner for approval.');
                  });
                  return;
                }
                runCloudWrite(async () => {
                  await clearIncomeMonthCloud(targetYm);
                  pushFleetNotification(
                    'admin',
                    `${targetYm} · Income Cleared`,
                    `By ${getActorName()}`
                  );
                });
              }}
              onUpdateQuickEntry={(nextQf: QuickEntryConfig) => {
                if (!realIsAdmin) {
                  runCloudWrite(async () => {
                    await submitPendingAdminChangeCloud({
                      actionType: 'update_quick_entry',
                      summary: `Update Quick Entry presets (${nextQf.v.length} vehicles, ${nextQf.a.length} amounts)`,
                      payload: { qf: nextQf },
                      submittedByName: accountDisplayName || 'Manager',
                      submittedRole: 'manager',
                    });
                    pushFleetNotification(
                      'admin',
                      'Manager Change Request',
                      `Quick buttons update · By ${getActorName()}`
                    );
                    setNoticeMsg('Quick Entry preset change sent to Owner for approval.');
                  });
                  return;
                }
                runCloudWrite(async () => {
                  await updateFleetConfigCloud({ qf: nextQf });
                  pushFleetNotification(
                    'admin',
                    'Quick Buttons Updated',
                    `${nextQf.v.length} vehicles · ${nextQf.a.length} amounts · By ${getActorName()}`
                  );
                });
              }}
              onConfirm={(message, action) => setConfirmState({ message, action })}
              onNotice={setNoticeMsg}
            />
            </div>
          )}
          </div>
          </SectionErrorBoundary>
        </main>
      </div>

      {/* Dialogs */}
      <LoginModal
        open={loginOpen && !effectiveUid}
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
        userName={user?.displayName || cachedProfile?.displayName}
        userEmail={user?.email || cachedProfile?.email}
        privacyMode={privacyMode}
        onTogglePrivacyMode={togglePrivacyMode}
        onOpenBackupManager={() => setBackupModalOpen(true)}
        backupSummary={{
          latestBackupAt: backupHealth.latestBackupAt,
          latestUpdatedAt: backupHealth.latestUpdatedAt,
          latestSource: backupHealth.latestSource,
          autoBackup2Am,
          missedScheduledRun: backupHealth.missedScheduledRun,
        }}
        onToggleAutoBackup2Am={handleToggleAutoBackup2Am}
        onQuickBackupNow={() => {
          void createBackupSnapshot('manual').then((res) => {
            setNoticeMsg(
              `Backup snapshot saved (${res.source === 'cloud' ? 'Cloud-synced' : 'Local-only'}).`
            );
          });
        }}
        backupBusy={backupBusy}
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
        onSwitchAccount={() => {
          void handleSwitchAccount();
        }}
        lastAccountRole={lastAccountRole}
        onLogout={handleSignOut}
        onNavigate={navigate}
        onNotice={setNoticeMsg}
      />

      <Modal
        open={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        title="Backup, Export & Safe Restore"
        maxWidthClass="max-w-3xl"
      >
        <BackupManagerPanel
          state={state}
          snapshots={backupSnapshots}
          latestBackupAt={backupHealth.latestBackupAt}
          latestUpdatedAt={backupHealth.latestUpdatedAt}
          latestSource={backupHealth.latestSource}
          latestTrigger={backupHealth.latestTrigger}
          autoBackup2Am={autoBackup2Am}
          missedScheduledRun={backupHealth.missedScheduledRun}
          next2AmLabel={backupHealth.next2AmLabel}
          isAdmin={isAdmin}
          busy={backupBusy}
          onToggleAutoBackup2Am={handleToggleAutoBackup2Am}
          onCreateSnapshot={() => {
            void createBackupSnapshot('manual').then((res) => {
              setNoticeMsg(
                `Backup snapshot saved (${res.source === 'cloud' ? 'Cloud-synced' : 'Local-only'}).`
              );
            });
          }}
          onRestoreState={handleRestoreBackupState}
          onDeleteSnapshot={handleDeleteBackupSnapshot}
          onNotice={setNoticeMsg}
        />
      </Modal>

      {liveToast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm w-[calc(100vw-2rem)] modal-panel-in">
          <div className="glass-panel rounded-xl p-3.5 shadow-xl flex items-center gap-3">
            <ApnaAutoLogo size="sm" paceMix={paceMetrics.mix} className="shrink-0" />
            <button
              type="button"
              onClick={(e) => {
                const targetToast = liveToast;
                setLiveToast(null);
                navigate(targetToast.page, { ym: targetToast.ym, event: e });
              }}
              className="flex-1 text-left min-w-0 cursor-pointer"
            >
              <p className="text-xs font-bold tracking-wide text-slate-900 dark:text-slate-100 truncate">
                {privacyMode ? 'Apna360' : liveToast.title}
              </p>
              {!privacyMode && liveToast.body && (
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                  {liveToast.body}
                </p>
              )}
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
        title={confirmState?.title}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        onConfirm={() => {
          confirmState?.action();
          setConfirmState(null);
        }}
        onCancel={() => setConfirmState(null)}
      />

      {!(
        page === 'home' ||
        (page === 'users' && !canManageUsers) ||
        (page === 'admin' && !canAccessAdminPanel) ||
        (isViewer && (page === 'inc' || page === 'rev' || page === 'quick' || page === 'tracking'))
      ) && (
        <OfflineIndicator pendingSyncCount={offlineOutbox.length} syncing={syncingOutbox} />
      )}
    </div>
  );
}
