import { useMemo, useState } from 'react';
import {
  Users,
  Search,
  X,
  ShieldCheck,
  Briefcase,
  Eye,
  Clock,
  Activity,
  Lock,
  Mail,
} from 'lucide-react';
import type { FleetMemberRecord, UserRole } from '../types/fleet';
import { ADMIN_EMAIL } from '../firebase';

interface UsersViewProps {
  members: FleetMemberRecord[];
  currentUserUid: string;
  onChangeRole: (memberUid: string, displayName: string, nextRole: UserRole) => void;
}

const ROLE_META: Record<
  UserRole,
  {
    label: string;
    shortLabel: string;
    desc: string;
    badgeClass: string;
  }
> = {
  viewer: {
    label: 'General (View Only)',
    shortLabel: 'View Only',
    desc: 'View all tabs only. No Quick Entry or edits anywhere.',
    badgeClass:
      'border border-slate-300/80 dark:border-slate-700 bg-slate-200/70 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200',
  },
  manager: {
    label: 'Manager',
    shortLabel: 'Manager',
    desc: 'Quick Entry + full mParivahan access + view all ledgers.',
    badgeClass:
      'border border-lime-500/40 bg-lime-500/15 text-lime-800 dark:text-lime-200',
  },
  owner: {
    label: 'Owner (Admin)',
    shortLabel: 'Owner',
    desc: 'Full control over Income, Maintenance, Due List, Users & Admin.',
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
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  return { relative, exact };
}

export function UsersView({
  members,
  currentUserUid,
  onChangeRole,
}: UsersViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');

  const counts = useMemo(() => {
    let viewer = 0;
    let manager = 0;
    let owner = 0;
    members.forEach((m) => {
      if (m.role === 'owner') owner++;
      else if (m.role === 'manager') manager++;
      else viewer++;
    });
    return { total: members.length, viewer, manager, owner };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter !== 'ALL' && m.role !== roleFilter) return false;
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.lastAction.toLowerCase().includes(q)
      );
    });
  }, [members, roleFilter, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Header + Summary Counts */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime-500/15 text-lime-700 dark:bg-lime-400/15 dark:text-lime-300 border border-lime-500/25">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                Users &amp; Access Control
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Monitor signed-in Gmail accounts, last activity, and assign General, Manager, or Owner permissions.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-2.5">
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Total Gmail Users
            </span>
            <span className="mt-1 block font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
              {counts.total}
            </span>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-2.5">
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              General (View Only)
            </span>
            <span className="mt-1 block font-mono text-lg font-bold tabular-nums text-slate-800 dark:text-slate-200">
              {counts.viewer}
            </span>
          </div>
          <div className="rounded-xl border border-lime-500/25 bg-lime-500/10 px-3.5 py-2.5">
            <span className="block text-[11px] font-medium text-lime-800 dark:text-lime-300">
              Managers
            </span>
            <span className="mt-1 block font-mono text-lg font-bold tabular-nums text-lime-800 dark:text-lime-200">
              {counts.manager}
            </span>
          </div>
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5">
            <span className="block text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
              Owners (Admin)
            </span>
            <span className="mt-1 block font-mono text-lg font-bold tabular-nums text-emerald-800 dark:text-emerald-200">
              {counts.owner}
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
              { id: 'viewer', label: 'View Only' },
              { id: 'manager', label: 'Manager' },
              { id: 'owner', label: 'Owner' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
            const timeInfo = formatLastActive(member.lastActiveAt);
            const initial = (member.displayName || member.email || 'U')
              .trim()
              .charAt(0)
              .toUpperCase();
            const roleMeta = ROLE_META[member.role];

            return (
              <div
                key={member.uid}
                className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                {/* Identity + Activity */}
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime-500/15 border border-lime-500/30 font-display text-base font-bold text-lime-800 dark:text-lime-200">
                    {initial}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-950 dark:text-white truncate">
                        {member.displayName}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${roleMeta.badgeClass}`}
                      >
                        {roleMeta.shortLabel}
                      </span>
                      {isPrimaryOwner && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <Lock className="h-3 w-3" />
                          Primary Owner
                        </span>
                      )}
                      {isSelf && !isPrimaryOwner && (
                        <span className="inline-flex items-center rounded-md bg-slate-200/80 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          You
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5 font-mono truncate">
                        <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">
                          {member.email || 'Email updates on next sign-in'}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <Clock className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400 shrink-0" />
                        <span>
                          {timeInfo.relative} ({timeInfo.exact})
                        </span>
                      </span>
                    </div>

                    <div className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200">
                      <Activity className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400 shrink-0" />
                      <span className="font-medium">Last activity:</span>
                      <span className="truncate">{member.lastAction || 'Signed in'}</span>
                    </div>
                  </div>
                </div>

                {/* Role Selector */}
                <div className="flex flex-col sm:items-end gap-1.5 shrink-0">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Access Level
                  </span>
                  {isPrimaryOwner ? (
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <Lock className="h-3.5 w-3.5" />
                      <span>Locked as Owner</span>
                    </div>
                  ) : (
                    <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800/90 p-1 border border-slate-200/80 dark:border-slate-700/80">
                      {(['viewer', 'manager', 'owner'] as const).map((r) => {
                        const active = member.role === r;
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() => {
                              if (!active) {
                                onChangeRole(member.uid, member.displayName, r);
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
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
