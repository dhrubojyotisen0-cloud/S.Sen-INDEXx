import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pencil,
  Trash2,
  ExternalLink,
  Users,
  ChevronRight,
  Plus,
} from 'lucide-react';
import type {
  AppState,
  BackupSource,
  BackupTrigger,
  FleetBackupSnapshot,
  FleetMemberRecord,
  QuickEntryConfig,
  UserRole,
  ViewerBannerConfig,
} from '../types/fleet';
import {
  MONTHS,
  formatCurrency,
  getLocalYm,
  getTargetForMonth,
  ikey,
} from '../data/seed';
import {
  buildFindHubAccountUrl,
  classifyTrackingLinkKind,
  FIND_HUB_BASE_URL,
  isValidEmailHint,
  normalizeSafeTrackingUrl,
  resolveVehicleTrackingLink,
  sanitizeLinkedGmail,
} from '../utils/trackingUrl';
import { Modal } from './Modal';
import { BackupManagerPanel } from './BackupManagerPanel';
import { GoogleSheetsBackupPanel } from './GoogleSheetsBackupPanel';
import { StorageAnalyticsPanel } from './StorageAnalyticsPanel';
import { ModuleLogo, type ModuleLogoVariant } from './ModuleLogo';
import { UsersView } from './UsersView';
import { ViewerBannerAdminPanel } from './ViewerBannerAdminPanel';
import { pushBackOverlay } from '../utils/appHistory';

type AdminBoardId = 'inc' | 'rev' | 'tracking' | 'quick' | 'backup' | 'users' | 'banner';

interface AdminViewProps {
  state: AppState;
  uid?: string;
  isOwner?: boolean;
  isSuperAdmin?: boolean;
  paceMix?: number;
  members?: FleetMemberRecord[];
  currentUserUid?: string;
  ownerName?: string;
  ownerEmail?: string;
  hasOnlineUser?: boolean;
  onChangeMemberRole?: (memberUid: string, displayName: string, nextRole: UserRole) => void;
  onToggleMemberAdminPanelAccess?: (memberUid: string, displayName: string, allowed: boolean) => void;
  onApproveMember?: (memberUid: string, displayName: string, role: UserRole) => void;
  onSetMemberBlockStatus?: (memberUid: string, displayName: string, blocked: boolean) => void;
  onRemoveMember?: (memberUid: string, displayName: string) => void;
  onSaveMemberBanner?: (
    memberUid: string,
    displayName: string,
    params: { assignedVehicle: string; bannerConfig: ViewerBannerConfig }
  ) => void;
  backupSnapshots: FleetBackupSnapshot[];
  backupLatestAt: number | null;
  backupLatestUpdatedAt: number | null;
  backupLatestSource: BackupSource | 'none';
  backupLatestTrigger: BackupTrigger | null;
  autoBackup2Am: boolean;
  backupMissedRun: boolean;
  next2AmLabel: string;
  backupBusy?: boolean;
  onToggleAutoBackup2Am: () => void;
  onCreateBackupSnapshot: () => void;
  onRestoreBackupState: (nextState: AppState, label: string) => void;
  onDeleteBackupSnapshot: (snapshot: FleetBackupSnapshot) => void;
  onPreResetBackup?: (reason: string) => Promise<void> | void;
  onUpdateTarget: (target: number, effectiveYm: string) => void;
  onDeleteTargetMilestone?: (ymKey: string) => void;
  onSaveVehicleTracking: (
    vehicleName: string,
    linkedGmail: string,
    trackingUrl: string
  ) => void;
  onSetIncomeCell: (ym: string, day: number, vehicle: string, amount: number | null) => void;
  onClearIncomeMonth: (ym: string) => void;
  onUpdateQuickEntry: (qf: QuickEntryConfig) => void;
  onConfirm: (msg: string, action: () => void) => void;
  onNotice: (msg: string) => void;
}

const BOARD_USAGE_PREFIX = 'va_admin_board_usage_v1_';

interface BoardUsageEntry {
  count: number;
  lastUsed: number;
}

type BoardUsageMap = Partial<Record<AdminBoardId, BoardUsageEntry>>;

function loadBoardUsage(uid: string): BoardUsageMap {
  try {
    const cleanUid = (uid || 'anon').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'anon';
    const raw = localStorage.getItem(`${BOARD_USAGE_PREFIX}${cleanUid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: BoardUsageMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v && typeof v === 'object') {
        const entry = v as { count?: unknown; lastUsed?: unknown };
        const count = Number(entry.count);
        const lastUsed = Number(entry.lastUsed);
        if (Number.isFinite(count) && count > 0 && Number.isFinite(lastUsed) && lastUsed > 0) {
          out[k as AdminBoardId] = { count, lastUsed };
        }
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveBoardUsage(uid: string, map: BoardUsageMap): void {
  try {
    const cleanUid = (uid || 'anon').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'anon';
    localStorage.setItem(`${BOARD_USAGE_PREFIX}${cleanUid}`, JSON.stringify(map));
  } catch {
    // Ignore storage write errors
  }
}

function getBoardScore(entry: BoardUsageEntry | undefined, nowMs: number): number {
  if (!entry || entry.count <= 0) return 0;
  const daysSince = Math.max(0, (nowMs - entry.lastUsed) / 86_400_000);
  const recencyWeight = 1 / (1 + daysSince / 7);
  return entry.count * recencyWeight;
}

export function AdminView({
  state,
  uid = 'anon',
  isOwner = true,
  isSuperAdmin = false,
  paceMix,
  members = [],
  currentUserUid = '',
  ownerName = '',
  ownerEmail = '',
  hasOnlineUser = false,
  onChangeMemberRole,
  onToggleMemberAdminPanelAccess,
  onApproveMember,
  onSetMemberBlockStatus,
  onRemoveMember,
  onSaveMemberBanner,
  backupSnapshots,
  backupLatestAt,
  backupLatestUpdatedAt,
  backupLatestSource,
  backupLatestTrigger,
  autoBackup2Am,
  backupMissedRun,
  next2AmLabel,
  backupBusy = false,
  onToggleAutoBackup2Am,
  onCreateBackupSnapshot,
  onRestoreBackupState,
  onDeleteBackupSnapshot,
  onPreResetBackup,
  onUpdateTarget,
  onDeleteTargetMilestone,
  onSaveVehicleTracking,
  onSetIncomeCell,
  onClearIncomeMonth,
  onUpdateQuickEntry,
  onConfirm,
  onNotice,
}: AdminViewProps) {
  const currentYmDefault = getLocalYm();
  const [cy, cm] = currentYmDefault.split('-').map(Number);

  // Track how often and how recently each board is opened so most-used floats to the top
  const [boardUsage, setBoardUsage] = useState<BoardUsageMap>(() => loadBoardUsage(uid));
  useEffect(() => {
    setBoardUsage(loadBoardUsage(uid));
  }, [uid]);

  // Active focused board editor (null = organized overview list)
  const [activeBoard, setActiveBoard] = useState<AdminBoardId | null>(null);

  useEffect(() => {
    if (!isOwner && activeBoard !== null) {
      setActiveBoard(null);
    }
  }, [isOwner, activeBoard]);

  // Push a history entry while an Admin sub-section is open so device/browser Back
  // returns to the Admin Panel dashboard first instead of jumping straight to the main Dashboard.
  const isBoardOpen = isOwner && activeBoard !== null;
  useEffect(() => {
    if (!isBoardOpen) return;
    return pushBackOverlay(() => {
      setActiveBoard(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, [isBoardOpen]);

  const openBoard = (id: AdminBoardId) => {
    if (!isOwner) return;
    setBoardUsage((prev) => {
      const existing = prev[id];
      const next: BoardUsageMap = {
        ...prev,
        [id]: {
          count: (existing?.count || 0) + 1,
          lastUsed: Date.now(),
        },
      };
      saveBoardUsage(uid, next);
      return next;
    });
    setActiveBoard(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Monthly Target (Revenue board)
  const [targetEffectiveYm, setTargetEffectiveYm] = useState(currentYmDefault);
  const [targetInput, setTargetInput] = useState(() =>
    String(getTargetForMonth(currentYmDefault, state.target, state.targetHistory))
  );
  useEffect(() => {
    setTargetInput(
      String(getTargetForMonth(targetEffectiveYm, state.target, state.targetHistory))
    );
  }, [targetEffectiveYm, state.target, state.targetHistory]);

  // Inline Live Tracking & JioTag Configuration Drafts
  const lastSyncedTrackingRef = useRef<
    Record<string, { linkedGmail: string; trackingUrl: string }>
  >({});
  const [trackingDrafts, setTrackingDrafts] = useState<
    Record<string, { linkedGmail: string; trackingUrl: string }>
  >(() => {
    const initial: Record<string, { linkedGmail: string; trackingUrl: string }> = {};
    state.veh
      .filter((v) => v && v.n && v.n !== 'Other')
      .forEach((v) => {
        const entry = {
          linkedGmail: v.linkedGmail || '',
          trackingUrl: v.trackingUrl || '',
        };
        initial[v.n] = entry;
        lastSyncedTrackingRef.current[v.n] = entry;
      });
    return initial;
  });

  useEffect(() => {
    setTrackingDrafts((prev) => {
      const next: Record<string, { linkedGmail: string; trackingUrl: string }> = {};
      const nextSynced: Record<string, { linkedGmail: string; trackingUrl: string }> = {};
      state.veh
        .filter((v) => v && v.n && v.n !== 'Other')
        .forEach((v) => {
          const remote = {
            linkedGmail: v.linkedGmail || '',
            trackingUrl: v.trackingUrl || '',
          };
          const prevSynced = lastSyncedTrackingRef.current[v.n];
          const serverChanged =
            !prevSynced ||
            prevSynced.linkedGmail !== remote.linkedGmail ||
            prevSynced.trackingUrl !== remote.trackingUrl;
          next[v.n] = serverChanged || !prev[v.n] ? remote : prev[v.n];
          nextSynced[v.n] = remote;
        });
      lastSyncedTrackingRef.current = nextSynced;
      return next;
    });
  }, [state.veh]);

  // Income Editor State
  const [incYm, setIncYm] = useState(currentYmDefault);
  const [incDay, setIncDay] = useState(new Date().getDate());
  const [incVeh, setIncVeh] = useState(state.veh[0]?.n || '');
  const [incAmt, setIncAmt] = useState('');

  // Quick Entry Modal
  const [qfModal, setQfModal] = useState<
    | { kind: 'addName'; value: string }
    | { kind: 'editName'; index: number; value: string }
    | { kind: 'addAmt'; value: string }
    | { kind: 'editAmt'; index: number; value: string }
    | null
  >(null);

  const qf = state.qf || { v: ['4532', '8087', '9996', 'Rohit'], a: [200, 380, 400, 450] };

  // Income Derived Data
  const incomeMonthData = state.inc[incYm] || {};
  const incomeVehicles = useMemo(() => {
    const names = new Set<string>(
      state.veh.map((v) => v.n).filter((n) => n && n !== 'Other')
    );
    Object.keys(incomeMonthData).forEach((k) => {
      const vehPart = k.split('|')[1];
      if (vehPart && vehPart !== 'Other') names.add(vehPart);
    });
    return Array.from(names);
  }, [state.veh, incomeMonthData]);

  useEffect(() => {
    if (incomeVehicles.length > 0 && !incomeVehicles.includes(incVeh)) {
      setIncVeh(incomeVehicles[0]);
    }
  }, [incomeVehicles, incVeh]);

  const incomeRows = useMemo(() => {
    const list: Array<{ day: number; vehicle: string; amount: number }> = [];
    Object.entries(incomeMonthData).forEach(([k, val]) => {
      const [dStr, vehPart] = k.split('|');
      const day = Number(dStr);
      const amount = Number(val) || 0;
      if (day > 0 && vehPart && vehPart !== 'Other') {
        list.push({ day, vehicle: vehPart, amount });
      }
    });
    list.sort((a, b) => (a.day !== b.day ? a.day - b.day : a.vehicle.localeCompare(b.vehicle)));
    return list;
  }, [incomeMonthData]);

  const incomeMonthTotal = useMemo(
    () => incomeRows.reduce((s, r) => s + r.amount, 0),
    [incomeRows]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentYmDefault, ...Object.keys(state.inc || {})]);
    return Array.from(set).sort().reverse();
  }, [state.inc, currentYmDefault]);

  // Overview summary stats
  const currentMonthData = state.inc[currentYmDefault] || {};
  const currentMonthTotal = Object.values(currentMonthData).reduce(
    (sum, x) => sum + (+x || 0),
    0
  );
  const currentMonthEntryCount = Object.keys(currentMonthData).length;
  const activeTarget = getTargetForMonth(currentYmDefault, state.target, state.targetHistory);
  const milestoneCount = Object.keys(state.targetHistory || {}).length;
  const nonOtherVehicles = state.veh.filter((v) => v && v.n && v.n !== 'Other');
  const linkedTrackingCount = nonOtherVehicles.filter((v) =>
    Boolean(resolveVehicleTrackingLink(v))
  ).length;
  const managerCount = members.filter((m) => m.role === 'manager').length;
  const viewerCount = members.filter((m) => m.role === 'viewer').length;

  const baseBoards: Array<{
    id: AdminBoardId;
    title: string;
    logoVariant: ModuleLogoVariant;
    summary?: string;
  }> = [
    {
      id: 'inc',
      title: 'Income',
      logoVariant: 'inc',
      summary: `${MONTHS[(cm || 1) - 1]?.slice(0, 3)} ${cy}: Rs ${formatCurrency(currentMonthTotal)} · ${currentMonthEntryCount} entries`,
    },
    {
      id: 'rev',
      title: 'Revenue',
      logoVariant: 'rev',
      summary:
        milestoneCount > 0
          ? `Monthly target: Rs ${formatCurrency(activeTarget)} · ${milestoneCount} milestone${milestoneCount === 1 ? '' : 's'}`
          : `Monthly target: Rs ${formatCurrency(activeTarget)}`,
    },
    {
      id: 'tracking',
      title: 'Live Tracking',
      logoVariant: 'tracking',
      summary: `${linkedTrackingCount} of ${nonOtherVehicles.length} vehicles linked`,
    },
    {
      id: 'quick',
      title: 'Quick Entry',
      logoVariant: 'quick',
      summary: `${qf.v.length} vehicle${qf.v.length === 1 ? '' : 's'} · ${qf.a.length} amount${qf.a.length === 1 ? '' : 's'} (${qf.a.slice(0, 4).join(', ')}${qf.a.length > 4 ? '…' : ''})`,
    },
    {
      id: 'backup',
      title: 'Backup',
      logoVariant: 'backup',
    },
    ...(isSuperAdmin
      ? [
          {
            id: 'banner' as const,
            title: 'Viewer Banner',
            logoVariant: 'vehicle' as const,
            summary: `${viewerCount} View Only account${viewerCount === 1 ? '' : 's'} · Lock vehicle & ad slides`,
          },
          {
            id: 'users' as const,
            title: 'Users',
            logoVariant: 'users' as const,
            summary:
              members.length > 0
                ? `${members.length} member${members.length === 1 ? '' : 's'} · ${managerCount} Manager · ${viewerCount} View Only`
                : 'Manage team Gmail roles and activity history',
          },
        ]
      : []),
  ];

  // Auto-sort: most frequently & recently used boards float to the top; rarely used settle at the bottom
  const nowForSort = Date.now();
  const boards = baseBoards
    .map((board, defaultIdx) => ({
      board,
      defaultIdx,
      entry: boardUsage[board.id],
      score: getBoardScore(boardUsage[board.id], nowForSort),
    }))
    .sort((a, b) => {
      if (Math.abs(b.score - a.score) > 0.0001) return b.score - a.score;
      const lastA = a.entry?.lastUsed || 0;
      const lastB = b.entry?.lastUsed || 0;
      if (lastB !== lastA) return lastB - lastA;
      return a.defaultIdx - b.defaultIdx;
    })
    .map((item) => item.board);

  const activeBoardMeta = activeBoard
    ? boards.find((b) => b.id === activeBoard) || null
    : null;

  // Handlers
  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(targetInput);
    if (Number.isNaN(val) || val < 0) {
      onNotice('Enter a valid monthly target.');
      return;
    }
    const cleanYm = /^\d{4}-\d{2}$/.test(targetEffectiveYm)
      ? targetEffectiveYm
      : currentYmDefault;
    onUpdateTarget(val, cleanYm);
    if (isOwner) {
      const [yr, mo] = cleanYm.split('-').map(Number);
      const monthLabel = `${MONTHS[(mo || 1) - 1]} ${yr}`;
      onNotice(
        `Monthly target Rs ${formatCurrency(val)} saved from ${monthLabel} onward. Earlier months remain unchanged.`
      );
    }
  };

  const handleSaveIncomeEntryAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!incVeh) {
      onNotice('Select a vehicle.');
      return;
    }
    const [yNum, mNum] = incYm.split('-').map(Number);
    const maxDays = new Date(yNum, mNum, 0).getDate();
    if (!incDay || incDay < 1 || incDay > maxDays) {
      onNotice(`Day must be between 1 and ${maxDays} for ${incYm}.`);
      return;
    }
    const trimmed = incAmt.trim();
    if (trimmed === '') {
      onSetIncomeCell(incYm, incDay, incVeh, null);
      if (isOwner) onNotice(`Cleared ${incVeh} on ${incDay}/${mNum}/${yNum}.`);
      return;
    }
    const val = Number(trimmed);
    if (Number.isNaN(val) || val < 0) {
      onNotice('Enter a valid positive amount.');
      return;
    }
    onSetIncomeCell(incYm, incDay, incVeh, val === 0 ? null : val);
    if (isOwner) {
      onNotice(`Saved Rs ${formatCurrency(val)} for ${incVeh} on ${incDay}/${mNum}/${yNum}.`);
    }
  };

  const handleSaveQfModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qfModal) return;
    if (qfModal.kind === 'addName') {
      const val = qfModal.value.trim();
      if (!val) {
        onNotice('Enter a valid vehicle or driver name.');
        return;
      }
      if (qf.v.some((item) => item.toLowerCase() === val.toLowerCase())) {
        onNotice(`"${val}" is already in Quick Entry.`);
        return;
      }
      onUpdateQuickEntry({ ...qf, v: [...qf.v, val] });
      if (isOwner) onNotice(`Added "${val}" to Quick Entry.`);
    } else if (qfModal.kind === 'editName') {
      const val = qfModal.value.trim();
      if (!val) {
        onNotice('Enter a valid vehicle or driver name.');
        return;
      }
      const nextV = [...qf.v];
      nextV[qfModal.index] = val;
      onUpdateQuickEntry({ ...qf, v: nextV });
      if (isOwner) onNotice(`Updated Quick Entry option to "${val}".`);
    } else if (qfModal.kind === 'addAmt') {
      const num = Number(qfModal.value);
      if (!Number.isFinite(num) || num <= 0) {
        onNotice('Enter a valid positive amount.');
        return;
      }
      if (qf.a.includes(num)) {
        onNotice(`Rs ${formatCurrency(num)} is already in Quick Entry.`);
        return;
      }
      onUpdateQuickEntry({ ...qf, a: [...qf.a, num] });
      if (isOwner) onNotice(`Added Rs ${formatCurrency(num)} to Quick Entry.`);
    } else if (qfModal.kind === 'editAmt') {
      const num = Number(qfModal.value);
      if (!Number.isFinite(num) || num <= 0) {
        onNotice('Enter a valid positive amount.');
        return;
      }
      const nextA = [...qf.a];
      nextA[qfModal.index] = num;
      onUpdateQuickEntry({ ...qf, a: nextA });
      if (isOwner) onNotice(`Updated preset amount to Rs ${formatCurrency(num)}.`);
    }
    setQfModal(null);
  };

  const renderBoardIcon = (board: (typeof boards)[number]) => (
    <ModuleLogo
      variant={board.logoVariant}
      size="md"
      paceMix={paceMix}
      className="shrink-0"
    />
  );

  return (
    <div className="space-y-5 max-w-5xl">
      {/* ADMIN PANEL OVERVIEW LIST */}
      {!activeBoard && (
        <section className="glass-panel rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800/80">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Admin Controls
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isOwner
                ? 'Tap any section to open and edit its settings and records.'
                : 'Read-only overview. Only the Owner can edit settings — use Quick Entry or Due List to submit entries.'}
            </p>
          </div>

          <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
            {boards.map((board) =>
              isOwner ? (
                <button
                  key={board.id}
                  type="button"
                  onClick={() => openBoard(board.id)}
                  className="group w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 active:bg-slate-100/80 dark:active:bg-slate-800/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {renderBoardIcon(board)}

                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors truncate">
                        {board.title}
                      </h3>
                      {board.summary && (
                        <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">
                          {board.summary}
                        </p>
                      )}
                    </div>
                  </div>

                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                </button>
              ) : (
                <div
                  key={board.id}
                  className="flex items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {renderBoardIcon(board)}

                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {board.title}
                      </h3>
                      {board.summary && (
                        <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">
                          {board.summary}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </section>
      )}

      {/* FOCUSED BOARD EDITOR VIEW */}
      {isOwner && activeBoard && activeBoardMeta && (
        <div className="space-y-5">
          {/* Board Title Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-3.5">
            <div className="flex items-center gap-3 min-w-0">
              {renderBoardIcon(activeBoardMeta)}

              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {activeBoardMeta.title}
                </h2>
                {activeBoardMeta.summary && (
                  <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                    {activeBoardMeta.summary}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 01. INCOME EDITOR */}
          {activeBoard === 'inc' && (
            <section className="glass-panel rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Income Data Editor
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Add, update, remove individual daily entries, or clear an entire month.
                </p>
              </div>

              <form
                onSubmit={handleSaveIncomeEntryAdmin}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Month (YYYY-MM)
                    </label>
                    <select
                      value={incYm}
                      onChange={(e) => setIncYm(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                    >
                      {availableMonths.map((mStr) => {
                        const [yr, mo] = mStr.split('-').map(Number);
                        return (
                          <option key={mStr} value={mStr}>
                            {MONTHS[(mo || 1) - 1]} {yr} ({mStr})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Day (1–31)
                    </label>
                    <select
                      value={incDay}
                      onChange={(e) => {
                        const nextD = Number(e.target.value);
                        setIncDay(nextD);
                        const existing = incomeMonthData[ikey(nextD, incVeh)];
                        setIncAmt(existing ? String(existing) : '');
                      }}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                    >
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          Day {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Vehicle
                    </label>
                    <select
                      value={incVeh}
                      onChange={(e) => {
                        const nextV = e.target.value;
                        setIncVeh(nextV);
                        const existing = incomeMonthData[ikey(incDay, nextV)];
                        setIncAmt(existing ? String(existing) : '');
                      }}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                    >
                      {incomeVehicles.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Amount (Rs)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={incAmt}
                      onChange={(e) => setIncAmt(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (!incVeh) return;
                      onSetIncomeCell(incYm, incDay, incVeh, null);
                      setIncAmt('');
                      if (isOwner) {
                        onNotice(`Removed ${incVeh} entry on Day ${incDay} (${incYm}).`);
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    Remove Cell
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs font-semibold rounded-lg glass-btn-accent text-[#0c1206] cursor-pointer"
                  >
                    Save Entry
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  {incomeRows.length} entries in{' '}
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {incYm}
                  </span>{' '}
                  · Month Total:{' '}
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    Rs {formatCurrency(incomeMonthTotal)}
                  </span>
                </span>
                {incomeRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onConfirm(
                        `Delete ALL income records for ${incYm}? A safety backup snapshot will be saved automatically first.`,
                        () => {
                          Promise.resolve(onPreResetBackup?.(`Clear Month ${incYm}`)).finally(() =>
                            onClearIncomeMonth(incYm)
                          );
                        }
                      )
                    }
                    className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer"
                  >
                    Clear Entire Month ({incYm})
                  </button>
                )}
              </div>

              {incomeRows.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center border border-slate-200 dark:border-slate-800 rounded-lg">
                  No income entries recorded in {incYm}. Use the form above to add one.
                </p>
              ) : (
                <div className="max-h-96 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full border-collapse text-xs sm:text-sm">
                    <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2 px-3 text-left font-semibold">Day</th>
                        <th className="py-2 px-3 text-left font-semibold">Vehicle</th>
                        <th className="py-2 px-3 text-right font-semibold">Amount</th>
                        <th className="py-2 px-3 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {incomeRows.map((row) => (
                        <tr
                          key={`${row.day}-${row.vehicle}`}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {String(row.day).padStart(2, '0')} ({incYm})
                          </td>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {row.vehicle}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                            Rs {formatCurrency(row.amount)}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap space-x-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setIncDay(row.day);
                                setIncVeh(row.vehicle);
                                setIncAmt(String(row.amount));
                              }}
                              className="text-lime-700 dark:text-lime-300 hover:underline font-medium cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onConfirm(
                                  `Remove income entry for ${row.vehicle} on Day ${row.day}?`,
                                  () => onSetIncomeCell(incYm, row.day, row.vehicle, null)
                                )
                              }
                              className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* 02. REVENUE — MONTHLY TARGET ONLY */}
          {activeBoard === 'rev' && (
            <section className="glass-hero card-stagger-in rounded-2xl p-5 sm:p-6 text-white space-y-4">
              <div>
                <h3 className="text-base font-bold text-white">
                  Monthly Target
                </h3>
                <p className="mt-0.5 text-xs text-lime-100/75">
                  Changes only apply from the chosen effective month onward — all past records keep their original target.
                </p>
              </div>
              <form onSubmit={handleSaveTarget} className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[160px] max-w-xs">
                  <label className="block text-xs font-medium text-lime-100/75 mb-1.5">
                    Target Amount (Rs)
                  </label>
                  <input
                    type="number"
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    className="w-full rounded-xl border border-lime-300/25 bg-black/30 px-3.5 py-2 text-sm font-mono tabular-nums text-white focus:border-lime-400 focus:outline-none backdrop-blur-sm"
                  />
                </div>
                <div className="min-w-[170px]">
                  <label className="block text-xs font-medium text-lime-100/75 mb-1.5">
                    Effective From Month
                  </label>
                  <input
                    type="month"
                    value={targetEffectiveYm}
                    onChange={(e) =>
                      setTargetEffectiveYm(e.target.value || currentYmDefault)
                    }
                    className="w-full rounded-xl border border-lime-300/25 bg-black/30 px-3.5 py-2 text-sm font-mono text-white focus:border-lime-400 focus:outline-none backdrop-blur-sm [color-scheme:dark]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold rounded-xl glass-btn-accent text-[#0c1206] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isOwner ? 'Save Target' : 'Request Target Change'}
                </button>
              </form>

              {state.targetHistory && Object.keys(state.targetHistory).length > 0 && (
                <div className="border-t border-lime-300/15 pt-3">
                  <span className="block text-xs font-medium text-lime-200/75 mb-2">
                    Target History Milestones
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(state.targetHistory)
                      .sort(([a], [b]) => a.localeCompare(b))
                      .map(([ymKey, amt], _idx, arr) => {
                        const [yr, mo] = ymKey.split('-').map(Number);
                        const label =
                          ymKey <= '2000-01'
                            ? 'Previous Baseline'
                            : `From ${MONTHS[(mo || 1) - 1]?.slice(0, 3)} ${yr}`;
                        return (
                          <div
                            key={ymKey}
                            className="inline-flex items-center gap-2 rounded-xl border border-lime-300/20 bg-black/25 px-3 py-1.5 text-xs backdrop-blur-sm"
                          >
                            <span className="text-lime-100/75">{label}:</span>
                            <span className="font-mono font-semibold tabular-nums text-white">
                              Rs {formatCurrency(amt)}
                            </span>
                            {onDeleteTargetMilestone && arr.length > 1 && ymKey > '2000-01' && (
                              <button
                                type="button"
                                onClick={() =>
                                  onConfirm(
                                    `Remove target milestone (${label}: Rs ${formatCurrency(amt)})?`,
                                    () => onDeleteTargetMilestone(ymKey)
                                  )
                                }
                                title="Remove milestone"
                                className="ml-0.5 text-lime-200/65 hover:text-rose-300 transition-colors cursor-pointer"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 03. LIVE TRACKING EDITOR */}
          {activeBoard === 'tracking' && (
            <section className="glass-panel rounded-2xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <ModuleLogo variant="tracking" size="md" paceMix={paceMix} />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Live Tracking &amp; JioTag Configuration
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Paste each vehicle&apos;s Google Find Hub <strong>Share device</strong> / <strong>Share location</strong> link (or Google Maps live share link) so authorized users can view locations on their own phones.
                  </p>
                </div>
              </div>

              <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2 border-y border-slate-200/80 dark:border-slate-800/80 py-3 text-xs text-slate-600 dark:text-slate-300">
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">1. Open Find Hub:</span>{' '}
                  On the owner phone, open <strong>Google Find Hub</strong> and select the JioTag.
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">2. Copy Share Link:</span>{' '}
                  Tap <strong>Share device</strong> or <strong>Share location</strong> and copy the link.
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">3. Paste &amp; Save:</span>{' '}
                  Paste it below and click <strong>Save Tracking Info</strong>.
                </li>
              </ol>

              <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {nonOtherVehicles.map((v) => {
                  const draft = trackingDrafts[v.n] || {
                    linkedGmail: v.linkedGmail || '',
                    trackingUrl: v.trackingUrl || '',
                  };
                  const savedGmail = v.linkedGmail || '';
                  const savedUrl = v.trackingUrl || '';
                  const isDirty =
                    draft.linkedGmail !== savedGmail || draft.trackingUrl !== savedUrl;
                  const openFindHubUrl = isValidEmailHint(draft.linkedGmail)
                    ? buildFindHubAccountUrl(draft.linkedGmail)
                    : FIND_HUB_BASE_URL;
                  const shareKind = classifyTrackingLinkKind(
                    draft.trackingUrl,
                    draft.linkedGmail
                  );

                  return (
                    <form
                      key={v.n}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const rawGmail = draft.linkedGmail.trim();
                        if (rawGmail && !isValidEmailHint(rawGmail)) {
                          onNotice(`Enter a valid Gmail address for vehicle ${v.n}.`);
                          return;
                        }
                        const rawUrl = draft.trackingUrl.trim();
                        const safeUrl = rawUrl ? normalizeSafeTrackingUrl(rawUrl) : undefined;
                        if (rawUrl && !safeUrl) {
                          onNotice(`Enter a valid http:// or https:// tracking URL for ${v.n}.`);
                          return;
                        }
                        const cleanGmail = sanitizeLinkedGmail(rawGmail) || '';
                        onSaveVehicleTracking(v.n, cleanGmail, safeUrl || '');
                        if (isOwner) {
                          onNotice(
                            safeUrl || cleanGmail
                              ? `Saved Live Tracking info for ${v.n}.`
                              : `Cleared tracking info for ${v.n}.`
                          );
                        }
                      }}
                      className="py-3.5 first:pt-1 last:pb-1 space-y-2"
                    >
                      <div className="grid grid-cols-1 xl:grid-cols-[100px_minmax(0,1fr)_minmax(0,1.25fr)_auto] gap-3 items-end">
                        <div className="pb-1">
                          <span className="block font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                            {v.n}
                          </span>
                          {v.active === false && (
                            <span className="block text-xs text-slate-500 dark:text-slate-400">
                              Inactive
                            </span>
                          )}
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Owner Gmail (Reference)
                          </label>
                          <input
                            type="email"
                            value={draft.linkedGmail}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [v.n]: {
                                  linkedGmail: e.target.value,
                                  trackingUrl: (prev[v.n] || draft).trackingUrl,
                                },
                              }))
                            }
                            placeholder="vehicle.account@gmail.com"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Find Hub Share Link / Live Map URL
                          </label>
                          <input
                            type="url"
                            value={draft.trackingUrl}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [v.n]: {
                                  linkedGmail: (prev[v.n] || draft).linkedGmail,
                                  trackingUrl: e.target.value,
                                },
                              }))
                            }
                            placeholder="Paste Find Hub share link or Google Maps share link"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <a
                            href={openFindHubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors whitespace-nowrap shrink-0"
                          >
                            <span>Open Find Hub</span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          </a>
                          <button
                            type="submit"
                            className={`rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                              isDirty
                                ? 'glass-btn-accent text-[#0c1206]'
                                : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            Save Tracking Info
                          </button>
                        </div>
                      </div>

                      {shareKind === 'shared' && (
                        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          Shared link configured — authorized users can open this on their own phone.
                        </p>
                      )}
                      {shareKind === 'private-portal' && (
                        <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                          Private Find Hub URL detected — replace with a Share device or Share location link so everyone can view.
                        </p>
                      )}
                      {shareKind === 'gmail-only' && (
                        <p className="text-xs text-amber-700 dark:text-amber-400">
                          Owner Gmail only — paste a Find Hub share link above so other phones can view it.
                        </p>
                      )}
                    </form>
                  );
                })}
              </div>
            </section>
          )}

          {/* 04. QUICK ENTRY PRESETS EDITOR */}
          {activeBoard === 'quick' && (
            <section className="glass-panel rounded-2xl p-5 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Quick Entry Options
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Edit the vehicle/driver buttons and preset amounts shown on the Quick Entry screen.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Vehicle / Driver Numbers */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Vehicle / Driver Numbers
                    </span>
                    <button
                      type="button"
                      onClick={() => setQfModal({ kind: 'addName', value: '' })}
                      className="inline-flex items-center gap-1 rounded-lg glass-btn-accent px-2.5 py-1 text-xs font-semibold text-[#0c1206] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200/80 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {qf.v.length === 0 ? (
                      <p className="px-4 py-4 text-xs text-center text-slate-500 dark:text-slate-400">
                        No vehicles added yet.
                      </p>
                    ) : (
                      qf.v.map((name, idx) => (
                        <div
                          key={`${name}-${idx}`}
                          className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                        >
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {name}
                          </span>
                          <div className="flex items-center gap-3 text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                setQfModal({ kind: 'editName', index: idx, value: name })
                              }
                              className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onConfirm(`Delete Quick Entry option "${name}"?`, () =>
                                  onUpdateQuickEntry({
                                    ...qf,
                                    v: qf.v.filter((_, i) => i !== idx),
                                  })
                                )
                              }
                              className="inline-flex items-center gap-1 font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Preset Amounts */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Preset Amounts (Rs)
                    </span>
                    <button
                      type="button"
                      onClick={() => setQfModal({ kind: 'addAmt', value: '' })}
                      className="inline-flex items-center gap-1 rounded-lg glass-btn-accent px-2.5 py-1 text-xs font-semibold text-[#0c1206] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200/80 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {qf.a.length === 0 ? (
                      <p className="px-4 py-4 text-xs text-center text-slate-500 dark:text-slate-400">
                        No preset amounts added yet.
                      </p>
                    ) : (
                      qf.a.map((amt, idx) => (
                        <div
                          key={`${amt}-${idx}`}
                          className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                        >
                          <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                            Rs {formatCurrency(amt)}
                          </span>
                          <div className="flex items-center gap-3 text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                setQfModal({ kind: 'editAmt', index: idx, value: String(amt) })
                              }
                              className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onConfirm(`Delete preset amount Rs ${formatCurrency(amt)}?`, () =>
                                  onUpdateQuickEntry({
                                    ...qf,
                                    a: qf.a.filter((_, i) => i !== idx),
                                  })
                                )
                              }
                              className="inline-flex items-center gap-1 font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* BACKUP & STORAGE ANALYTICS */}
          {activeBoard === 'backup' && (
            <div className="space-y-6">
              <StorageAnalyticsPanel
                state={state}
                snapshots={backupSnapshots}
                members={members}
              />

              {isOwner && (
                <GoogleSheetsBackupPanel
                  state={state}
                  uid={uid}
                  isOwner={isOwner}
                  paceMix={paceMix}
                  onConfirm={onConfirm}
                  onNotice={onNotice}
                />
              )}

              <div className="border-t border-slate-200/80 dark:border-slate-800/80 pt-5">
                <BackupManagerPanel
                  state={state}
                  snapshots={backupSnapshots}
                  latestBackupAt={backupLatestAt}
                  latestUpdatedAt={backupLatestUpdatedAt}
                  latestSource={backupLatestSource}
                  latestTrigger={backupLatestTrigger}
                  autoBackup2Am={autoBackup2Am}
                  missedScheduledRun={backupMissedRun}
                  next2AmLabel={next2AmLabel}
                  isAdmin={isOwner}
                  busy={backupBusy}
                  onToggleAutoBackup2Am={onToggleAutoBackup2Am}
                  onCreateSnapshot={onCreateBackupSnapshot}
                  onRestoreState={(nextState, label) => {
                    setTargetInput(String(nextState.target));
                    onRestoreBackupState(nextState, label);
                  }}
                  onDeleteSnapshot={onDeleteBackupSnapshot}
                  onNotice={onNotice}
                />
              </div>
            </div>
          )}

          {/* 06. USERS (ADMIN-ONLY) */}
          {activeBoard === 'users' && isSuperAdmin && (
            hasOnlineUser && onChangeMemberRole ? (
              <UsersView
                members={members}
                currentUserUid={currentUserUid}
                ownerName={ownerName}
                ownerEmail={ownerEmail}
                paceMix={paceMix}
                onChangeRole={onChangeMemberRole}
                onToggleAdminPanelAccess={onToggleMemberAdminPanelAccess}
                onApproveMember={onApproveMember}
                onSetMemberBlockStatus={onSetMemberBlockStatus}
                onRemoveMember={onRemoveMember}
              />
            ) : (
              <div className="glass-panel rounded-2xl p-8 text-center space-y-2.5 max-w-md mx-auto">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
                  <Users className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  User Management Requires Internet
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Connect to the internet to view team members or update roles. All local income, maintenance, and due ledgers remain available offline.
                </p>
              </div>
            )
          )}

          {/* 07. VIEWER BANNER (ADMIN-ONLY) */}
          {activeBoard === 'banner' && isSuperAdmin && onSaveMemberBanner && (
            <ViewerBannerAdminPanel
              members={members}
              vehicles={state.veh}
              onSaveMemberBanner={onSaveMemberBanner}
            />
          )}
        </div>
      )}

      {/* Quick Entry Add / Edit Modal */}
      <Modal
        open={Boolean(qfModal)}
        onClose={() => setQfModal(null)}
        title={
          qfModal?.kind === 'addName'
            ? 'New Quick Entry Vehicle / Driver'
            : qfModal?.kind === 'editName'
            ? 'Edit Quick Entry Vehicle / Driver'
            : qfModal?.kind === 'addAmt'
            ? 'New Preset Amount'
            : 'Edit Preset Amount'
        }
        maxWidthClass="max-w-sm"
      >
        {qfModal && (
          <form onSubmit={handleSaveQfModal} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {qfModal.kind === 'addAmt' || qfModal.kind === 'editAmt'
                  ? 'Amount (Rs)'
                  : 'Vehicle / Driver Name'}
              </label>
              <input
                type={
                  qfModal.kind === 'addAmt' || qfModal.kind === 'editAmt'
                    ? 'number'
                    : 'text'
                }
                min={qfModal.kind === 'addAmt' || qfModal.kind === 'editAmt' ? '1' : undefined}
                autoFocus
                value={qfModal.value}
                onChange={(e) => setQfModal({ ...qfModal, value: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQfModal(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206] cursor-pointer"
              >
                Save
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
