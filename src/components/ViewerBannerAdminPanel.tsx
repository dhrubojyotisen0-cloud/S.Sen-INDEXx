import { useState } from 'react';
import {
  Bell,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Lock,
  MessageSquareText,
  Unlock,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { FleetMemberRecord, Vehicle, ViewerBannerConfig } from '../types/fleet';

interface ViewerBannerAdminPanelProps {
  members: FleetMemberRecord[];
  vehicles: Vehicle[];
  onSaveMemberBanner: (
    memberUid: string,
    displayName: string,
    params: { assignedVehicle: string; bannerConfig: ViewerBannerConfig }
  ) => void;
}

interface DraftEntry {
  assignedVehicle: string;
  showNotifications: boolean;
  showDaysDriven: boolean;
  showLeaveCount: boolean;
  showLeaveDates: boolean;
  showDueAmount: boolean;
  customMessage: string;
}

function toDraft(member: FleetMemberRecord): DraftEntry {
  const cfg = member.bannerConfig || {};
  return {
    assignedVehicle: member.assignedVehicle || '',
    showNotifications: cfg.showNotifications !== false,
    showDaysDriven: cfg.showDaysDriven !== false,
    showLeaveCount: cfg.showLeaveCount !== false,
    showLeaveDates: cfg.showLeaveDates !== false,
    showDueAmount: cfg.showDueAmount === true,
    customMessage: cfg.customMessage || '',
  };
}

export function ViewerBannerAdminPanel({
  members,
  vehicles,
  onSaveMemberBanner,
}: ViewerBannerAdminPanelProps) {
  const viewerMembers = members.filter((m) => m.role === 'viewer');
  const selectableVehicles = vehicles.filter((v) => v && v.n && v.n !== 'Other');
  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>({});

  const getDraft = (m: FleetMemberRecord): DraftEntry => drafts[m.uid] ?? toDraft(m);

  const patchDraft = (m: FleetMemberRecord, patch: Partial<DraftEntry>) => {
    setDrafts((prev) => ({
      ...prev,
      [m.uid]: { ...(prev[m.uid] ?? toDraft(m)), ...patch },
    }));
  };

  if (viewerMembers.length === 0) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center space-y-2">
        <Car className="h-8 w-8 mx-auto text-slate-400 dark:text-slate-500" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          No View Only Members Yet
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
          Once you approve a user as General (View Only), you can lock their vehicle and control what appears on their Dashboard banner here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-lime-500/30 bg-lime-500/10 px-4 py-3 text-xs text-slate-700 dark:text-lime-100 leading-relaxed">
        Control what each View Only user sees on their green Dashboard banner. Once a vehicle is registered or assigned here, the user cannot change it from their Dashboard unless you unlock it.
      </div>

      <div className="space-y-4">
        {viewerMembers.map((member) => {
          const d = getDraft(member);
          const isLocked = Boolean(d.assignedVehicle.trim());
          const toggleItems: Array<{
            key: keyof Pick<
              DraftEntry,
              'showNotifications' | 'showDaysDriven' | 'showLeaveCount' | 'showLeaveDates' | 'showDueAmount'
            >;
            label: string;
            icon: typeof Bell;
          }> = [
            { key: 'showNotifications', label: 'Notifications', icon: Bell },
            { key: 'showDaysDriven', label: 'Days Driven', icon: CheckCircle2 },
            { key: 'showLeaveCount', label: 'Leave Count', icon: XCircle },
            { key: 'showLeaveDates', label: 'Leave Dates', icon: Calendar },
            { key: 'showDueAmount', label: 'Due Amount', icon: Wallet },
          ];

          return (
            <div
              key={member.uid}
              className="glass-panel rounded-2xl p-4 sm:p-5 space-y-4 border border-slate-200/80 dark:border-white/10"
            >
              {/* Viewer Identity */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/10 pb-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {member.displayName || 'Viewer'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {member.email || member.phone || 'View Only Account'}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    isLocked
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-200'
                  }`}
                >
                  {isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  <span>{isLocked ? `Locked: ${d.assignedVehicle}` : 'Unlocked'}</span>
                </span>
              </div>

              {/* Vehicle Assignment / Lock */}
              <div className="flex flex-wrap items-end gap-2.5">
                <div className="flex-1 min-w-[200px] space-y-1">
                  <label
                    htmlFor={`banner-veh-${member.uid}`}
                    className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                  >
                    Registered Vehicle
                  </label>
                  <select
                    id={`banner-veh-${member.uid}`}
                    value={d.assignedVehicle}
                    onChange={(e) => patchDraft(member, { assignedVehicle: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-lime-500/40 cursor-pointer"
                  >
                    <option value="">Not locked (Viewer can search once)</option>
                    {selectableVehicles.map((v) => (
                      <option key={v.n} value={v.n}>
                        {v.n}
                      </option>
                    ))}
                  </select>
                </div>

                {d.assignedVehicle && (
                  <button
                    type="button"
                    onClick={() => patchDraft(member, { assignedVehicle: '' })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/10 hover:bg-amber-500/20 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-200 transition-colors cursor-pointer"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    <span>Unlock</span>
                  </button>
                )}
              </div>

              {/* Banner Slide Visibility Toggles */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Show Inside Advertisement Banner
                </p>
                <div className="flex flex-wrap gap-2">
                  {toggleItems.map(({ key, label, icon: Icon }) => {
                    const enabled = d[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => patchDraft(member, { [key]: !enabled })}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                          enabled
                            ? 'border-lime-500/60 bg-lime-500/20 text-lime-800 dark:text-lime-200'
                            : 'border-slate-300 dark:border-white/15 bg-slate-100/70 dark:bg-white/[0.04] text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{label}</span>
                        <span className="text-[10px] font-mono uppercase">
                          {enabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Custom Advertisement / Notice Message */}
              <div className="space-y-1">
                <label
                  htmlFor={`banner-msg-${member.uid}`}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                >
                  <MessageSquareText className="h-3.5 w-3.5" />
                  <span>Custom Banner Message (Optional)</span>
                </label>
                <input
                  id={`banner-msg-${member.uid}`}
                  type="text"
                  maxLength={200}
                  value={d.customMessage}
                  onChange={(e) => patchDraft(member, { customMessage: e.target.value })}
                  placeholder="Write a notice or announcement for this user"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-lime-500/40"
                />
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onSaveMemberBanner(member.uid, member.displayName || 'Viewer', {
                      assignedVehicle: d.assignedVehicle,
                      bannerConfig: {
                        showNotifications: d.showNotifications,
                        showDaysDriven: d.showDaysDriven,
                        showLeaveCount: d.showLeaveCount,
                        showLeaveDates: d.showLeaveDates,
                        showDueAmount: d.showDueAmount,
                        customMessage: d.customMessage.trim(),
                      },
                    });
                    setDrafts((prev) => {
                      const next = { ...prev };
                      delete next[member.uid];
                      return next;
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl glass-btn-accent px-4 py-2 text-xs font-bold text-[#0c1206] cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Save Banner</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
