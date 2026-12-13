import { Zap, Wrench, TrendingUp, Wallet, Receipt, ArrowRight, Car, Lock } from 'lucide-react';
import type { AppState, PageView } from '../types/fleet';
import { MONTHS, formatCurrency } from '../data/seed';
import { getSortedVehicleDocAlerts } from '../utils/docStatus';

interface DashboardViewProps {
  state: AppState;
  currentYm: string;
  canQuickEntry: boolean;
  onNavigate: (page: PageView, options?: { ym?: string }) => void;
}

export function DashboardView({
  state,
  currentYm: _currentYm,
  canQuickEntry,
  onNavigate,
}: DashboardViewProps) {
  const now = new Date();
  const activeYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [cy, cm] = activeYm.split('-').map(Number);
  const currentMonthData = state.inc[activeYm] || {};
  const currentMonthTotal = Object.values(currentMonthData).reduce((sum, x) => sum + (+x || 0), 0);
  const activeVehiclesCount = state.veh.filter((v) => v.active !== false && v.n !== 'Other').length;

  const overdueMaint = state.mt.filter((r) => r.l - (r.c - r.p) < 0);
  const pendingDues = Object.values(state.dr).reduce(
    (sum, entries) => sum + entries.filter((e) => !e.ok).length,
    0
  );

  const docSummary = getSortedVehicleDocAlerts(state.docs);
  const topUrgentDoc = docSummary.urgentItems[0];
  const nextValidDoc = docSummary.items.find((i) => i.status.kind === 'valid');

  const docStatLine = (() => {
    if (docSummary.items.length === 0) {
      return 'No documents scanned yet';
    }
    if (docSummary.expiredCount > 0 || docSummary.expiringCount > 0) {
      const parts: string[] = [];
      if (docSummary.expiredCount > 0) {
        parts.push(`${docSummary.expiredCount} late / expired`);
      }
      if (docSummary.expiringCount > 0) {
        parts.push(`${docSummary.expiringCount} expiring soon`);
      }
      const nextHint = topUrgentDoc
        ? ` · ${topUrgentDoc.vehicle} ${topUrgentDoc.item.docType} (${topUrgentDoc.status.sublabel})`
        : '';
      return `${parts.join(' · ')}${nextHint}`;
    }
    return nextValidDoc
      ? `All ${docSummary.items.length} active · Next: ${nextValidDoc.vehicle} ${nextValidDoc.item.docType} (${nextValidDoc.status.formattedDate})`
      : `All ${docSummary.items.length} tracked documents active`;
  })();

  const modules: {
    id: PageView;
    title: string;
    desc: string;
    stat: string;
    statAlert?: 'danger' | 'warn';
    spanFull?: boolean;
    icon: typeof Wrench;
    iconBoxClass: string;
  }[] = [
    {
      id: 'inc',
      title: 'Income',
      desc: 'Daily vehicle collections & monthly target grid',
      stat: `${MONTHS[cm - 1]?.slice(0, 3)} ${cy}: Rs ${formatCurrency(currentMonthTotal)}`,
      icon: Wallet,
      iconBoxClass:
        'bg-lime-500/15 text-lime-700 dark:bg-lime-400/15 dark:text-lime-300 border border-lime-500/25',
    },
    {
      id: 'rev',
      title: 'Revenue',
      desc: 'Annual summary, monthly share & growth trends',
      stat: `Monthly target: Rs ${formatCurrency(state.target)}`,
      icon: TrendingUp,
      iconBoxClass:
        'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300 border border-emerald-500/20',
    },
    {
      id: 'mt',
      title: 'Maintenance',
      desc: 'Engine oil intervals, odometer logs & garage bills',
      stat:
        overdueMaint.length > 0
          ? `${overdueMaint.length} overdue service alert${overdueMaint.length > 1 ? 's' : ''}`
          : `${state.mt.length} service records logged`,
      statAlert: overdueMaint.length > 0 ? 'warn' : undefined,
      icon: Wrench,
      iconBoxClass:
        'bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300 border border-amber-500/20',
    },
    {
      id: 'due',
      title: 'Due List',
      desc: 'Driver advances, recoveries & admin approvals',
      stat:
        pendingDues > 0
          ? `${pendingDues} pending approval${pendingDues > 1 ? 's' : ''}`
          : `${Object.keys(state.dr).length} active driver ledgers`,
      icon: Receipt,
      iconBoxClass:
        'bg-rose-500/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300 border border-rose-500/20',
    },
    {
      id: 'docs',
      title: 'mParivahan',
      desc: '',
      stat: docStatLine,
      statAlert:
        docSummary.expiredCount > 0
          ? 'danger'
          : docSummary.expiringCount > 0
          ? 'warn'
          : undefined,
      icon: Car,
      iconBoxClass:
        'bg-teal-500/15 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300 border border-teal-500/25',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Olive-Lime Glass Hero Card + Quick Entry */}
      <div className="glass-hero card-stagger-in rounded-2xl p-5 sm:p-6 text-white space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 shadow-inner">
              <Zap className="h-6 w-6 text-emerald-400 fill-emerald-400/25" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-lime-200/80 font-medium">Fleet Overview</p>
              <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-white">
                Aupna Auto
              </h2>
            </div>
          </div>

          {canQuickEntry ? (
            <button
              type="button"
              onClick={() => onNavigate('quick')}
              className="glass-btn-accent group inline-flex items-center gap-3 rounded-xl px-5 sm:px-6 py-3 sm:py-3.5 text-base font-semibold text-[#0c1206] transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Zap className="h-5 w-5 text-[#0c1206] shrink-0" />
              <span>Quick Entry</span>
              <ArrowRight className="h-5 w-5 text-[#0c1206]/80 group-hover:translate-x-0.5 transition-transform shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('quick')}
              className="inline-flex items-center gap-2.5 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-semibold text-lime-100/90 hover:bg-white/15 transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Lock className="h-4 w-4 shrink-0" />
              <span>View Only Mode</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="glass-subtile rounded-xl px-4 py-3">
            <span className="block text-[11px] font-medium text-lime-100/75">
              Current Month ({MONTHS[cm - 1]?.slice(0, 3)} {cy})
            </span>
            <span className="mt-1 block font-mono text-base font-semibold tabular-nums text-white">
              Rs {formatCurrency(currentMonthTotal)}
            </span>
          </div>
          <div className="glass-subtile rounded-xl px-4 py-3">
            <span className="block text-[11px] font-medium text-lime-100/75">
              Monthly Target &amp; Active Fleet
            </span>
            <span className="mt-1 block font-mono text-base font-semibold tabular-nums text-white">
              Rs {formatCurrency(state.target)} · {activeVehiclesCount} Vehicles
            </span>
          </div>
        </div>
      </div>

      {/* Module Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {modules.map((mod, idx) => {
          const Icon = mod.icon;
          const statClass =
            mod.statAlert === 'danger'
              ? 'text-rose-600 dark:text-rose-400 font-semibold'
              : mod.statAlert === 'warn'
              ? 'text-amber-600 dark:text-amber-400 font-semibold'
              : 'text-slate-700 dark:text-slate-300';
          return (
            <button
              key={mod.id}
              type="button"
              style={{ animationDelay: `${45 + idx * 45}ms` }}
              onClick={() =>
                onNavigate(mod.id, mod.id === 'inc' ? { ym: activeYm } : undefined)
              }
              className={`glass-panel glass-card-interactive card-stagger-in group text-left rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer ${
                mod.spanFull ? 'sm:col-span-2' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${mod.iconBoxClass}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <ArrowRight className="h-4 w-4 text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white group-hover:translate-x-0.5 transition-all" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-950 dark:text-white">
                  {mod.title}
                </h3>
                {mod.desc && (
                  <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                    {mod.desc}
                  </p>
                )}
              </div>
              <div
                className={`border-t border-slate-200/80 dark:border-slate-700/70 pt-3 text-xs font-mono font-medium tabular-nums ${statClass}`}
              >
                {mod.stat}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
