import { useMemo, useState } from 'react';
import { ExternalLink, Mail, Navigation, Search } from 'lucide-react';
import type { AppState } from '../types/fleet';
import { resolveVehicleTrackingLink } from '../utils/trackingUrl';
import { ModuleLogo } from './ModuleLogo';

interface LiveTrackingViewProps {
  state: AppState;
}

export function LiveTrackingView({ state }: LiveTrackingViewProps) {
  const [query, setQuery] = useState('');

  const registeredVehicles = useMemo(
    () => state.veh.filter((v) => v && v.n && v.n !== 'Other'),
    [state.veh]
  );

  const linkedCount = useMemo(
    () =>
      registeredVehicles.filter((v) => Boolean(resolveVehicleTrackingLink(v)))
        .length,
    [registeredVehicles]
  );

  const filteredVehicles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return registeredVehicles;
    return registeredVehicles.filter(
      (v) =>
        v.n.toLowerCase().includes(q) ||
        (v.linkedGmail || '').toLowerCase().includes(q)
    );
  }, [registeredVehicles, query]);

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <ModuleLogo variant="tracking" size="md" />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white">
                Live Tracking
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Tap any vehicle to open its shared Find Hub / live location link on your phone or browser.
              </p>
            </div>
          </div>

          <div className="text-right font-mono tabular-nums">
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              Active Links
            </span>
            <span className="text-sm font-bold text-slate-950 dark:text-white">
              {linkedCount} / {registeredVehicles.length} Linked
            </span>
          </div>
        </div>

        {registeredVehicles.length > 0 && (
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search vehicle or linked Gmail…"
              className="w-full rounded-xl border border-slate-300/90 dark:border-slate-700/90 bg-slate-50/80 dark:bg-slate-950/70 pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </div>
        )}
      </section>

      {/* Read-Only Vehicle Tracking Cards */}
      {registeredVehicles.length === 0 ? (
        <div className="glass-panel rounded-2xl p-8 text-center space-y-1.5">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No vehicles registered yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Registered vehicles and their tracking links will appear here automatically.
          </p>
        </div>
      ) : filteredVehicles.length === 0 ? (
        <div className="glass-panel rounded-2xl p-8 text-center">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            No vehicles matched &ldquo;{query.trim()}&rdquo;.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredVehicles.map((v, idx) => {
            const resolved = resolveVehicleTrackingLink(v);
            const gmail = v.linkedGmail?.trim() || '';
            const isInactive = v.active === false;

            const statusSubtitle = !resolved
              ? 'Not Configured'
              : resolved.shareKind === 'shared'
              ? 'Shared Location Link Ready'
              : 'Owner Account Sign-In Required';

            return (
              <div
                key={v.n}
                style={{ animationDelay: `${Math.min(idx * 40, 240)}ms` }}
                className={`glass-panel ${
                  resolved ? 'glass-card-interactive' : ''
                } card-stagger-in group relative rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                  isInactive ? 'opacity-75' : ''
                }`}
              >
                {/* Full-card stretched external link when tracking is configured */}
                {resolved && (
                  <a
                    href={resolved.primaryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Track ${v.n} live location`}
                    className="absolute inset-0 z-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
                  />
                )}

                <div className="space-y-3 pointer-events-none">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <h3 className="font-mono text-lg font-bold tracking-tight text-slate-950 dark:text-white truncate">
                          {v.n}
                        </h3>
                        {isInactive && (
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            (Inactive)
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-0.5 text-[11px] font-medium ${
                          resolved?.shareKind === 'shared'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : resolved
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {statusSubtitle}
                      </p>
                    </div>

                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                        resolved?.shareKind === 'shared'
                          ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                          : resolved
                          ? 'border-sky-500/35 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                          : 'border-slate-300/70 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      <Navigation className="h-4 w-4" />
                    </div>
                  </div>

                  {gmail && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex max-w-full items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                        <span className="truncate font-mono">{gmail}</span>
                      </div>
                      {resolved?.accountUrl && (
                        <a
                          href={resolved.accountUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="pointer-events-auto relative z-10 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:underline whitespace-nowrap shrink-0"
                        >
                          <span>Owner Login</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-200/80 dark:border-slate-800/80 pt-3.5 pointer-events-none">
                  {resolved ? (
                    <span className="glass-btn-accent inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[#0c1206] whitespace-nowrap">
                      <Navigation className="h-4 w-4 shrink-0" />
                      <span>Track Location</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    </span>
                  ) : (
                    <span className="block py-2 text-center text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
                      Not Configured
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
