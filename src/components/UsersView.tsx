import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  ShieldCheck,
  ShieldOff,
  Briefcase,
  Eye,
  Clock,
  Activity,
  Lock,
  Mail,
  ChevronRight,
  Zap,
  Car,
  LogIn,
  CheckCircle2,
  Loader2,
  CalendarClock,
  Ban,
  Trash2,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import type {
  ActivityCategory,
  FleetMemberRecord,
  MemberActivityRecord,
  UserRole,
} from '../types/fleet';
import { ADMIN_EMAIL } from '../firebase';
import { subscribeMemberActivitiesCloud } from '../services/fleetFirestore';
import { Modal } from './Modal';
import { ModuleLogo } from './ModuleLogo';

interface UsersViewProps {
  members: FleetMemberRecord[];
  currentUserUid: string;
  ownerName: string;
  ownerEmail: string;
  paceMix?: number;
  onChangeRole: (memberUid: string, displayName: string, nextRole: UserRole) => void;
  onToggleAdminPanelAccess?: (memberUid: string, displayName: string, allowed: boolean) => void;
  onApproveMember?: (memberUid: string, displayName: string, role: UserRole) => void;
  onSetMemberBlockStatus?: (memberUid: string, displayName: string, blocked: boolean) => void;
  onRemoveMember?: (memberUid: string, displayName: string) => void;
}

const ROLE_META: Record<
  UserRole,
  {
    label: string;
    shortLabel: string;
    desc: string;
    permissions: string[];
    badgeClass: string;
  }
> = {
  viewer: {
    label: 'General (View Only)',
    shortLabel: 'View Only',
    desc: 'Read-only access to Due List, Maintenance & mParivahan. Amounts, Quick Entry & Live Tracking are hidden.',
    permissions: [
      'View Due List, Maintenance & mParivahan (read-only — no uploads or edits)',
      'No Income, Revenue, amounts, Quick Entry, Live Tracking, Users, or Admin access',
      'Sign-in, sign-out, and page visits are logged in activity history',
    ],
    badgeClass:
      'border border-slate-300/80 dark:border-slate-700 bg-slate-200/70 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200',
  },
  manager: {
    label: 'Manager',
    shortLabel: 'Manager',
    desc: 'Full daily operations & direct entries. Due List changes require approval; Admin Panel stays locked.',
    permissions: [
      'Direct Quick Entry, Income, Maintenance, mParivahan & Live Tracking access',
      'Due List additions require approval before counting in official totals',
      'Cannot open Users or Admin Panel',
    ],
    badgeClass:
      'border border-lime-500/40 bg-lime-500/15 text-lime-800 dark:text-lime-200',
  },
  owner: {
    label: 'Owner',
    shortLabel: 'Owner',
    desc: 'Senior fleet role below Admin. Admin Panel access is controlled by Admin; cannot manage Users or become Admin.',
    permissions: [
      'Full Income, Maintenance, Due List, mParivahan & Live Tracking access',
      'Can open Admin Panel only when Admin allows it (toggleable anytime)',
      'Cannot open Users, change roles, or become Admin',
    ],
    badgeClass:
      'border border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
  },
};

function formatLastActive(ts: number | null): { relative: string; exact: string } {
  if (!ts) {
    return { relative: 'Never', exact: '—' };
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  let relative = 'Just now';
  if (diffSec >= 60 && diffSec < 3600) {
    relative = `${Math.floor(diffSec / 60)}m ago`;
  } else if (diffSec >= 3600 && diffSec < 86400) {
    relative = `${Math.floor(diffSec / 3600)}h ago`;
  } else if (diffSec >= 86400) {
    relative = `${Math.floor(diffSec / 86400)}d ago`;
  }

  const d = new Date(ts);
  const exact = d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  return { relative, exact };
}

function getActivityMeta(category: ActivityCategory) {
  switch (category) {
    case 'entry':
      return {
        label: 'Entry',
        icon: Zap,
        pillClass:
          'border border-lime-500/40 bg-lime-500/15 text-lime-800 dark:text-lime-200',
      };
    case 'doc':
      return {
        label: 'mParivahan',
        icon: Car,
        pillClass:
          'border border-teal-500/40 bg-teal-500/15 text-teal-800 dark:text-teal-200',
      };
    case 'admin':
      return {
        label: 'Admin',
        icon: ShieldCheck,
        pillClass:
          'border border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
      };
    case 'auth':
      return {
        label: 'Auth',
        icon: LogIn,
        pillClass:
          'border border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200',
      };
    default:
      return {
        label: 'Visit',
        icon: Eye,
        pillClass:
          'border border-slate-300/80 dark:border-slate-700 bg-slate-200/60 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300',
      };
  }
}

export function UsersView({
  members,
  currentUserUid,
  ownerName,
  ownerEmail,
  paceMix = 0,
  onChangeRole,
  onToggleAdminPanelAccess,
  onApproveMember,
  onSetMemberBlockStatus,
  onRemoveMember,
}: UsersViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'PENDING' | 'BLOCKED' | UserRole>('ALL');
  const [pendingRoleDrafts, setPendingRoleDrafts] = useState<Record<string, UserRole>>({});
  const [removeTarget, setRemoveTarget] = useState<FleetMemberRecord | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Tick every 30s so pending 24h countdowns stay fresh
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Owner Role Approval Modal state
  const [approvalModal, setApprovalModal] = useState<{
    member: FleetMemberRecord;
    targetRole: UserRole;
  } | null>(null);
  const [approvalConfirmed, setApprovalConfirmed] = useState(false);

  // Full Activity History Modal state
  const [historyMember, setHistoryMember] = useState<FleetMemberRecord | null>(null);
  const [activities, setActivities] = useState<MemberActivityRecord[]>([]);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [activitiesError, setActivitiesError] = useState<string | null>(null);
  const [activityFilter, setActivityFilter] = useState<'all' | 'changes' | 'visits'>('all');

  useEffect(() => {
    if (!historyMember) {
      setActivities([]);
      setActivitiesError(null);
      setActivitiesLoading(false);
      return;
    }

    setActivitiesLoading(true);
    setActivitiesError(null);
    setActivityFilter('all');

    const unsub = subscribeMemberActivitiesCloud(
      historyMember.uid,
      (list) => {
        setActivities(list);
        setActivitiesLoading(false);
      },
      (err) => {
        setActivitiesError(err.message || 'Unable to load activity log.');
        setActivitiesLoading(false);
      }
    );

    return () => unsub();
  }, [historyMember]);

  const counts = useMemo(() => {
    let viewer = 0;
    let manager = 0;
    let owner = 0;
    let pending = 0;
    let blocked = 0;
    members.forEach((m) => {
      const isSuper = m.email.toLowerCase() === ADMIN_EMAIL;
      if (isSuper) return;
      if (m.approvalStatus === 'pending') {
        pending++;
        return;
      }
      if (m.approvalStatus === 'blocked') {
        blocked++;
        return;
      }
      if (m.role === 'owner') owner++;
      else if (m.role === 'manager') manager++;
      else viewer++;
    });
    return { total: members.length, viewer, manager, owner, pending, blocked };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter === 'PENDING') {
        if (m.approvalStatus !== 'pending') return false;
      } else if (roleFilter === 'BLOCKED') {
        if (m.approvalStatus !== 'blocked') return false;
      } else if (roleFilter !== 'ALL') {
        if (m.approvalStatus === 'pending' || m.approvalStatus === 'blocked') return false;
        if (m.role !== roleFilter) return false;
      }
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q) ||
        m.lastAction.toLowerCase().includes(q)
      );
    });
  }, [members, roleFilter, searchQuery]);

  const entryAndChangeCount = useMemo(
    () =>
      activities.filter(
        (a) => a.category === 'entry' || a.category === 'doc' || a.category === 'admin'
      ).length,
    [activities]
  );

  const filteredActivities = useMemo(() => {
    if (activityFilter === 'changes') {
      return activities.filter(
        (a) => a.category === 'entry' || a.category === 'doc' || a.category === 'admin'
      );
    }
    if (activityFilter === 'visits') {
      return activities.filter((a) => a.category === 'visit' || a.category === 'auth');
    }
    return activities;
  }, [activities, activityFilter]);

  const openApprovalFlow = (member: FleetMemberRecord, targetRole: UserRole) => {
    setApprovalConfirmed(false);
    setApprovalModal({ member, targetRole });
  };

  const handleConfirmApproval = () => {
    if (!approvalModal || !approvalConfirmed) return;
    onChangeRole(
      approvalModal.member.uid,
      approvalModal.member.displayName,
      approvalModal.targetRole
    );
    setApprovalModal(null);
    setApprovalConfirmed(false);
  };

  return (
    <div className="space-y-5">
      {/* Deep Green Glass Hero Header + Summary Counts */}
      <div className="glass-hero card-stagger-in rounded-2xl p-5 sm:p-6 text-white space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ModuleLogo variant="users" size="md" paceMix={paceMix} />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-white">
                Users &amp; Access Control
              </h2>
              <p className="text-xs text-lime-100/75">
                Admin → Owner → Manager → View Only. Assign roles or block/allow any Owner from opening the Admin Panel.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl border border-lime-300/20 bg-black/25 px-3.5 py-2.5 backdrop-blur-sm">
            <span className="block text-[11px] font-medium text-lime-100/70">
              Total Users
            </span>
            <span className="mt-1 block font-mono text-lg font-bold tabular-nums text-white">
              {counts.total}
            </span>
          </div>
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/18 px-3.5 py-2.5 backdrop-blur-sm">
            <span className="block text-[11px] font-medium text-amber-200">
              Waiting Approval
            </span>
            <span className="mt-1 block font-mono text-lg font-bold tabular-nums text-amber-200">
              {counts.pending}
            </span>
          </div>
          <div className="rounded-xl border border-lime-300/20 bg-black/25 px-3.5 py-2.5 backdrop-blur-sm">
            <span className="block text-[11px] font-medium text-lime-100/70">
              General
            </span>
            <span className="mt-1 block font-mono text-lg font-bold tabular-nums text-white/90">
              {counts.viewer}
            </span>
          </div>
          <div className="rounded-xl border border-lime-300/30 bg-lime-400/12 px-3.5 py-2.5 backdrop-blur-sm">
            <span className="block text-[11px] font-medium text-lime-200">
              Managers
            </span>
            <span className="mt-1 block font-mono text-lg font-bold tabular-nums text-lime-200">
              {counts.manager}
            </span>
          </div>
          <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-2.5 backdrop-blur-sm">
            <span className="block text-[11px] font-medium text-emerald-200">
              Owners
            </span>
            <span className="mt-1 block font-mono text-lg font-bold tabular-nums text-emerald-200">
              {counts.owner}
            </span>
          </div>
          <div className="rounded-xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2.5 backdrop-blur-sm">
            <span className="block text-[11px] font-medium text-rose-200">
              Blocked
            </span>
            <span className="mt-1 block font-mono text-lg font-bold tabular-nums text-rose-200">
              {counts.blocked}
            </span>
          </div>
        </div>
      </div>

      {/* Role Permissions Reference */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(
          [
            { role: 'viewer' as const, icon: Eye, iconCls: 'text-slate-600 dark:text-slate-300' },
            { role: 'manager' as const, icon: Briefcase, iconCls: 'text-lime-700 dark:text-lime-300' },
            { role: 'owner' as const, icon: ShieldCheck, iconCls: 'text-emerald-600 dark:text-emerald-400' },
          ] as const
        ).map(({ role, icon: Icon, iconCls }) => (
          <div
            key={role}
            className="glass-panel rounded-xl p-3.5 flex items-start gap-3"
          >
            <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${iconCls}`} />
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {ROLE_META[role].label}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                {ROLE_META[role].desc}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Search + Role Filter Toolbar */}
      <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Gmail name, email, or last activity…"
            aria-label="Search users"
            className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/80 pl-10 pr-9 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-lime-500/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'PENDING', label: `Pending (${counts.pending})` },
              { id: 'viewer', label: 'View Only' },
              { id: 'manager', label: 'Manager' },
              { id: 'owner', label: 'Owner' },
              { id: 'BLOCKED', label: `Blocked (${counts.blocked})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                roleFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Users List */}
      <div className="space-y-3">
        {filteredMembers.length === 0 ? (
          <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No users match the current filter.
          </div>
        ) : (
          filteredMembers.map((member) => {
            const isPrimaryOwner = member.email.toLowerCase() === ADMIN_EMAIL;
            const isSelf = member.uid === currentUserUid;
            const isPending = !isPrimaryOwner && member.approvalStatus === 'pending';
            const isBlocked = !isPrimaryOwner && member.approvalStatus === 'blocked';
            const draftRole: UserRole = pendingRoleDrafts[member.uid] || member.role || 'viewer';
            const requestedAtMs = member.approvalRequestedAtMs || member.joinedAt || nowMs;
            const remainingMs = Math.max(0, requestedAtMs + 24 * 60 * 60 * 1000 - nowMs);
            const remHrs = Math.floor(remainingMs / 3_600_000);
            const remMins = Math.floor((remainingMs % 3_600_000) / 60_000);
            const timeInfo = formatLastActive(member.lastActiveAt);
            const initial = (member.displayName || member.email || member.phone || 'U')
              .trim()
              .charAt(0)
              .toUpperCase();
            const roleMeta = ROLE_META[member.role];

            return (
              <div
                key={member.uid}
                className={`glass-panel rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${
                  isPending
                    ? 'border border-amber-400/45 bg-amber-500/[0.06]'
                    : isBlocked
                      ? 'border border-rose-500/35 bg-rose-500/[0.05] opacity-90'
                      : ''
                }`}
              >
                {/* Identity + Clickable Last Activity */}
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border font-display text-base font-bold ${
                      isPending
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-700 dark:text-amber-200'
                        : isBlocked
                          ? 'bg-rose-500/15 border-rose-400/40 text-rose-700 dark:text-rose-200'
                          : 'bg-lime-500/15 border-lime-500/30 text-lime-800 dark:text-lime-200'
                    }`}
                  >
                    {initial}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-950 dark:text-white truncate">
                        {member.displayName}
                      </span>
                      {isPending ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                          <Clock className="h-3 w-3" />
                          Waiting Approval
                        </span>
                      ) : isBlocked ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-400/50 bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-200">
                          <Ban className="h-3 w-3" />
                          Blocked (Data Saved)
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            isPrimaryOwner
                              ? 'border border-amber-400/50 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                              : roleMeta.badgeClass
                          }`}
                        >
                          {isPrimaryOwner ? 'Admin' : roleMeta.shortLabel}
                        </span>
                      )}
                      {member.authMethod && !isPrimaryOwner && (
                        <span className="inline-flex items-center rounded-md bg-slate-200/70 dark:bg-slate-800/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                          {member.authMethod === 'phone'
                            ? 'Phone OTP'
                            : member.authMethod === 'apple'
                              ? 'iPhone / Apple'
                              : 'Gmail'}
                        </span>
                      )}
                      {isPrimaryOwner && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <Lock className="h-3 w-3" />
                          Full Authority
                        </span>
                      )}
                      {isSelf && !isPrimaryOwner && (
                        <span className="inline-flex items-center rounded-md bg-slate-200/80 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          You
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {member.email && (
                        <span className="inline-flex items-center gap-1.5 font-mono truncate">
                          <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{member.email}</span>
                        </span>
                      )}
                      {member.phone && (
                        <span className="inline-flex items-center gap-1.5 font-mono whitespace-nowrap">
                          <Smartphone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span>{member.phone}</span>
                        </span>
                      )}
                      {isPending ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-amber-700 dark:text-amber-300 whitespace-nowrap font-semibold">
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {remainingMs > 0
                              ? `${remHrs}h ${remMins}m left in 24h window`
                              : '24h window passed — awaiting review'}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          <Clock className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400 shrink-0" />
                          <span>
                            {timeInfo.relative} · {timeInfo.exact}
                          </span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setHistoryMember(member)}
                      className="group inline-flex max-w-full items-center gap-2 rounded-xl bg-slate-100/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/80 hover:border-lime-500/60 dark:hover:border-lime-400/60 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      <Activity className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400 shrink-0" />
                      <span className="font-semibold shrink-0">Last activity:</span>
                      <span className="truncate">{member.lastAction || 'Signed in'}</span>
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-lime-700 dark:text-lime-300 shrink-0 ml-1">
                        <span>Full List</span>
                        <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </button>
                  </div>
                </div>

                {/* Role Selector + Approval / Block / Remove Controls */}
                <div className="flex flex-col sm:items-end gap-2 shrink-0">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {isPending
                      ? 'Approve As Role'
                      : isBlocked
                        ? 'Account Controls'
                        : 'Access Level'}
                  </span>
                  {isPrimaryOwner ? (
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
                      <Lock className="h-3.5 w-3.5" />
                      <span>Locked as Admin</span>
                    </div>
                  ) : isPending ? (
                    <>
                      <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800/90 p-1 border border-slate-200/80 dark:border-slate-700/80">
                        {(['viewer', 'manager', 'owner'] as const).map((r) => {
                          const active = draftRole === r;
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() =>
                                setPendingRoleDrafts((prev) => ({ ...prev, [member.uid]: r }))
                              }
                              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                                active
                                  ? 'glass-btn-accent text-[#0c1206] shadow-sm'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                              }`}
                            >
                              {ROLE_META[r].shortLabel}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {onApproveMember && (
                          <button
                            type="button"
                            onClick={() =>
                              onApproveMember(member.uid, member.displayName, draftRole)
                            }
                            className="glass-btn-accent inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold text-[#0c1206] cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                        )}
                        {onSetMemberBlockStatus && (
                          <button
                            type="button"
                            onClick={() =>
                              onSetMemberBlockStatus(member.uid, member.displayName, true)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/12 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            <span>Block</span>
                          </button>
                        )}
                        {onRemoveMember && (
                          <button
                            type="button"
                            onClick={() => setRemoveTarget(member)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/60 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </>
                  ) : isBlocked ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {onSetMemberBlockStatus && (
                        <button
                          type="button"
                          onClick={() =>
                            onSetMemberBlockStatus(member.uid, member.displayName, false)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Unblock</span>
                        </button>
                      )}
                      {onRemoveMember && (
                        <button
                          type="button"
                          onClick={() => setRemoveTarget(member)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/12 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove Permanently</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800/90 p-1 border border-slate-200/80 dark:border-slate-700/80">
                        {(['viewer', 'manager', 'owner'] as const).map((r) => {
                          const active = member.role === r;
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => {
                                if (!active) {
                                  openApprovalFlow(member, r);
                                }
                              }}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                                active
                                  ? 'glass-btn-accent text-[#0c1206] shadow-sm'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                              }`}
                            >
                              {ROLE_META[r].shortLabel}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {member.role === 'owner' && onToggleAdminPanelAccess && (
                          <button
                            type="button"
                            onClick={() =>
                              onToggleAdminPanelAccess(
                                member.uid,
                                member.displayName,
                                member.adminPanelAllowed === false
                              )
                            }
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                              member.adminPanelAllowed !== false
                                ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                                : 'border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20'
                            }`}
                          >
                            {member.adminPanelAllowed !== false ? (
                              <>
                                <ShieldCheck className="h-3.5 w-3.5" />
                                <span>Admin Panel: Allowed</span>
                              </>
                            ) : (
                              <>
                                <ShieldOff className="h-3.5 w-3.5" />
                                <span>Admin Panel: Blocked</span>
                              </>
                            )}
                          </button>
                        )}
                        {onSetMemberBlockStatus && (
                          <button
                            type="button"
                            onClick={() =>
                              onSetMemberBlockStatus(member.uid, member.displayName, true)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/12 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            <span>Block</span>
                          </button>
                        )}
                        {onRemoveMember && (
                          <button
                            type="button"
                            onClick={() => setRemoveTarget(member)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Owner Role Approval Page / Modal */}
      <Modal
        open={Boolean(approvalModal)}
        onClose={() => {
          setApprovalModal(null);
          setApprovalConfirmed(false);
        }}
        title={
          approvalModal
            ? approvalModal.targetRole === 'viewer'
              ? 'Confirm Role Change — View Only'
              : `Admin Approval — Grant ${ROLE_META[approvalModal.targetRole].shortLabel} Access`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {approvalModal && (
          <div className="space-y-4">
            {/* Official Admin Verification Banner */}
            <div className="rounded-xl border border-lime-500/35 bg-lime-500/10 p-3.5 flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-lime-700 dark:text-lime-300 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed text-slate-800 dark:text-slate-100">
                <div className="font-bold">Admin Authorization Required</div>
                <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                  Signed in as Admin: <span className="font-semibold">{ownerName}</span>{' '}
                  <span className="font-mono text-[11px]">({ownerEmail})</span>
                </p>
              </div>
            </div>

            {/* Target User + Role Transition */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-950 dark:text-white truncate">
                    {approvalModal.member.displayName}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {approvalModal.member.email || approvalModal.member.uid}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1 text-xs">
                <span
                  className={`rounded-md px-2 py-0.5 font-semibold ${ROLE_META[approvalModal.member.role].badgeClass}`}
                >
                  {ROLE_META[approvalModal.member.role].shortLabel}
                </span>
                <span className="text-slate-400 font-bold">→</span>
                <span
                  className={`rounded-md px-2 py-0.5 font-semibold ${ROLE_META[approvalModal.targetRole].badgeClass}`}
                >
                  {ROLE_META[approvalModal.targetRole].label}
                </span>
              </div>
            </div>

            {/* Permissions Being Approved */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Permissions for {ROLE_META[approvalModal.targetRole].label}:
              </span>
              <ul className="space-y-1.5">
                {ROLE_META[approvalModal.targetRole].permissions.map((perm) => (
                  <li
                    key={perm}
                    className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400 shrink-0 mt-0.5" />
                    <span>{perm}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Explicit Owner Approval Checkbox */}
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={approvalConfirmed}
                onChange={(e) => setApprovalConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-lime-500"
              />
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                I confirm I am the Admin and I approve{' '}
                <span className="font-bold">{approvalModal.member.displayName}</span> as{' '}
                <span className="font-bold">
                  {ROLE_META[approvalModal.targetRole].label}
                </span>
                .
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setApprovalModal(null);
                  setApprovalConfirmed(false);
                }}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!approvalConfirmed}
                onClick={handleConfirmApproval}
                className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206] disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Approve as {ROLE_META[approvalModal.targetRole].shortLabel}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Complete Timestamped Activity History Modal */}
      <Modal
        open={Boolean(historyMember)}
        onClose={() => setHistoryMember(null)}
        title={
          historyMember
            ? `Activity History — ${historyMember.displayName}`
            : ''
        }
        maxWidthClass="max-w-4xl"
      >
        {historyMember && (
          <div className="space-y-4">
            {/* User Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-950 dark:text-white truncate">
                    {historyMember.displayName}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${ROLE_META[historyMember.role].badgeClass}`}
                  >
                    {ROLE_META[historyMember.role].shortLabel}
                  </span>
                </div>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {historyMember.email || historyMember.uid}
                </p>
              </div>
              <div className="text-right text-xs text-slate-500 dark:text-slate-400 font-mono">
                {activities.length} logged · {entryAndChangeCount} entries
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {(
                [
                  { id: 'all', label: `All Activity (${activities.length})` },
                  { id: 'changes', label: `Entries & Edits (${entryAndChangeCount})` },
                  {
                    id: 'visits',
                    label: `Visits & Sign-ins (${activities.length - entryAndChangeCount})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivityFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    activityFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Activity Timeline List */}
            {activitiesLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-lime-500" />
                <span>Loading complete activity history…</span>
              </div>
            ) : activitiesError ? (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
                {activitiesError}
              </div>
            ) : filteredActivities.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  No activity logged under this filter yet.
                </p>
                {historyMember.lastAction && (
                  <p>
                    Latest recorded summary: <span className="font-medium">{historyMember.lastAction}</span>
                  </p>
                )}
              </div>
            ) : (
              <div className="max-h-[58vh] overflow-auto rounded-xl border border-slate-200/80 dark:border-slate-800/80">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-100/95 dark:bg-slate-800/95 backdrop-blur-sm border-b border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">
                        Date &amp; Timestamp
                      </th>
                      <th className="py-2.5 px-3.5 font-semibold">
                        Entry / Edit / Update
                      </th>
                      <th className="py-2.5 px-3.5 font-semibold">
                        Viewed / Session
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                    {filteredActivities.map((act, index) => {
                      const meta = getActivityMeta(act.category);
                      const Icon = meta.icon;
                      const tsInfo = formatLastActive(act.createdAt);
                      const isChange =
                        act.category === 'entry' ||
                        act.category === 'doc' ||
                        act.category === 'admin';

                      return (
                        <tr
                          key={act.id}
                          className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          {/* Column 1: Date & Timestamp */}
                          <td className="py-3 px-3.5 whitespace-nowrap font-mono tabular-nums">
                            <div className="flex items-center gap-1.5 text-slate-900 dark:text-slate-100 font-semibold">
                              <span className="text-[11px] text-slate-400">#{index + 1}</span>
                              <CalendarClock className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400 shrink-0" />
                              <span>{tsInfo.exact}</span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 pl-5">
                              {tsInfo.relative}
                            </div>
                          </td>

                          {/* Column 2: Entry / Edit / Update */}
                          <td className="py-3 px-3.5">
                            {isChange ? (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${meta.pillClass}`}
                                  >
                                    <Icon className="h-3 w-3" />
                                    <span>{meta.label}</span>
                                  </span>
                                  <span className="font-semibold text-slate-950 dark:text-white break-words">
                                    {act.action}
                                  </span>
                                </div>
                                {act.detail && (
                                  <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                                    {act.detail}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                — No entry / edit
                              </span>
                            )}
                          </td>

                          {/* Column 3: Viewed / Session */}
                          <td className="py-3 px-3.5">
                            {!isChange ? (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${meta.pillClass}`}
                                  >
                                    <Icon className="h-3 w-3" />
                                    <span>{meta.label}</span>
                                  </span>
                                  <span className="font-medium text-slate-900 dark:text-slate-100 break-words">
                                    {act.action}
                                  </span>
                                </div>
                                {act.detail && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                                    {act.detail}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700/80 bg-slate-100/70 dark:bg-slate-800/60 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                <Eye className="h-3 w-3 text-slate-400" />
                                <span>
                                  {act.category === 'doc'
                                    ? 'mParivahan'
                                    : act.category === 'admin'
                                    ? 'Users / Admin'
                                    : act.action.startsWith('Quick Entry')
                                    ? 'Quick Entry'
                                    : 'Fleet Ledger'}
                                </span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Admin Approval Required to Remove User (Data Is Always Preserved) */}
      <Modal
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        title="Admin Approval Required · Remove Account"
      >
        {removeTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 space-y-1.5">
              <p className="text-sm font-bold text-rose-800 dark:text-rose-200">
                Approve full removal of {removeTarget.displayName}?
              </p>
              <p className="text-xs text-rose-700/90 dark:text-rose-200/85 leading-relaxed">
                This account will be completely removed from active users immediately. If they open or sign in again (whether Owner, Manager, or View Only), they will be sent straight to the Waiting for Admin Approval page with zero access until Admin approves them again.
              </p>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
              <span className="font-bold">Data stays 100% safe:</span> All income, revenue, maintenance, due entries, and mParivahan documents created by this user will remain completely untouched.
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onRemoveMember?.(removeTarget.uid, removeTarget.displayName);
                  setRemoveTarget(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Approve &amp; Remove</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
