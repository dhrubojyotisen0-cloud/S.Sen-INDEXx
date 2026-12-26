import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  Bell,
  Car,
  FileText,
  IndianRupee,
  ShieldCheck,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type { FleetNotificationKind, FleetNotificationRecord, PageView } from '../types/fleet';

interface NotificationCenterProps {
  uid: string;
  notifications: FleetNotificationRecord[];
  isViewer: boolean;
  canSeeAdminAlerts: boolean;
  privacyMode?: boolean;
  onNavigate: (page: PageView, opts?: { ym?: string; event?: ReactMouseEvent<HTMLElement> }) => void;
}

const SEEN_IDS_PREFIX = 'aa_notif_seen_ids_v1_';
const MAX_STORED_IDS = 200;

function loadSeenIds(uid: string): Set<string> {
  if (!uid) return new Set();
  try {
    const raw = localStorage.getItem(`${SEEN_IDS_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((id): id is string => typeof id === 'string'));
    }
    return new Set();
  } catch {
    return new Set();
  }
}

function saveSeenIds(uid: string, ids: Set<string>): void {
  if (!uid) return;
  try {
    const arr = Array.from(ids);
    const trimmed = arr.length > MAX_STORED_IDS ? arr.slice(arr.length - MAX_STORED_IDS) : arr;
    localStorage.setItem(`${SEEN_IDS_PREFIX}${uid}`, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
}

function formatRelativeTime(ms: number | null): string {
  if (!ms) return 'Just now';
  const diff = Math.max(0, Date.now() - ms);
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'Just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  try {
    return new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  } catch {
    return '';
  }
}

function pageForKind(kind: FleetNotificationKind): PageView {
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
}

function iconForKind(kind: FleetNotificationKind) {
  switch (kind) {
    case 'maintenance':
      return { Icon: Wrench, cls: 'bg-amber-500/15 text-amber-300 border-amber-400/25' };
    case 'docs':
      return { Icon: FileText, cls: 'bg-sky-500/15 text-sky-300 border-sky-400/25' };
    case 'due':
      return { Icon: Wallet, cls: 'bg-rose-500/15 text-rose-300 border-rose-400/25' };
    case 'vehicle':
      return { Icon: Car, cls: 'bg-lime-500/15 text-lime-300 border-lime-400/25' };
    case 'admin':
      return { Icon: ShieldCheck, cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25' };
    case 'income':
    default:
      return { Icon: IndianRupee, cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25' };
  }
}

export function NotificationCenter({
  uid,
  notifications,
  isViewer,
  canSeeAdminAlerts,
  privacyMode = false,
  onNavigate,
}: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const [seenIds, setSeenIds] = useState<Set<string>>(() => loadSeenIds(uid));
  const [viewedBatch, setViewedBatch] = useState<FleetNotificationRecord[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSeenIds(loadSeenIds(uid));
    setViewedBatch([]);
    setOpen(false);
  }, [uid]);

  const unseenNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (n.kind === 'admin' && !canSeeAdminAlerts) return false;
      if (n.kind === 'income' && isViewer) return false;
      if (n.actorUid && uid && n.actorUid === uid) return false;
      return !seenIds.has(n.id);
    });
  }, [notifications, canSeeAdminAlerts, isViewer, uid, seenIds]);

  const markIdsSeen = useCallback(
    (idsToMark: string[]) => {
      if (idsToMark.length === 0) return;
      setSeenIds((prev) => {
        const next = new Set(prev);
        let changed = false;
        for (const id of idsToMark) {
          if (!next.has(id)) {
            next.add(id);
            changed = true;
          }
        }
        if (changed) {
          saveSeenIds(uid, next);
          return next;
        }
        return prev;
      });
    },
    [uid]
  );

  const closeAndClearViewed = useCallback(() => {
    if (viewedBatch.length > 0) {
      markIdsSeen(viewedBatch.map((n) => n.id));
    }
    setViewedBatch([]);
    setOpen(false);
  }, [viewedBatch, markIdsSeen]);

  // Close popover when clicking outside or pressing Escape (and clear viewed items)
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closeAndClearViewed();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAndClearViewed();
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, closeAndClearViewed]);

  const handleToggleOpen = () => {
    if (open) {
      closeAndClearViewed();
    } else {
      setViewedBatch(unseenNotifications);
      setOpen(true);
    }
  };

  // Show the snapshot captured when opened so items don't vanish mid-read,
  // plus any brand new items that arrive live while the drawer is open.
  const displayedItems = useMemo(() => {
    if (!open) return unseenNotifications;
    const map = new Map<string, FleetNotificationRecord>();
    for (const n of unseenNotifications) map.set(n.id, n);
    for (const n of viewedBatch) {
      if (!map.has(n.id)) map.set(n.id, n);
    }
    return Array.from(map.values())
      .filter((n) => !(n.kind === 'income' && isViewer) && !(n.kind === 'admin' && !canSeeAdminAlerts))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [open, unseenNotifications, viewedBatch, isViewer, canSeeAdminAlerts]);

  const badgeCount = unseenNotifications.length;

  if (!open && badgeCount === 0) {
    return null;
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label="Notifications"
        title="Notifications"
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white/70 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
      >
        <Bell className="h-4 w-4" />
        {!open && badgeCount > 0 && (
          <span className="absolute -top-1 -right-1 flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white shadow-sm ring-2 ring-[#0b0e08]">
            {badgeCount > 9 ? '9+' : badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-3 top-16 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[22rem] rounded-2xl border border-lime-400/20 bg-[#0d1209]/95 shadow-2xl shadow-black/60 backdrop-blur-xl overflow-hidden modal-panel-in"
        >
          {/* Minimal Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="h-4 w-4 text-lime-300 shrink-0" />
              <h3 className="text-sm font-bold text-white truncate">Notifications</h3>
            </div>
            <button
              type="button"
              onClick={closeAndClearViewed}
              aria-label="Close notifications"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Simple Update List */}
          <div className="max-h-[62vh] sm:max-h-[26rem] overflow-y-auto divide-y divide-white/[0.06]">
            {displayedItems.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <Bell className="h-6 w-6 mx-auto text-slate-500 mb-2" />
                <p className="text-xs font-medium text-slate-400">
                  No new notifications.
                </p>
              </div>
            ) : (
              displayedItems.map((n) => {
                const { Icon, cls } = iconForKind(n.kind);
                const rawPage = pageForKind(n.kind);
                const targetPage: PageView =
                  isViewer &&
                  (rawPage === 'inc' ||
                    rawPage === 'rev' ||
                    rawPage === 'admin' ||
                    rawPage === 'users' ||
                    rawPage === 'quick')
                    ? 'home'
                    : rawPage;

                const title = privacyMode ? 'Apna360 Update' : n.title;
                const body = privacyMode ? '' : n.body;

                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={(e) => {
                      markIdsSeen([n.id]);
                      setViewedBatch((prev) => prev.filter((item) => item.id !== n.id));
                      setOpen(false);
                      onNavigate(privacyMode ? 'home' : targetPage, {
                        ym:
                          !privacyMode &&
                          !isViewer &&
                          n.kind === 'income' &&
                          n.dateStr &&
                          /^\d{4}-\d{2}/.test(n.dateStr)
                            ? n.dateStr.slice(0, 7)
                            : undefined,
                        event: e,
                      });
                    }}
                    className="w-full text-left px-3.5 py-3 flex items-start gap-3 transition-colors hover:bg-white/[0.06] cursor-pointer"
                  >
                    <div
                      className={`mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg border shrink-0 ${cls}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-slate-100 leading-snug truncate">
                          {title}
                        </p>
                        <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap shrink-0 pt-0.5">
                          {formatRelativeTime(n.createdAt)}
                        </span>
                      </div>
                      {body && (
                        <p className="mt-0.5 text-[11px] text-slate-300/90 line-clamp-2 leading-snug">
                          {body}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
