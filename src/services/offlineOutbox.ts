import type { AccountApprovalStatus, AppState, OfflineOutboxItem } from '../types/fleet';

const OUTBOX_KEY_PREFIX = 'va_offline_outbox_v1_';
const FULL_STATE_CACHE_PREFIX = 'va_full_ws_cache_v1_';
const LAST_PROFILE_KEY = 'va_last_user_profile_v1';

export interface CachedUserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'viewer' | 'manager' | 'owner';
  adminPanelAllowed?: boolean;
  approvalStatus?: AccountApprovalStatus;
  approvalRequestedAtMs?: number;
  cachedAtMs: number;
}

export function loadCachedUserProfile(): CachedUserProfile | null {
  try {
    const raw = localStorage.getItem(LAST_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedUserProfile>;
    if (!parsed.uid || typeof parsed.uid !== 'string') return null;
    const approvalStatus: AccountApprovalStatus =
      parsed.approvalStatus === 'pending' || parsed.approvalStatus === 'blocked'
        ? parsed.approvalStatus
        : 'approved';
    return {
      uid: parsed.uid,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : 'User',
      role:
        parsed.role === 'owner' || parsed.role === 'manager' || parsed.role === 'viewer'
          ? parsed.role
          : 'viewer',
      adminPanelAllowed: typeof parsed.adminPanelAllowed === 'boolean' ? parsed.adminPanelAllowed : true,
      approvalStatus,
      approvalRequestedAtMs:
        typeof parsed.approvalRequestedAtMs === 'number' && parsed.approvalRequestedAtMs > 0
          ? parsed.approvalRequestedAtMs
          : undefined,
      cachedAtMs: Number(parsed.cachedAtMs) || 0,
    };
  } catch {
    return null;
  }
}

export function saveCachedUserProfile(profile: CachedUserProfile): void {
  try {
    localStorage.setItem(LAST_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage write errors
  }
}

export function clearCachedUserProfile(): void {
  try {
    localStorage.removeItem(LAST_PROFILE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function loadFullWorkspaceCache(uid: string): AppState | null {
  try {
    const raw = localStorage.getItem(`${FULL_STATE_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed || !Array.isArray(parsed.veh) || !parsed.inc) return null;
    return parsed as AppState;
  } catch {
    return null;
  }
}

export function saveFullWorkspaceCache(uid: string, state: AppState): void {
  try {
    // Compact heavy base64 images if needed so full state cache stays quick & safe
    const compactMt = (state.mt || []).map((m) => ({
      ...m,
      ph: m.ph && m.ph.length <= 24000 ? m.ph : '',
    }));
    const compactDocs: NonNullable<AppState['docs']> = {};
    for (const [k, rec] of Object.entries(state.docs || {})) {
      if (!rec) continue;
      compactDocs[k] = {
        ...rec,
        screenshot: rec.screenshot && rec.screenshot.length <= 24000 ? rec.screenshot : undefined,
      };
    }
    const payload = {
      ...state,
      mt: compactMt,
      docs: compactDocs,
    };
    localStorage.setItem(`${FULL_STATE_CACHE_PREFIX}${uid}`, JSON.stringify(payload));
  } catch {
    // Retry without images if quota is tight
    try {
      const bare = {
        ...state,
        mt: (state.mt || []).map((m) => ({ ...m, ph: '' })),
        docs: Object.fromEntries(
          Object.entries(state.docs || {}).map(([k, rec]) => [
            k,
            { ...rec, screenshot: undefined },
          ])
        ),
      };
      localStorage.setItem(`${FULL_STATE_CACHE_PREFIX}${uid}`, JSON.stringify(bare));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function clearFullWorkspaceCache(uid: string): void {
  try {
    localStorage.removeItem(`${FULL_STATE_CACHE_PREFIX}${uid}`);
  } catch {
    // Ignore storage removal errors
  }
}

export function loadOfflineOutbox(uid: string): OfflineOutboxItem[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(`${OUTBOX_KEY_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineOutboxItem =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && item.kind)
    );
  } catch {
    return [];
  }
}

export function saveOfflineOutbox(uid: string, items: OfflineOutboxItem[]): void {
  if (!uid) return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(`${OUTBOX_KEY_PREFIX}${uid}`);
    } else {
      localStorage.setItem(`${OUTBOX_KEY_PREFIX}${uid}`, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function appendOfflineOutboxItem(uid: string, item: OfflineOutboxItem): OfflineOutboxItem[] {
  const existing = loadOfflineOutbox(uid).filter((x) => x.id !== item.id);
  const next = [...existing, item];
  saveOfflineOutbox(uid, next);
  return next;
}

export function removeOfflineOutboxItem(uid: string, id: string): OfflineOutboxItem[] {
  const next = loadOfflineOutbox(uid).filter((x) => x.id !== id);
  saveOfflineOutbox(uid, next);
  return next;
}

export function isLikelyNetworkOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err) return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('deadline-exceeded')
  );
}
