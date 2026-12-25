import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Clock,
  Mail,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import type { FleetMemberRecord, UserRole } from '../types/fleet';
import { Modal } from './Modal';

interface PendingUsersModalProps {
  open: boolean;
  onClose: () => void;
  pendingMembers: FleetMemberRecord[];
  onApproveMember?: (memberUid: string, displayName: string, role: UserRole) => void;
  onSetMemberBlockStatus?: (memberUid: string, displayName: string, blocked: boolean) => void;
  onRemoveMember?: (memberUid: string, displayName: string) => void;
  onOpenUsersPage?: () => void;
}

const APPROVAL_WINDOW_MS = 24 * 60 * 60 * 1000;

function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatRequestedAt(ts: number): string {
  return new Date(ts).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getAuthMethodInfo(method?: 'google' | 'apple' | 'phone') {
  if (method === 'phone') {
    return {
      label: 'SMS OTP',
      icon: Smartphone,
      cls: 'border-lime-500/40 bg-lime-500/15 text-lime-700 dark:text-lime-200',
    };
  }
  if (method === 'apple') {
    return {
      label: 'Apple ID',
      icon: ShieldCheck,
      cls: 'border-slate-400/50 bg-slate-500/15 text-slate-700 dark:text-slate-200',
    };
  }
  return {
    label: 'Gmail',
    icon: Mail,
    cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200',
  };
}

export function PendingUsersModal({
  open,
  onClose,
  pendingMembers,
  onApproveMember,
  onSetMemberBlockStatus,
  onRemoveMember,
  onOpenUsersPage,
}: PendingUsersModalProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedRoles, setSelectedRoles] = useState<Record<string, UserRole>>({});
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);

  // Live 1-second tick for 24-hour remaining countdown while modal is open
  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  // Clear inline confirm when modal closes
  useEffect(() => {
    if (!open) setConfirmRemoveUid(null);
  }, [open]);

  // Close cleanly once every pending request has been handled
  useEffect(() => {
    if (open && pendingMembers.length === 0) {
      onClose();
    }
  }, [open, pendingMembers.length, onClose]);

  const sortedPending = useMemo(() => {
    return [...pendingMembers].sort((a, b) => {
      const aTs = a.approvalRequestedAtMs || a.joinedAt || 0;
      const bTs = b.approvalRequestedAtMs || b.joinedAt || 0;
      return aTs - bTs; // Most urgent (oldest waiting) first
    });
  }, [pendingMembers]);

  const getRoleForMember = (m: FleetMemberRecord): UserRole =>
    selectedRoles[m.uid] ?? 'viewer';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Access Requests (${pendingMembers.length})`}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        {pendingMembers.length === 0 ? (
          <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] px-4 py-6 text-center space-y-2">
            <ShieldCheck className="h-8 w-8 mx-auto text-emerald-500/80 dark:text-[#a3e635]" />
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              No pending approval requests
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              When a new user signs in with Gmail or Apple ID, their 24-hour approval request will appear right here.
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            <UserPlus className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
            <p className="leading-relaxed">
              These users are waiting for your permission inside the 24-hour approval window. Choose a role to approve, block temporarily, or remove access (fleet data always stays safe).
            </p>
          </div>
        )}

        <div className="space-y-3">
          {sortedPending.map((member) => {
            const requestedAtMs = member.approvalRequestedAtMs || member.joinedAt || nowMs;
            const remainingMs = Math.max(0, requestedAtMs + APPROVAL_WINDOW_MS - nowMs);
            const isExpired = remainingMs === 0;
            const progressPct = Math.min(100, Math.max(0, (remainingMs / APPROVAL_WINDOW_MS) * 100));
            const authInfo = getAuthMethodInfo(member.authMethod);
            const AuthIcon = authInfo.icon;
            const chosenRole = getRoleForMember(member);
            const isConfirmingRemove = confirmRemoveUid === member.uid;
            const contactLine =
              member.phone && member.email && !member.email.endsWith('@phone.apnaauto.local')
                ? `${member.phone} · ${member.email}`
                : member.phone ||
                  (member.email && !member.email.endsWith('@phone.apnaauto.local')
                    ? member.email
                    : 'No contact details');

            return (
              <div
                key={member.uid}
                className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/75 dark:bg-slate-950/60 p-3.5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {member.displayName || 'New User'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${authInfo.cls}`}
                      >
                        <AuthIcon className="h-2.5 w-2.5 shrink-0" />
                        <span>{authInfo.label}</span>
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 break-all">
                      {contactLine}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Requested: {formatRequestedAt(requestedAtMs)}
                    </p>
                  </div>

                  <div
                    className={`shrink-0 text-right rounded-lg border px-2.5 py-1.5 ${
                      isExpired
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-200'
                        : 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    <div className="flex items-center justify-end gap-1 text-[10px] font-semibold uppercase tracking-wide">
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>{isExpired ? '24h Passed' : 'Left'}</span>
                    </div>
                    <div className="font-mono text-xs font-bold tabular-nums mt-0.5">
                      {isExpired ? 'Review Now' : formatCountdown(remainingMs)}
                    </div>
                  </div>
                </div>

                {/* 24h Remaining Progress Bar */}
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isExpired
                        ? 'bg-rose-500'
                        : remainingMs < 4 * 3_600_000
                        ? 'bg-amber-500'
                        : 'bg-lime-500'
                    }`}
                    style={{ width: `${isExpired ? 100 : progressPct}%` }}
                  />
                </div>

                {isConfirmingRemove ? (
                  <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 space-y-2">
                    <div className="flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                      <span>
                        Approve full removal of <strong>{member.displayName || 'this user'}</strong>? They will be removed immediately and must get Admin approval again to enter. All fleet data stays 100% safe.
                      </span>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveUid(null)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmRemoveUid(null);
                          onRemoveMember?.(member.uid, member.displayName || 'User');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Approve &amp; Remove</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <label
                        htmlFor={`approve-role-${member.uid}`}
                        className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0"
                      >
                        Role:
                      </label>
                      <select
                        id={`approve-role-${member.uid}`}
                        value={chosenRole}
                        onChange={(e) =>
                          setSelectedRoles((prev) => ({
                            ...prev,
                            [member.uid]: e.target.value as UserRole,
                          }))
                        }
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-lime-500/50 cursor-pointer"
                      >
                        <option value="viewer">General (View Only)</option>
                        <option value="manager">Manager</option>
                        <option value="owner">Owner</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onApproveMember && (
                        <button
                          type="button"
                          onClick={() =>
                            onApproveMember(
                              member.uid,
                              member.displayName || 'User',
                              chosenRole
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg glass-btn-accent px-3 py-1.5 text-xs font-semibold text-[#0c1206] cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                      )}
                      {onSetMemberBlockStatus && (
                        <button
                          type="button"
                          onClick={() =>
                            onSetMemberBlockStatus(
                              member.uid,
                              member.displayName || 'User',
                              true
                            )
                          }
                          title="Block temporarily (data stays safe)"
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-400/60 dark:border-amber-700/70 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 cursor-pointer"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>Block</span>
                        </button>
                      )}
                      {onRemoveMember && (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveUid(member.uid)}
                          title="Reject request & remove user"
                          aria-label={`Reject ${member.displayName || 'user'}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300/80 dark:border-rose-900/60 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {onOpenUsersPage && (
          <div className="flex items-center justify-end border-t border-slate-200 dark:border-slate-800 pt-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenUsersPage();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Open Users Page</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
