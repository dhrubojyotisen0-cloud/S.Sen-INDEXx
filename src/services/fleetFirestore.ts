import { updateProfile, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Transaction,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  FLEET_ID,
  auth,
  db,
  getAuthMethod,
  handleFirestoreError,
  isVerifiedAccount,
  isVerifiedAdminUser,
  OperationType,
  type AuthMethod,
} from '../firebase';
import type {
  AccountApprovalStatus,
  ActivityCategory,
  AppState,
  BackupTrigger,
  DueEntry,
  FleetBackupMeta,
  FleetBackupSnapshot,
  FleetMemberRecord,
  FleetNotificationKind,
  FleetNotificationRecord,
  MaintenanceEntry,
  MemberActivityRecord,
  PendingAdminActionType,
  PendingAdminChange,
  PendingIncomeSubmission,
  QuickEntryConfig,
  UserRole,
  Vehicle,
  VehicleDayStatus,
  VehicleDocRecord,
  VehicleLogRecord,
  ViewerBannerConfig,
} from '../types/fleet';
import { getLocalDateStr, ikey } from '../data/seed';
import { isSafeImageDataUrl } from '../utils/docStatus';
import { normalizeSafeTrackingUrl, sanitizeLinkedGmail } from '../utils/trackingUrl';
import { computeBackupSummary, compactStateForSnapshot } from './backupManager';
import { measureUtf8Bytes, recordBackendUsage } from '../utils/usageTracker';
import {
  validateDueEntryInput,
  validateIdempotencyKey,
  validateMaintenanceInput,
} from '../utils/validation';

/**
 * Executes a critical Firestore write strictly once per idempotency key using a
 * transaction backed by /fleets/{fleetId}/idempotencyKeys/{key}.
 * Duplicate retries or double-taps return `{ duplicate: true }` without rewriting data.
 */
export async function runIdempotentFleetWrite(params: {
  idempotencyKey: string;
  operation: string;
  targetId?: string;
  write: (tx: Transaction, uid: string) => void | Promise<void>;
}): Promise<{ duplicate: boolean }> {
  const uid = requireUid();
  const keyCheck = validateIdempotencyKey(params.idempotencyKey);
  if (!keyCheck.ok || !keyCheck.value) {
    throw new Error(keyCheck.error || 'Invalid idempotency key.');
  }
  const key = keyCheck.value;
  const keyRef = doc(db, 'fleets', FLEET_ID, 'idempotencyKeys', key);
  const path = `fleets/${FLEET_ID}/idempotencyKeys/${key}`;
  try {
    return await runTransaction(db, async (tx) => {
      const existing = await tx.get(keyRef);
      if (existing.exists()) {
        return { duplicate: true };
      }
      await params.write(tx, uid);
      tx.set(keyRef, {
        key,
        fleetId: FLEET_ID,
        operation: params.operation.slice(0, 64),
        actorUid: uid,
        ...(params.targetId ? { targetId: params.targetId.slice(0, 128) } : {}),
        createdAt: serverTimestamp(),
      });
      return { duplicate: false };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function recordSnapshotChanges(
  changes: Array<{ type: string; doc: { data: () => unknown } }>
): void {
  const active = changes.filter((c) => c.type === 'added' || c.type === 'modified');
  if (active.length === 0) return;
  let bytes = 0;
  for (const c of active) {
    bytes += measureUtf8Bytes(c.doc.data());
  }
  recordBackendUsage({ kind: 'read', bytes, count: active.length });
}

export function normalizeUserRole(rawRole: unknown, email?: string | null): UserRole {
  if (email && email.trim().toLowerCase() === ADMIN_EMAIL) {
    return 'owner';
  }
  if (rawRole === 'owner' || rawRole === 'admin') {
    return 'owner';
  }
  if (rawRole === 'manager') {
    return 'manager';
  }
  return 'viewer';
}

export interface FleetSyncCallbacks {
  onConfig: (config: {
    target: number;
    targetHistory?: Record<string, number>;
    veh: Vehicle[];
    drList: string[];
    qf: QuickEntryConfig;
    backupMeta: FleetBackupMeta;
  }) => void;
  onIncome: (inc: Record<string, Record<string, number>>) => void;
  onMaintenance: (mt: MaintenanceEntry[]) => void;
  onDueEntries: (entriesByDriver: Record<string, DueEntry[]>) => void;
  onVehicleDocs: (docs: Record<string, VehicleDocRecord>) => void;
  onAsyncError: (error: Error) => void;
}

export function makeSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function makeInvertedDocId(prefix: string, createdAtMs: number = Date.now()): string {
  const invertedTs = String(Math.max(0, 9999999999999 - createdAtMs)).padStart(13, '0');
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${invertedTs}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function normalizeSafePlateId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 40);
  return clean || `VEH_${Date.now()}`;
}

function sanitizeVehicles(
  list: Vehicle[]
): Array<{
  n: string;
  e: number;
  active: boolean;
  linkedGmail?: string;
  trackingUrl?: string;
}> {
  return (list || [])
    .filter((v) => v && typeof v.n === 'string' && v.n.trim() && v.n !== 'Other')
    .slice(0, 50)
    .map((v) => {
      const base: {
        n: string;
        e: number;
        active: boolean;
        linkedGmail?: string;
        trackingUrl?: string;
      } = {
        n: v.n.trim().slice(0, 32),
        e: Math.max(0, Number(v.e) || 0),
        active: v.active !== false,
      };
      const cleanGmail = sanitizeLinkedGmail(v.linkedGmail);
      const cleanUrl = normalizeSafeTrackingUrl(v.trackingUrl);
      if (cleanGmail) base.linkedGmail = cleanGmail;
      if (cleanUrl) base.trackingUrl = cleanUrl;
      return base;
    });
}

function sanitizeQuickEntry(qf?: QuickEntryConfig): { v: string[]; a: number[] } {
  const defaultV = ['4532', '8087', '9996', 'Rohit'];
  const defaultA = [200, 380, 400, 450];
  const v = (qf?.v || defaultV)
    .map((x) => String(x).trim().slice(0, 40))
    .filter((x) => x && x !== 'Other')
    .slice(0, 30);
  const a = (qf?.a || defaultA)
    .map((x) => Number(x))
    .filter((x) => Number.isFinite(x) && x > 0)
    .slice(0, 30);
  return { v, a };
}

function sanitizeDrivers(dr?: Record<string, DueEntry[]>): string[] {
  const keys = Object.keys(dr || { SONJOY: [], ARUN: [] })
    .map((k) => k.trim().toUpperCase().slice(0, 60))
    .filter(Boolean)
    .slice(0, 50);
  return keys.length > 0 ? keys : ['SONJOY', 'ARUN'];
}

function sanitizeTargetHistory(raw?: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return out;
  }
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k]) => /^\d{4}-\d{2}$/.test(k))
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 120);
  for (const [ymKey, val] of entries) {
    const num = Number(val);
    if (Number.isFinite(num) && num >= 0 && num <= 100000000) {
      out[ymKey] = Math.round(num);
    }
  }
  return out;
}

function sanitizeMaintenancePayload(
  id: string,
  entry: MaintenanceEntry
): Omit<MaintenanceEntry, 'id'> & { id: string; fleetId: string } {
  return {
    id,
    fleetId: FLEET_ID,
    v: String(entry.v || '').trim().slice(0, 32) || '4532',
    d: String(entry.d || getLocalDateStr()).trim().slice(0, 16),
    p: Math.max(0, Math.min(10000000, Number(entry.p) || 0)),
    c: Math.max(0, Math.min(10000000, Number(entry.c) || 0)),
    b: String(entry.b || '').trim().slice(0, 80),
    l: Math.max(0, Math.min(1000000, Number(entry.l) || 5000)),
    lm: Math.max(1, Math.min(60, Math.round(Number(entry.lm) || 2))),
    g: String(entry.g || '').trim().slice(0, 80),
    k: Math.max(0, Math.min(10000000, Number(entry.k) || 0)),
    y: entry.y === 'Yes' ? 'Yes' : 'No',
    ph:
      isSafeImageDataUrl(entry.ph) && entry.ph.length <= 195000
        ? entry.ph
        : '',
  };
}

function sanitizeVehicleDocPayload(
  plateKey: string,
  record: VehicleDocRecord
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    plateKey,
    fleetId: FLEET_ID,
    vehicle: String(record.vehicle || plateKey).trim().slice(0, 40),
    updatedDate: String(record.updatedAt || getLocalDateStr()).trim().slice(0, 20),
    items: (record.items || []).slice(0, 20).map((it, idx) => ({
      id: String(it.id || `${Date.now()}-${idx}`).slice(0, 60),
      docType: String(it.docType || 'Document').trim().slice(0, 40),
      validUpto: String(it.validUpto || '').trim().slice(0, 32),
      ...(it.rawText ? { rawText: String(it.rawText).trim().slice(0, 60) } : {}),
    })),
  };

  if (record.detectedNumber) {
    payload.detectedNumber = String(record.detectedNumber).trim().slice(0, 40);
  }
  if (record.rcStatus) {
    payload.rcStatus = String(record.rcStatus).trim().slice(0, 32);
  }
  if (record.vehicleClass) {
    payload.vehicleClass = String(record.vehicleClass).trim().slice(0, 80);
  }
  if (record.fuelType) {
    payload.fuelType = String(record.fuelType).trim().slice(0, 40);
  }
  if (record.vehicleAge) {
    payload.vehicleAge = String(record.vehicleAge).trim().slice(0, 60);
  }
  if (record.registrationDate) {
    payload.registrationDate = String(record.registrationDate).trim().slice(0, 30);
  }
  if (record.hasImage === true) {
    payload.hasImage = true;
  }
  if (typeof record.imageByteSize === 'number' && Number.isFinite(record.imageByteSize) && record.imageByteSize >= 0) {
    payload.imageByteSize = Math.min(200000, Math.round(record.imageByteSize));
  }

  return payload;
}

const docImageSessionCache = new Map<string, string>();

export function clearDocImageSessionCache(): void {
  docImageSessionCache.clear();
}

function extractImageMimeType(dataUrl: string): string {
  const m = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/i);
  return (m?.[1] || 'image/webp').toLowerCase().slice(0, 40);
}

async function seedFleetCollections(uid: string, initialState: AppState): Promise<void> {
  const batch = writeBatch(db);
  let opCount = 0;

  const incEntries = Object.entries(initialState.inc || {});
  for (const [ym, map] of incEntries) {
    if (!/^\d{4}-\d{2}$/.test(ym)) continue;
    const cleanMap: Record<string, number> = {};
    for (const [k, val] of Object.entries(map || {})) {
      const [, veh] = k.split('|');
      if (veh && veh !== 'Other' && Number.isFinite(Number(val))) {
        cleanMap[k] = Number(val);
      }
    }
    if (Object.keys(cleanMap).length === 0) continue;
    batch.set(doc(db, 'fleets', FLEET_ID, 'incomeMonths', ym), {
      fleetId: FLEET_ID,
      ym,
      entries: cleanMap,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    opCount++;
    if (opCount >= 400) break;
  }

  for (let i = 0; i < (initialState.mt || []).length && opCount < 450; i++) {
    const entry = initialState.mt[i];
    if (!entry || typeof entry !== 'object') continue;
    const id = makeSafeDocId(`mt_seed_${i}`);
    batch.set(doc(db, 'fleets', FLEET_ID, 'maintenance', id), {
      ...sanitizeMaintenancePayload(id, entry),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    opCount++;
  }

  for (const [driver, list] of Object.entries(initialState.dr || {})) {
    for (let i = 0; i < (list || []).length && opCount < 470; i++) {
      const dEntry = list[i];
      if (!dEntry || typeof dEntry !== 'object') continue;
      const id = makeSafeDocId(`due_seed_${i}`);
      batch.set(doc(db, 'fleets', FLEET_ID, 'dueEntries', id), {
        id,
        fleetId: FLEET_ID,
        driver: driver.trim().toUpperCase().slice(0, 60),
        d: String(dEntry.d || '').slice(0, 16),
        du: Math.max(0, Number(dEntry.du) || 0),
        re: Math.max(0, Number(dEntry.re) || 0),
        r: String(dEntry.r || '').slice(0, 300),
        ok: Boolean(dEntry.ok),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      opCount++;
    }
  }

  for (const [key, rec] of Object.entries(initialState.docs || {})) {
    if (opCount >= 490 || !rec?.items?.length) continue;
    const plateKey = normalizeSafePlateId(rec.detectedNumber || rec.vehicle || key);
    batch.set(doc(db, 'fleets', FLEET_ID, 'vehicleDocs', plateKey), {
      ...sanitizeVehicleDocPayload(plateKey, rec),
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    opCount++;
  }

  if (opCount > 0) {
    await batch.commit();
  }
}

async function appendMemberActivityDoc(
  uid: string,
  category: ActivityCategory,
  action: string,
  detail?: string
): Promise<void> {
  if (!uid || !action.trim()) return;
  const actId = makeSafeDocId('act');
  const cleanAction = action.trim().slice(0, 160);
  const cleanDetail = detail ? detail.trim().slice(0, 240) : '';
  const payload: Record<string, unknown> = {
    id: actId,
    fleetId: FLEET_ID,
    uid,
    category,
    action: cleanAction,
    createdAt: serverTimestamp(),
  };
  if (cleanDetail) {
    payload.detail = cleanDetail;
  }
  try {
    await setDoc(
      doc(db, 'fleets', FLEET_ID, 'members', uid, 'activities', actId),
      payload
    );
  } catch {
    // Silent fallback so audit write never blocks user UX
  }
}

const joinInFlightByUid = new Map<string, Promise<{ isNewMember: boolean }>>();

export async function ensureWorkspaceAndJoin(
  user: User,
  localBootstrap: AppState | (() => AppState)
): Promise<{ isNewMember: boolean }> {
  const existingPromise = joinInFlightByUid.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = async (): Promise<{ isNewMember: boolean }> => {
    const memberPath = `fleets/${FLEET_ID}/members/${user.uid}`;
    const memberRef = doc(db, 'fleets', FLEET_ID, 'members', user.uid);
    const isPrimaryAdmin = isVerifiedAdminUser(user);
    const displayName = (user.displayName || user.email || user.phoneNumber || 'User').trim().slice(0, 80);
    const email = (user.email || '').trim().toLowerCase().slice(0, 160);
    const phone = (user.phoneNumber || '').trim().slice(0, 24);
    const authMethod: AuthMethod = getAuthMethod(user);
    const initialRole: UserRole = isPrimaryAdmin ? 'owner' : 'viewer';

    const syncExistingMemberInBackground = (existingData: Record<string, unknown>) => {
      if (!isPrimaryAdmin && existingData.approvalStatus === 'blocked') {
        return;
      }
      const currentRole = existingData.role;
      const existingName =
        typeof existingData.displayName === 'string' ? existingData.displayName.trim() : '';
      const resolvedName = existingName && existingName !== 'User' ? existingName : displayName;
      const updatePayload: Record<string, unknown> = {
        displayName: resolvedName,
        lastActiveAt: serverTimestamp(),
        lastAction: 'Opened Apna360',
      };
      if (email) {
        updatePayload.email = email;
      }
      if (phone && !existingData.phone) {
        updatePayload.phone = phone;
      }
      if (!existingData.authMethod) {
        updatePayload.authMethod = authMethod;
      }
      if (isPrimaryAdmin && currentRole !== 'owner') {
        updatePayload.role = 'owner';
      }
      void updateDoc(memberRef, updatePayload).catch(() => {});
      void appendMemberActivityDoc(user.uid, 'auth', 'Signed in / Opened Apna360');
    };

    // Use IndexedDB cache shortcut only while offline so removed users always check the server when online
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      try {
        const cachedSnap = await getDocFromCache(memberRef);
        if (cachedSnap.exists()) {
          const data = cachedSnap.data();
          return { isNewMember: data.onboardingCompleted === false };
        }
      } catch {
        // Cache miss offline
      }
      return { isNewMember: false };
    }

    let memberSnap;
    try {
      memberSnap = await getDocFromServer(memberRef);
    } catch (serverErr) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { isNewMember: false };
      }
      try {
        memberSnap = await getDoc(memberRef);
      } catch {
        handleFirestoreError(serverErr, OperationType.GET, memberPath);
      }
    }

    if (memberSnap.exists()) {
      const data = memberSnap.data();
      syncExistingMemberInBackground(data);
      return { isNewMember: data.onboardingCompleted === false };
    }

    const requestedAtMs = Date.now();
    const initialApprovalStatus: AccountApprovalStatus = isPrimaryAdmin ? 'approved' : 'pending';
    const memberCreatePayload = {
      fleetId: FLEET_ID,
      uid: user.uid,
      displayName,
      ...(email ? { email } : {}),
      ...(phone ? { phone } : {}),
      authMethod,
      onboardingCompleted: true,
      approvalStatus: initialApprovalStatus,
      approvalRequestedAtMs: requestedAtMs,
      role: initialRole,
      joinedAt: serverTimestamp(),
      lastActiveAt: serverTimestamp(),
      lastAction: 'Joined Apna360',
    };

    // Attempt to join an already-initialized main fleet workspace
    let firstJoinErr: unknown = null;
    try {
      await setDoc(memberRef, memberCreatePayload);
      void appendMemberActivityDoc(user.uid, 'auth', 'Joined Apna360');
      if (!isPrimaryAdmin) {
        const viaLabel =
          authMethod === 'phone' ? 'Phone OTP' : authMethod === 'apple' ? 'Apple ID' : 'Gmail';
        void publishFleetNotificationCloud({
          kind: 'admin',
          title: 'New Login Request',
          body: `${displayName} (${viaLabel}) waiting for approval`,
          actorName: displayName,
        }).catch(() => {});
      }
      return { isNewMember: false };
    } catch (err) {
      firstJoinErr = err;
      // Re-check server in case the member doc was just created concurrently (avoid turning create into invalid update)
      try {
        const recheckSnap = await getDocFromServer(memberRef);
        if (recheckSnap.exists()) {
          const recheckData = recheckSnap.data();
          syncExistingMemberInBackground(recheckData);
          return { isNewMember: recheckData.onboardingCompleted === false };
        }
      } catch {
        // Continue to workspace initialization check
      }
    }

    // If fleets/main does not exist yet, initialize it atomically with member doc
    const seedData =
      typeof localBootstrap === 'function' ? localBootstrap() : localBootstrap;
    const fleetRef = doc(db, 'fleets', FLEET_ID);
    try {
      const batch = writeBatch(db);
      batch.set(fleetRef, {
        fleetId: FLEET_ID,
        ownerUid: user.uid,
        target: Math.max(0, Number(seedData.target) || 30000),
        veh: sanitizeVehicles(seedData.veh),
        drList: sanitizeDrivers(seedData.dr),
        qf: sanitizeQuickEntry(seedData.qf),
        seeded: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      batch.set(memberRef, {
        ...memberCreatePayload,
        lastAction: 'Initialized Apna360 workspace',
      });
      await batch.commit();
      void appendMemberActivityDoc(user.uid, 'auth', 'Initialized Apna360 workspace');
      await seedFleetCollections(user.uid, seedData);
      return { isNewMember: !isPrimaryAdmin };
    } catch (initErr) {
      // Handle rare race where another user initialized fleets/main or this member doc milliseconds earlier
      try {
        const recheckSnap = await getDocFromServer(memberRef);
        if (recheckSnap.exists()) {
          const recheckData = recheckSnap.data();
          syncExistingMemberInBackground(recheckData);
          return { isNewMember: recheckData.onboardingCompleted === false };
        }
      } catch {
        // Ignore recheck failure and retry member join once
      }
      try {
        await setDoc(memberRef, memberCreatePayload);
        void appendMemberActivityDoc(user.uid, 'auth', 'Joined Apna360');
        return { isNewMember: !isPrimaryAdmin };
      } catch (joinErr) {
        handleFirestoreError(
          firstJoinErr || joinErr || initErr,
          OperationType.WRITE,
          isPrimaryAdmin ? `fleets/${FLEET_ID}` : memberPath
        );
      }
    }
  };

  const promise = run().finally(() => {
    if (joinInFlightByUid.get(user.uid) === promise) {
      joinInFlightByUid.delete(user.uid);
    }
  });
  joinInFlightByUid.set(user.uid, promise);
  return promise;
}

export async function recordMemberActivityCloud(
  uid: string,
  action: string,
  category: ActivityCategory = 'visit',
  detail?: string
): Promise<void> {
  if (!uid || !action.trim()) return;
  const memberRef = doc(db, 'fleets', FLEET_ID, 'members', uid);
  const currentUser = auth.currentUser;
  const cleanAction = action.trim().slice(0, 160);
  const payload: Record<string, unknown> = {
    lastActiveAt: serverTimestamp(),
    lastAction: cleanAction,
  };
  if (currentUser?.uid === uid) {
    const cleanName = (currentUser.displayName || currentUser.email || 'User').trim().slice(0, 80);
    payload.displayName = cleanName;
    if (currentUser.email) {
      payload.email = currentUser.email.trim().toLowerCase().slice(0, 160);
    }
  }
  await Promise.all([
    updateDoc(memberRef, payload).catch(() => {}),
    appendMemberActivityDoc(uid, category, cleanAction, detail),
  ]);
}

export function subscribeMemberActivitiesCloud(
  memberUid: string,
  onActivities: (activities: MemberActivityRecord[]) => void,
  onAsyncError: (error: Error) => void
): Unsubscribe {
  const path = `fleets/${FLEET_ID}/members/${memberUid}/activities`;
  return onSnapshot(
    query(collection(db, path), where('uid', '==', memberUid), limit(200)),
    (snap) => {
      const list: MemberActivityRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const createdAt =
          d.createdAt && typeof d.createdAt.toMillis === 'function'
            ? d.createdAt.toMillis()
            : snap.metadata.hasPendingWrites
            ? Date.now()
            : null;
        const cat = d.category;
        const category: ActivityCategory =
          cat === 'entry' || cat === 'doc' || cat === 'visit' || cat === 'auth' || cat === 'admin'
            ? cat
            : 'visit';
        list.push({
          id: String(d.id || docSnap.id),
          uid: String(d.uid || memberUid),
          category,
          action: String(d.action || 'Activity'),
          detail: typeof d.detail === 'string' ? d.detail : undefined,
          createdAt,
        });
      });
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      onActivities(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveOnboardingProfileCloud(
  user: User,
  params: { displayName: string; phone?: string; authMethod: AuthMethod }
): Promise<void> {
  const cleanName = params.displayName.trim().slice(0, 80);
  const cleanPhone = (params.phone || user.phoneNumber || '').trim().slice(0, 24);
  const memberRef = doc(db, 'fleets', FLEET_ID, 'members', user.uid);
  const path = `fleets/${FLEET_ID}/members/${user.uid}`;

  if (cleanName && user.displayName !== cleanName) {
    try {
      await updateProfile(user, { displayName: cleanName });
    } catch {
      // Non-blocking if auth profile update is skipped offline
    }
  }

  try {
    const payload: Record<string, unknown> = {
      displayName: cleanName || user.displayName || user.email || cleanPhone || 'User',
      authMethod: params.authMethod,
      onboardingCompleted: true,
      lastActiveAt: serverTimestamp(),
      lastAction: 'Completed account setup',
    };
    if (cleanPhone) {
      payload.phone = cleanPhone;
    }
    if (user.email) {
      payload.email = user.email.trim().toLowerCase().slice(0, 160);
    }
    await updateDoc(memberRef, payload);
    void appendMemberActivityDoc(user.uid, 'auth', 'Completed first-time account setup');
  } catch (err) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function normalizeApprovalStatus(raw: unknown, isPrimary: boolean): AccountApprovalStatus {
  if (isPrimary) return 'approved';
  if (raw === 'pending' || raw === 'blocked' || raw === 'approved') return raw;
  return 'approved';
}

function normalizeBannerConfig(raw: unknown): ViewerBannerConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: ViewerBannerConfig = {};
  if (typeof r.showNotifications === 'boolean') out.showNotifications = r.showNotifications;
  if (typeof r.showDaysDriven === 'boolean') out.showDaysDriven = r.showDaysDriven;
  if (typeof r.showLeaveCount === 'boolean') out.showLeaveCount = r.showLeaveCount;
  if (typeof r.showLeaveDates === 'boolean') out.showLeaveDates = r.showLeaveDates;
  if (typeof r.showDueAmount === 'boolean') out.showDueAmount = r.showDueAmount;
  if (typeof r.customMessage === 'string') out.customMessage = r.customMessage.slice(0, 200);
  return out;
}

export function subscribeCurrentMemberAccess(
  uid: string,
  userEmail: string | null | undefined,
  onAccess: (access: {
    exists: boolean;
    role: UserRole;
    adminPanelAllowed: boolean;
    onboardingCompleted: boolean;
    approvalStatus: AccountApprovalStatus;
    approvalRequestedAtMs: number | null;
    displayName?: string;
    phone?: string;
    assignedVehicle?: string;
    bannerConfig?: ViewerBannerConfig;
  }) => void,
  onAsyncError: (error: Error) => void
): Unsubscribe {
  const path = `fleets/${FLEET_ID}/members/${uid}`;
  return onSnapshot(
    doc(db, 'fleets', FLEET_ID, 'members', uid),
    (snap) => {
      if (!snap.exists()) {
        const isPrimary = userEmail ? userEmail.trim().toLowerCase() === ADMIN_EMAIL : false;
        onAccess({
          exists: false,
          role: normalizeUserRole('viewer', userEmail),
          adminPanelAllowed: true,
          onboardingCompleted: true,
          approvalStatus: isPrimary ? 'approved' : 'pending',
          approvalRequestedAtMs: null,
        });
        return;
      }
      const d = snap.data();
      const resolvedEmail = (typeof d.email === 'string' ? d.email : userEmail) || null;
      const isPrimary = resolvedEmail ? resolvedEmail.trim().toLowerCase() === ADMIN_EMAIL : false;
      const joinedMs =
        d.joinedAt && typeof d.joinedAt.toMillis === 'function' ? d.joinedAt.toMillis() : null;
      const requestedAtMs =
        typeof d.approvalRequestedAtMs === 'number' && d.approvalRequestedAtMs > 0
          ? d.approvalRequestedAtMs
          : joinedMs;
      onAccess({
        exists: true,
        role: normalizeUserRole(d.role, resolvedEmail),
        adminPanelAllowed: isPrimary ? true : d.adminPanelAllowed !== false,
        onboardingCompleted: isPrimary ? true : d.onboardingCompleted !== false,
        approvalStatus: normalizeApprovalStatus(d.approvalStatus, isPrimary),
        approvalRequestedAtMs: requestedAtMs,
        displayName: typeof d.displayName === 'string' ? d.displayName : undefined,
        phone: typeof d.phone === 'string' ? d.phone : undefined,
        assignedVehicle:
          typeof d.assignedVehicle === 'string' && d.assignedVehicle.trim()
            ? d.assignedVehicle.trim()
            : undefined,
        bannerConfig: normalizeBannerConfig(d.bannerConfig),
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeCurrentMemberRole(
  uid: string,
  userEmail: string | null | undefined,
  onRole: (role: UserRole) => void,
  onAsyncError: (error: Error) => void
): Unsubscribe {
  return subscribeCurrentMemberAccess(
    uid,
    userEmail,
    ({ role }) => onRole(role),
    onAsyncError
  );
}

export function subscribeFleetMembersCloud(
  onMembers: (members: FleetMemberRecord[]) => void,
  onAsyncError: (error: Error) => void
): Unsubscribe {
  const path = `fleets/${FLEET_ID}/members`;
  return onSnapshot(
    query(collection(db, path), where('fleetId', '==', FLEET_ID), limit(100)),
    (snap) => {
      const list: FleetMemberRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const email = typeof d.email === 'string' ? d.email : '';
        const joinedAt =
          d.joinedAt && typeof d.joinedAt.toMillis === 'function'
            ? d.joinedAt.toMillis()
            : null;
        const lastActiveAt =
          d.lastActiveAt && typeof d.lastActiveAt.toMillis === 'function'
            ? d.lastActiveAt.toMillis()
            : joinedAt;
        const isPrimary = email.toLowerCase() === ADMIN_EMAIL;
        const approvalStatus = normalizeApprovalStatus(d.approvalStatus, isPrimary);
        const approvalRequestedAtMs =
          typeof d.approvalRequestedAtMs === 'number' && d.approvalRequestedAtMs > 0
            ? d.approvalRequestedAtMs
            : joinedAt || undefined;
        list.push({
          uid: String(d.uid || docSnap.id),
          displayName: String(d.displayName || email || (typeof d.phone === 'string' ? d.phone : '') || 'User'),
          email,
          phone: typeof d.phone === 'string' ? d.phone : undefined,
          authMethod:
            d.authMethod === 'google' || d.authMethod === 'apple' || d.authMethod === 'phone'
              ? d.authMethod
              : undefined,
          onboardingCompleted: d.onboardingCompleted !== false,
          approvalStatus,
          approvalRequestedAtMs,
          role: normalizeUserRole(d.role, email),
          adminPanelAllowed: isPrimary ? true : d.adminPanelAllowed !== false,
          assignedVehicle:
            typeof d.assignedVehicle === 'string' && d.assignedVehicle.trim()
              ? d.assignedVehicle.trim()
              : undefined,
          bannerConfig: normalizeBannerConfig(d.bannerConfig),
          joinedAt,
          lastActiveAt,
          lastAction: typeof d.lastAction === 'string' ? d.lastAction : 'Signed in',
        });
      });
      list.sort((a, b) => {
        const rank = (m: FleetMemberRecord) => {
          if (m.email.toLowerCase() === ADMIN_EMAIL) return 0;
          if (m.approvalStatus === 'pending') return 1;
          if (m.approvalStatus === 'blocked') return 3;
          return 2;
        };
        const ra = rank(a);
        const rb = rank(b);
        if (ra !== rb) return ra - rb;
        return (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
      });
      onMembers(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateFleetMemberRoleCloud(
  memberUid: string,
  nextRole: UserRole
): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/members/${memberUid}`;
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'members', memberUid), {
      role: nextRole,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateFleetMemberAdminAccessCloud(
  memberUid: string,
  allowed: boolean
): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/members/${memberUid}`;
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'members', memberUid), {
      adminPanelAllowed: Boolean(allowed),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function registerViewerVehicleOnceCloud(vehicleKey: string): Promise<void> {
  const uid = requireUid();
  const cleanVehicle = vehicleKey.trim().slice(0, 40);
  if (!cleanVehicle) return;
  const path = `fleets/${FLEET_ID}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'members', uid), {
      assignedVehicle: cleanVehicle,
      lastActiveAt: serverTimestamp(),
      lastAction: `Registered vehicle ${cleanVehicle}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateMemberBannerSettingsCloud(
  memberUid: string,
  params: {
    assignedVehicle?: string;
    bannerConfig?: ViewerBannerConfig;
  }
): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/members/${memberUid}`;
  const payload: Record<string, unknown> = {};
  if (typeof params.assignedVehicle === 'string') {
    payload.assignedVehicle = params.assignedVehicle.trim().slice(0, 40);
  }
  if (params.bannerConfig) {
    const cleanCfg: Record<string, unknown> = {
      showNotifications: params.bannerConfig.showNotifications !== false,
      showDaysDriven: params.bannerConfig.showDaysDriven !== false,
      showLeaveCount: params.bannerConfig.showLeaveCount !== false,
      showLeaveDates: params.bannerConfig.showLeaveDates !== false,
      showDueAmount: params.bannerConfig.showDueAmount === true,
      customMessage: (params.bannerConfig.customMessage || '').trim().slice(0, 200),
    };
    payload.bannerConfig = cleanCfg;
  }
  if (Object.keys(payload).length === 0) return;
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'members', memberUid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateFleetMemberApprovalStatusCloud(
  memberUid: string,
  status: AccountApprovalStatus,
  nextRole?: UserRole,
  adminPanelAllowed?: boolean
): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/members/${memberUid}`;
  const payload: Record<string, unknown> = {
    approvalStatus: status,
  };
  if (nextRole) {
    payload.role = nextRole;
  }
  if (typeof adminPanelAllowed === 'boolean') {
    payload.adminPanelAllowed = adminPanelAllowed;
  }
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'members', memberUid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteFleetMemberCloud(memberUid: string): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/members/${memberUid}`;
  try {
    // Deletes ONLY the member's access record — all fleet entries/income/maintenance/dues/docs stay 100% preserved
    await deleteDoc(doc(db, 'fleets', FLEET_ID, 'members', memberUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeFleetWorkspace(callbacks: FleetSyncCallbacks): Unsubscribe {
  const forwardError = (err: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      callbacks.onAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const fleetPath = `fleets/${FLEET_ID}`;
  const unsubFleet = onSnapshot(
    doc(db, 'fleets', FLEET_ID),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      const updatedMillis =
        data.updatedAt && typeof data.updatedAt.toMillis === 'function'
          ? data.updatedAt.toMillis()
          : null;
      const trig = data.lastBackupTrigger;
      const validTrigger: BackupTrigger | null =
        trig === 'manual' ||
        trig === 'auto_2am' ||
        trig === 'catchup' ||
        trig === 'pre_restore' ||
        trig === 'pre_reset'
          ? trig
          : null;

      callbacks.onConfig({
        target: typeof data.target === 'number' ? data.target : 30000,
        targetHistory: sanitizeTargetHistory(data.targetHistory),
        veh: Array.isArray(data.veh)
          ? (data.veh as Vehicle[]).map((v) => ({
              n: String(v?.n || ''),
              e: Number(v?.e) || 0,
              active: v?.active !== false,
              ...(typeof v?.linkedGmail === 'string' && v.linkedGmail.trim()
                ? { linkedGmail: v.linkedGmail.trim() }
                : {}),
              ...(typeof v?.trackingUrl === 'string' && v.trackingUrl.trim()
                ? { trackingUrl: normalizeSafeTrackingUrl(v.trackingUrl) }
                : {}),
            }))
          : [],
        drList: Array.isArray(data.drList) ? (data.drList as string[]) : ['SONJOY', 'ARUN'],
        qf:
          data.qf && Array.isArray(data.qf.v) && Array.isArray(data.qf.a)
            ? (data.qf as QuickEntryConfig)
            : { v: ['4532', '8087', '9996', 'Rohit'], a: [200, 380, 400, 450] },
        backupMeta: {
          autoBackup2Am: typeof data.autoBackup2Am === 'boolean' ? data.autoBackup2Am : true,
          lastBackupAt: typeof data.lastBackupAt === 'number' ? data.lastBackupAt : null,
          lastBackupTrigger: validTrigger,
          lastBackupSlot: typeof data.lastBackupSlot === 'string' ? data.lastBackupSlot : '',
          lastBackupBy: typeof data.lastBackupBy === 'string' ? data.lastBackupBy : '',
          fleetUpdatedAt: updatedMillis,
        },
      });
    },
    (err) => forwardError(err, OperationType.GET, fleetPath)
  );

  const incPath = `fleets/${FLEET_ID}/incomeMonths`;
  const unsubInc = onSnapshot(
    query(collection(db, incPath), where('fleetId', '==', FLEET_ID), limit(120)),
    (snap) => {
      const incMap: Record<string, Record<string, number>> = {};
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const ym = String(d.ym || docSnap.id);
        if (d.entries && typeof d.entries === 'object') {
          incMap[ym] = d.entries as Record<string, number>;
        }
      });
      recordSnapshotChanges(snap.docChanges());
      callbacks.onIncome(incMap);
    },
    (err) => forwardError(err, OperationType.LIST, incPath)
  );

  const mtPath = `fleets/${FLEET_ID}/maintenance`;
  const unsubMt = onSnapshot(
    query(collection(db, mtPath), where('fleetId', '==', FLEET_ID), limit(1000)),
    (snap) => {
      const list: Array<MaintenanceEntry & { _ts: number }> = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const createdMillis =
          d.createdAt && typeof d.createdAt.toMillis === 'function'
            ? d.createdAt.toMillis()
            : 0;
        list.push({
          id: docSnap.id,
          v: String(d.v || ''),
          d: String(d.d || ''),
          p: Number(d.p) || 0,
          c: Number(d.c) || 0,
          b: String(d.b || ''),
          l: Number(d.l) || 5000,
          lm: Math.max(1, Math.min(60, Math.round(Number(d.lm) || 2))),
          g: String(d.g || ''),
          k: Number(d.k) || 0,
          y: d.y === 'Yes' ? 'Yes' : 'No',
          ph: String(d.ph || ''),
          _ts: createdMillis,
        });
      });
      list.sort((a, b) => {
        const dateCmp = a.d.localeCompare(b.d);
        if (dateCmp !== 0) return dateCmp;
        return a._ts - b._ts;
      });
      recordSnapshotChanges(snap.docChanges());
      callbacks.onMaintenance(list.map(({ _ts: _ignored, ...rest }) => rest));
    },
    (err) => forwardError(err, OperationType.LIST, mtPath)
  );

  const duePath = `fleets/${FLEET_ID}/dueEntries`;
  const unsubDue = onSnapshot(
    query(collection(db, duePath), where('fleetId', '==', FLEET_ID), limit(2000)),
    (snap) => {
      const grouped: Record<string, Array<DueEntry & { _ts: number }>> = {};
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const driver = String(d.driver || '').trim().toUpperCase();
        if (!driver) return;
        const createdMillis =
          d.createdAt && typeof d.createdAt.toMillis === 'function'
            ? d.createdAt.toMillis()
            : 0;
        if (!grouped[driver]) grouped[driver] = [];
        grouped[driver].push({
          id: docSnap.id,
          d: String(d.d || ''),
          du: Number(d.du) || 0,
          re: Number(d.re) || 0,
          r: String(d.r || ''),
          ok: Boolean(d.ok),
          _ts: createdMillis,
        });
      });
      const out: Record<string, DueEntry[]> = {};
      for (const [driver, rows] of Object.entries(grouped)) {
        rows.sort((a, b) => {
          const cmp = a.d.localeCompare(b.d);
          if (cmp !== 0) return cmp;
          return a._ts - b._ts;
        });
        out[driver] = rows.map(({ _ts: _ignored, ...rest }) => rest);
      }
      recordSnapshotChanges(snap.docChanges());
      callbacks.onDueEntries(out);
    },
    (err) => forwardError(err, OperationType.LIST, duePath)
  );

  const docsPath = `fleets/${FLEET_ID}/vehicleDocs`;
  const unsubDocs = onSnapshot(
    query(collection(db, docsPath), where('fleetId', '==', FLEET_ID), limit(200)),
    (snap) => {
      const out: Record<string, VehicleDocRecord> = {};
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        out[docSnap.id] = {
          vehicle: String(d.vehicle || docSnap.id),
          detectedNumber: typeof d.detectedNumber === 'string' ? d.detectedNumber : undefined,
          rcStatus: typeof d.rcStatus === 'string' ? d.rcStatus : undefined,
          vehicleClass: typeof d.vehicleClass === 'string' ? d.vehicleClass : undefined,
          fuelType: typeof d.fuelType === 'string' ? d.fuelType : undefined,
          vehicleAge: typeof d.vehicleAge === 'string' ? d.vehicleAge : undefined,
          registrationDate: typeof d.registrationDate === 'string' ? d.registrationDate : undefined,
          updatedAt: String(d.updatedDate || ''),
          screenshot: typeof d.screenshot === 'string' ? d.screenshot : undefined,
          hasImage: d.hasImage === true || (typeof d.screenshot === 'string' && d.screenshot.length > 0),
          imageByteSize:
            typeof d.imageByteSize === 'number'
              ? d.imageByteSize
              : typeof d.screenshot === 'string'
                ? measureUtf8Bytes(d.screenshot)
                : undefined,
          items: Array.isArray(d.items) ? d.items : [],
        };
      });
      recordSnapshotChanges(snap.docChanges());
      callbacks.onVehicleDocs(out);
    },
    (err) => forwardError(err, OperationType.LIST, docsPath)
  );

  return () => {
    unsubFleet();
    unsubInc();
    unsubMt();
    unsubDue();
    unsubDocs();
  };
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Please sign in with Google first.');
  return uid;
}

export async function saveIncomeCellCloud(
  ym: string,
  day: number,
  vehicle: string,
  amount: number | null,
  currentMonthMap: Record<string, number> | undefined
): Promise<void> {
  const uid = requireUid();
  const path = `fleets/${FLEET_ID}/incomeMonths/${ym}`;
  const docRef = doc(db, 'fleets', FLEET_ID, 'incomeMonths', ym);
  const key = ikey(day, vehicle);

  const nextEntries: Record<string, number> = { ...(currentMonthMap || {}) };
  if (amount === null || Number.isNaN(amount)) {
    delete nextEntries[key];
  } else {
    nextEntries[key] = amount;
  }

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      if (Object.keys(nextEntries).length === 0) return;
      await setDoc(docRef, {
        fleetId: FLEET_ID,
        ym,
        entries: nextEntries,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    } else {
      const serverEntries = {
        ...((existingSnap.data().entries as Record<string, number>) || {}),
      };
      if (amount === null || Number.isNaN(amount)) {
        delete serverEntries[key];
      } else {
        serverEntries[key] = amount;
      }
      await updateDoc(docRef, {
        entries: serverEntries,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    }
    recordBackendUsage({
      kind: 'write',
      bytes: measureUtf8Bytes({ ym, day, vehicle, amount }),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveDayIncomeEntriesCloud(
  ym: string,
  day: number,
  updates: Record<string, number | null>
): Promise<void> {
  const uid = requireUid();
  const path = `fleets/${FLEET_ID}/incomeMonths/${ym}`;
  const docRef = doc(db, 'fleets', FLEET_ID, 'incomeMonths', ym);

  try {
    const existingSnap = await getDoc(docRef);
    const entries = existingSnap.exists()
      ? { ...((existingSnap.data().entries as Record<string, number>) || {}) }
      : {};

    Object.entries(updates).forEach(([vehName, amt]) => {
      const k = ikey(day, vehName);
      if (amt === null || Number.isNaN(amt)) {
        delete entries[k];
      } else {
        entries[k] = amt;
      }
    });

    if (!existingSnap.exists()) {
      if (Object.keys(entries).length === 0) return;
      await setDoc(docRef, {
        fleetId: FLEET_ID,
        ym,
        entries,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    } else {
      await updateDoc(docRef, {
        entries,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    }
    recordBackendUsage({
      kind: 'write',
      bytes: measureUtf8Bytes({ ym, day, updates }),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function addMaintenanceCloud(
  entry: MaintenanceEntry,
  idempotencyKey?: string
): Promise<void> {
  const uid = requireUid();
  const checked = validateMaintenanceInput(entry);
  if (!checked.ok || !checked.value) {
    throw new Error(checked.error || 'Invalid maintenance entry.');
  }
  const id = makeSafeDocId('mt');
  const path = `fleets/${FLEET_ID}/maintenance/${id}`;
  try {
    const payload = sanitizeMaintenancePayload(id, { ...entry, ...checked.value });
    const docRef = doc(db, 'fleets', FLEET_ID, 'maintenance', id);
    if (idempotencyKey) {
      const { duplicate } = await runIdempotentFleetWrite({
        idempotencyKey,
        operation: 'add_maintenance',
        targetId: id,
        write: (tx) => {
          tx.set(docRef, {
            ...payload,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        },
      });
      if (!duplicate) {
        recordBackendUsage({ kind: 'write', bytes: measureUtf8Bytes(payload) });
      }
      return;
    }
    await setDoc(docRef, {
      ...payload,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    recordBackendUsage({ kind: 'write', bytes: measureUtf8Bytes(payload) });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMaintenanceCloud(id: string, entry: MaintenanceEntry): Promise<void> {
  requireUid();
  const checked = validateMaintenanceInput(entry);
  if (!checked.ok || !checked.value) {
    throw new Error(checked.error || 'Invalid maintenance entry.');
  }
  const path = `fleets/${FLEET_ID}/maintenance/${id}`;
  try {
    const payload = sanitizeMaintenancePayload(id, { ...entry, ...checked.value });
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'maintenance', id), {
      v: payload.v,
      d: payload.d,
      p: payload.p,
      c: payload.c,
      b: payload.b,
      l: payload.l,
      lm: payload.lm,
      g: payload.g,
      k: payload.k,
      y: payload.y,
      ph: payload.ph,
      updatedAt: serverTimestamp(),
    });
    recordBackendUsage({ kind: 'write', bytes: measureUtf8Bytes(payload) });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMaintenanceCloud(id: string): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/maintenance/${id}`;
  try {
    await deleteDoc(doc(db, 'fleets', FLEET_ID, 'maintenance', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addDueEntryCloud(
  driver: string,
  entry: DueEntry,
  isAdmin: boolean,
  idempotencyKey?: string
): Promise<void> {
  const uid = requireUid();
  const checked = validateDueEntryInput({
    driver,
    d: entry.d,
    du: entry.du,
    re: entry.re,
    r: entry.r,
    ok: isAdmin ? Boolean(entry.ok) : false,
  });
  if (!checked.ok || !checked.value) {
    throw new Error(checked.error || 'Invalid due entry.');
  }
  const id = makeSafeDocId('due');
  const path = `fleets/${FLEET_ID}/dueEntries/${id}`;
  try {
    const duePayload = {
      id,
      fleetId: FLEET_ID,
      ...checked.value,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const docRef = doc(db, 'fleets', FLEET_ID, 'dueEntries', id);
    if (idempotencyKey) {
      const { duplicate } = await runIdempotentFleetWrite({
        idempotencyKey,
        operation: 'add_due_entry',
        targetId: id,
        write: (tx) => {
          tx.set(docRef, duePayload);
        },
      });
      if (!duplicate) {
        recordBackendUsage({ kind: 'write', bytes: measureUtf8Bytes(duePayload) });
      }
      return;
    }
    await setDoc(docRef, duePayload);
    recordBackendUsage({ kind: 'write', bytes: measureUtf8Bytes(duePayload) });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function approveDueEntryCloud(id: string): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/dueEntries/${id}`;
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'dueEntries', id), {
      ok: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDueEntryCloud(id: string): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/dueEntries/${id}`;
  try {
    await deleteDoc(doc(db, 'fleets', FLEET_ID, 'dueEntries', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchVehicleDocImageCloud(
  plateKeyRaw: string
): Promise<string | null> {
  requireUid();
  const plateKey = normalizeSafePlateId(plateKeyRaw);
  const cached = docImageSessionCache.get(plateKey);
  if (cached) return cached;

  const imgRef = doc(db, 'fleets', FLEET_ID, 'vehicleDocImages', plateKey);
  try {
    const snap = await getDoc(imgRef);
    if (!snap.exists()) return null;
    const rawData = snap.data().data;
    if (!isSafeImageDataUrl(rawData)) return null;
    docImageSessionCache.set(plateKey, rawData);
    recordBackendUsage({
      kind: 'read',
      bytes: measureUtf8Bytes(rawData),
      count: 1,
    });
    return rawData;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `fleets/${FLEET_ID}/vehicleDocImages/${plateKey}`);
    return null;
  }
}

export async function saveVehicleDocCloud(
  plateKeyRaw: string,
  record: VehicleDocRecord
): Promise<void> {
  const uid = requireUid();
  const plateKey = normalizeSafePlateId(plateKeyRaw);
  const path = `fleets/${FLEET_ID}/vehicleDocs/${plateKey}`;
  const docRef = doc(db, 'fleets', FLEET_ID, 'vehicleDocs', plateKey);
  const imgRef = doc(db, 'fleets', FLEET_ID, 'vehicleDocImages', plateKey);

  const inlineImage =
    isSafeImageDataUrl(record.screenshot) && record.screenshot.length <= 195000
      ? record.screenshot
      : '';
  const imageByteSize = inlineImage ? measureUtf8Bytes(inlineImage) : record.imageByteSize;

  try {
    const existingSnap = await getDoc(docRef);
    const hasImageFlag = Boolean(inlineImage) || record.hasImage === true;
    const payload = sanitizeVehicleDocPayload(plateKey, {
      ...record,
      hasImage: hasImageFlag,
      imageByteSize: hasImageFlag ? imageByteSize : undefined,
    });

    if (inlineImage) {
      const existingImgSnap = await getDoc(imgRef);
      const mimeType = extractImageMimeType(inlineImage);
      const safeSize = Math.min(200000, imageByteSize || measureUtf8Bytes(inlineImage));
      if (!existingImgSnap.exists()) {
        await setDoc(imgRef, {
          plateKey,
          fleetId: FLEET_ID,
          data: inlineImage,
          mimeType,
          byteSize: safeSize,
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(imgRef, {
          data: inlineImage,
          mimeType,
          byteSize: safeSize,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
      docImageSessionCache.set(plateKey, inlineImage);
      recordBackendUsage({ kind: 'write', bytes: safeSize });
    }

    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        ...payload,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const {
        plateKey: _ignoredKey,
        fleetId: _ignoredFleet,
        ...mutableFields
      } = payload;
      await updateDoc(docRef, {
        ...mutableFields,
        ...(inlineImage ? { screenshot: deleteField() } : {}),
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
    recordBackendUsage({ kind: 'write', bytes: measureUtf8Bytes(payload) });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function migrateLegacyDocImagesToLazyCloud(
  docs: Record<string, VehicleDocRecord>
): Promise<{ migrated: number; savedBytes: number }> {
  const uid = requireUid();
  let migrated = 0;
  let savedBytes = 0;

  for (const [key, rec] of Object.entries(docs || {})) {
    if (!rec?.screenshot || !isSafeImageDataUrl(rec.screenshot)) continue;
    const plateKey = normalizeSafePlateId(key || rec.detectedNumber || rec.vehicle);
    const docRef = doc(db, 'fleets', FLEET_ID, 'vehicleDocs', plateKey);
    const imgRef = doc(db, 'fleets', FLEET_ID, 'vehicleDocImages', plateKey);
    const data = rec.screenshot.trim();
    const byteSize = Math.min(200000, measureUtf8Bytes(data));
    const mimeType = extractImageMimeType(data);

    try {
      const existingImgSnap = await getDoc(imgRef);
      if (!existingImgSnap.exists()) {
        await setDoc(imgRef, {
          plateKey,
          fleetId: FLEET_ID,
          data,
          mimeType,
          byteSize,
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(imgRef, {
          data,
          mimeType,
          byteSize,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(docRef, {
        screenshot: deleteField(),
        hasImage: true,
        imageByteSize: byteSize,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });

      docImageSessionCache.set(plateKey, data);
      migrated += 1;
      savedBytes += byteSize;
      recordBackendUsage({ kind: 'write', bytes: byteSize });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `fleets/${FLEET_ID}/vehicleDocs/${plateKey}`);
    }
  }

  return { migrated, savedBytes };
}

export async function deleteVehicleDocCloud(plateKeyRaw: string): Promise<void> {
  requireUid();
  const plateKey = normalizeSafePlateId(plateKeyRaw);
  const path = `fleets/${FLEET_ID}/vehicleDocs/${plateKey}`;
  try {
    await deleteDoc(doc(db, 'fleets', FLEET_ID, 'vehicleDocs', plateKey));
    docImageSessionCache.delete(plateKey);
    try {
      await deleteDoc(doc(db, 'fleets', FLEET_ID, 'vehicleDocImages', plateKey));
    } catch {
      // Ignore if no separate photo exists
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateFleetConfigCloud(partial: {
  target?: number;
  targetHistory?: Record<string, number>;
  veh?: Vehicle[];
  drList?: string[];
  qf?: QuickEntryConfig;
}): Promise<void> {
  const uid = requireUid();
  const path = `fleets/${FLEET_ID}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  };
  if (partial.target !== undefined) {
    updatePayload.target = Math.max(0, Math.min(100000000, Number(partial.target) || 0));
  }
  if (partial.targetHistory !== undefined) {
    updatePayload.targetHistory = sanitizeTargetHistory(partial.targetHistory);
  }
  if (partial.veh !== undefined) {
    updatePayload.veh = sanitizeVehicles(partial.veh);
  }
  if (partial.drList !== undefined) {
    updatePayload.drList = partial.drList
      .map((d) => d.trim().toUpperCase().slice(0, 60))
      .filter(Boolean)
      .slice(0, 50);
  }
  if (partial.qf !== undefined) {
    updatePayload.qf = sanitizeQuickEntry(partial.qf);
  }

  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID), updatePayload);
    recordBackendUsage({ kind: 'write', bytes: measureUtf8Bytes(partial) });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function importBackupToCloud(nextState: AppState): Promise<void> {
  const uid = requireUid();
  const path = `fleets/${FLEET_ID}`;
  try {
    await updateFleetConfigCloud({
      target: nextState.target,
      ...(nextState.targetHistory ? { targetHistory: nextState.targetHistory } : {}),
      veh: nextState.veh,
      drList: sanitizeDrivers(nextState.dr),
      qf: nextState.qf,
    });
    await seedFleetCollections(uid, nextState);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface OnboardVehicleParams {
  name: string;
  dailyAmount: number;
  currentState: AppState;
  autoSetupAll: boolean;
  startKm?: number;
  openingDue?: number;
  initialIncomeAmount?: number;
  initialIncomeDate?: string;
  linkedGmail?: string;
  trackingUrl?: string;
}

export async function onboardVehicleCloud(params: OnboardVehicleParams): Promise<void> {
  const uid = requireUid();
  const cleanName = params.name.trim().slice(0, 32);
  if (!cleanName || cleanName === 'Other') {
    throw new Error('Enter a valid vehicle number.');
  }

  const today = getLocalDateStr();
  const newVehObj: Vehicle = {
    n: cleanName,
    e: Math.max(0, Number(params.dailyAmount) || 0),
    active: true,
    ...(sanitizeLinkedGmail(params.linkedGmail)
      ? { linkedGmail: sanitizeLinkedGmail(params.linkedGmail) }
      : {}),
    ...(normalizeSafeTrackingUrl(params.trackingUrl)
      ? { trackingUrl: normalizeSafeTrackingUrl(params.trackingUrl) }
      : {}),
  };
  const nextVeh = sanitizeVehicles([...params.currentState.veh, newVehObj]);

  const currentQf = params.currentState.qf || { v: [], a: [200, 380, 400, 450] };
  const nextQfV =
    params.autoSetupAll && !currentQf.v.includes(cleanName)
      ? [...currentQf.v, cleanName]
      : currentQf.v;
  const nextQf = sanitizeQuickEntry({ ...currentQf, v: nextQfV });

  const upperKey = cleanName.toUpperCase().slice(0, 60);
  const currentDrKeys = Object.keys(params.currentState.dr || {});
  const nextDrList =
    params.autoSetupAll && !currentDrKeys.includes(upperKey)
      ? [...currentDrKeys, upperKey].slice(0, 50)
      : currentDrKeys;

  const batch = writeBatch(db);
  batch.update(doc(db, 'fleets', FLEET_ID), {
    veh: nextVeh,
    qf: nextQf,
    drList: nextDrList,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });

  if (params.autoSetupAll) {
    const startKm = Math.max(0, Number(params.startKm) || 0);
    const mtId = makeSafeDocId('mt');
    batch.set(doc(db, 'fleets', FLEET_ID, 'maintenance', mtId), {
      ...sanitizeMaintenancePayload(mtId, {
        v: cleanName,
        d: today,
        p: startKm,
        c: startKm,
        b: 'Initial Setup',
        l: 5000,
        lm: 2,
        g: 'Fleet Setup',
        k: 0,
        y: 'No',
        ph: '',
      }),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const openingDue = Math.max(0, Number(params.openingDue) || 0);
    const dueId = makeSafeDocId('due');
    batch.set(doc(db, 'fleets', FLEET_ID, 'dueEntries', dueId), {
      id: dueId,
      fleetId: FLEET_ID,
      driver: upperKey,
      d: today,
      du: openingDue,
      re: 0,
      r: openingDue > 0 ? 'Opening due balance' : 'Vehicle added (No due)',
      ok: true,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const initIncome = Number(params.initialIncomeAmount) || 0;
  const initDate = (params.initialIncomeDate || today).trim();
  if (initIncome > 0 && /^\d{4}-\d{2}-\d{2}$/.test(initDate)) {
    const targetYm = initDate.slice(0, 7);
    const dayNum = Number(initDate.slice(8, 10));
    const key = ikey(dayNum, cleanName);
    const monthRef = doc(db, 'fleets', FLEET_ID, 'incomeMonths', targetYm);
    const monthSnap = await getDoc(monthRef);
    const entries = monthSnap.exists()
      ? { ...((monthSnap.data().entries as Record<string, number>) || {}), [key]: initIncome }
      : { [key]: initIncome };
    if (monthSnap.exists()) {
      batch.update(monthRef, {
        entries,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    } else {
      batch.set(monthRef, {
        fleetId: FLEET_ID,
        ym: targetYm,
        entries,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `fleets/${FLEET_ID}`);
  }
}

export async function exchangeVehicleCloud(
  oldName: string,
  newNameRaw: string,
  newDailyAmount: number,
  currentState: AppState,
  linkedGmail?: string,
  trackingUrl?: string
): Promise<void> {
  const uid = requireUid();
  const newName = newNameRaw.trim().slice(0, 32);
  if (!newName || newName === 'Other') {
    throw new Error('Enter a valid vehicle number.');
  }

  const cleanGmail = sanitizeLinkedGmail(linkedGmail);
  const cleanUrl = normalizeSafeTrackingUrl(trackingUrl);

  const nextVeh = sanitizeVehicles(
    currentState.veh.map((v) => {
      if (v.n !== oldName) return v;
      const updated: Vehicle = {
        ...v,
        n: newName,
        e: Math.max(0, Number(newDailyAmount) || 0),
      };
      if (linkedGmail !== undefined) {
        if (cleanGmail) updated.linkedGmail = cleanGmail;
        else delete updated.linkedGmail;
      }
      if (trackingUrl !== undefined) {
        if (cleanUrl) updated.trackingUrl = cleanUrl;
        else delete updated.trackingUrl;
      }
      return updated;
    })
  );

  const currentQf = currentState.qf || { v: [], a: [200, 380, 400, 450] };
  const nextQf = sanitizeQuickEntry({
    ...currentQf,
    v: currentQf.v.map((item) => (item === oldName ? newName : item)),
  });

  const oldUpper = oldName.toUpperCase();
  const newUpper = newName.toUpperCase();
  const currentDrKeys = Object.keys(currentState.dr || {});
  const nextDrList = Array.from(
    new Set(currentDrKeys.map((d) => (d === oldUpper ? newUpper : d)))
  ).slice(0, 50);

  const batch = writeBatch(db);
  batch.update(doc(db, 'fleets', FLEET_ID), {
    veh: nextVeh,
    qf: nextQf,
    drList: nextDrList,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });

  if (oldName !== newName) {
    for (const [ym, map] of Object.entries(currentState.inc || {})) {
      if (!map) continue;
      let changed = false;
      const updatedMap: Record<string, number> = {};
      for (const [k, val] of Object.entries(map)) {
        const [dayPart, vehPart] = k.split('|');
        if (vehPart === oldName) {
          updatedMap[`${dayPart}|${newName}`] = val;
          changed = true;
        } else {
          updatedMap[k] = val;
        }
      }
      if (changed) {
        batch.update(doc(db, 'fleets', FLEET_ID, 'incomeMonths', ym), {
          entries: updatedMap,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }
    }

    for (const row of currentState.mt || []) {
      if (row.v === oldName && row.id) {
        batch.update(doc(db, 'fleets', FLEET_ID, 'maintenance', row.id), {
          v: newName,
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const entry of currentState.dr?.[oldUpper] || []) {
      if (entry.id) {
        batch.update(doc(db, 'fleets', FLEET_ID, 'dueEntries', entry.id), {
          driver: newUpper,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `fleets/${FLEET_ID}`);
  }
}

export async function saveVehicleTrackingCloud(
  vehicleName: string,
  linkedGmail: string,
  trackingUrl: string
): Promise<void> {
  const uid = requireUid();
  const path = `fleets/${FLEET_ID}`;
  const fleetRef = doc(db, 'fleets', FLEET_ID);
  const cleanName = vehicleName.trim();
  if (!cleanName || cleanName === 'Other') {
    throw new Error('Invalid vehicle name.');
  }
  const cleanGmail = sanitizeLinkedGmail(linkedGmail);
  const cleanUrl = normalizeSafeTrackingUrl(trackingUrl);

  try {
    const snap = await getDoc(fleetRef);
    if (!snap.exists()) {
      throw new Error('Fleet configuration not found.');
    }
    const existingVeh = Array.isArray(snap.data().veh) ? (snap.data().veh as Vehicle[]) : [];
    const nextVeh = sanitizeVehicles(
      existingVeh.map((v) => {
        if (v.n !== cleanName) return v;
        const updated: Vehicle = {
          n: v.n,
          e: Number(v.e) || 0,
          active: v.active !== false,
        };
        if (cleanGmail) updated.linkedGmail = cleanGmail;
        if (cleanUrl) updated.trackingUrl = cleanUrl;
        return updated;
      })
    );

    await updateDoc(fleetRef, {
      veh: nextVeh,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteVehicleCloud(
  vehName: string,
  deleteHistory: boolean,
  currentState: AppState
): Promise<void> {
  const uid = requireUid();
  const nextVeh = sanitizeVehicles(currentState.veh.filter((v) => v.n !== vehName));
  const currentQf = currentState.qf || { v: [], a: [200, 380, 400, 450] };
  const nextQf = sanitizeQuickEntry({
    ...currentQf,
    v: currentQf.v.filter((item) => item !== vehName),
  });
  const upperName = vehName.toUpperCase();
  const currentDrKeys = Object.keys(currentState.dr || {});
  const nextDrList = deleteHistory
    ? currentDrKeys.filter((d) => d !== upperName)
    : currentDrKeys;

  const batch = writeBatch(db);
  batch.update(doc(db, 'fleets', FLEET_ID), {
    veh: nextVeh,
    qf: nextQf,
    drList: nextDrList,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });

  if (deleteHistory) {
    for (const [ym, map] of Object.entries(currentState.inc || {})) {
      if (!map) continue;
      let changed = false;
      const updatedMap: Record<string, number> = {};
      for (const [k, val] of Object.entries(map)) {
        const [, vehPart] = k.split('|');
        if (vehPart === vehName) {
          changed = true;
        } else {
          updatedMap[k] = val;
        }
      }
      if (changed) {
        const monthRef = doc(db, 'fleets', FLEET_ID, 'incomeMonths', ym);
        if (Object.keys(updatedMap).length === 0) {
          batch.delete(monthRef);
        } else {
          batch.update(monthRef, {
            entries: updatedMap,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      }
    }

    for (const row of currentState.mt || []) {
      if (row.v === vehName && row.id) {
        batch.delete(doc(db, 'fleets', FLEET_ID, 'maintenance', row.id));
      }
    }

    for (const entry of currentState.dr?.[upperName] || []) {
      if (entry.id) {
        batch.delete(doc(db, 'fleets', FLEET_ID, 'dueEntries', entry.id));
      }
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `fleets/${FLEET_ID}`);
  }
}

export async function updateDueEntryCloud(
  id: string,
  driver: string,
  entry: DueEntry
): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/dueEntries/${id}`;
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'dueEntries', id), {
      driver: driver.trim().toUpperCase().slice(0, 60),
      d: String(entry.d || '').slice(0, 16),
      du: Math.max(0, Math.min(10000000, Number(entry.du) || 0)),
      re: Math.max(0, Math.min(10000000, Number(entry.re) || 0)),
      r: String(entry.r || '').trim().slice(0, 300),
      ok: Boolean(entry.ok),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function renameDriverCloud(
  oldDriver: string,
  newDriverRaw: string,
  currentState: AppState
): Promise<void> {
  const uid = requireUid();
  const newDriver = newDriverRaw.trim().toUpperCase().slice(0, 60);
  if (!newDriver) throw new Error('Enter a valid driver/ledger name.');
  const currentDrKeys = Object.keys(currentState.dr || {});
  const nextDrList = Array.from(
    new Set(currentDrKeys.map((d) => (d === oldDriver ? newDriver : d)))
  ).slice(0, 50);

  const batch = writeBatch(db);
  batch.update(doc(db, 'fleets', FLEET_ID), {
    drList: nextDrList,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });

  for (const entry of currentState.dr?.[oldDriver] || []) {
    if (entry.id) {
      batch.update(doc(db, 'fleets', FLEET_ID, 'dueEntries', entry.id), {
        driver: newDriver,
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `fleets/${FLEET_ID}`);
  }
}

export async function deleteDriverCloud(
  driverName: string,
  currentState: AppState
): Promise<void> {
  const uid = requireUid();
  const nextDrList = Object.keys(currentState.dr || {}).filter((d) => d !== driverName);
  const batch = writeBatch(db);
  batch.update(doc(db, 'fleets', FLEET_ID), {
    drList: nextDrList,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });

  for (const entry of currentState.dr?.[driverName] || []) {
    if (entry.id) {
      batch.delete(doc(db, 'fleets', FLEET_ID, 'dueEntries', entry.id));
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `fleets/${FLEET_ID}`);
  }
}

export async function clearIncomeMonthCloud(ym: string): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/incomeMonths/${ym}`;
  try {
    await deleteDoc(doc(db, 'fleets', FLEET_ID, 'incomeMonths', ym));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function registerDuePersonCloud(params: {
  name: string;
  currentState: AppState;
  date?: string;
  type?: 'du' | 're';
  amount?: number;
  remarks?: string;
}): Promise<void> {
  const uid = requireUid();
  const cleanName = params.name.trim().toUpperCase().slice(0, 60);
  if (!cleanName) {
    throw new Error('Enter a valid person / driver name.');
  }

  const currentDrKeys = Object.keys(params.currentState.dr || {});
  if (currentDrKeys.includes(cleanName)) {
    throw new Error(`${cleanName} already exists in Due List.`);
  }

  const nextDrList = Array.from(new Set([...currentDrKeys, cleanName])).slice(0, 50);
  const batch = writeBatch(db);
  batch.update(doc(db, 'fleets', FLEET_ID), {
    drList: nextDrList,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });

  const amt = Math.max(0, Math.min(10000000, Number(params.amount) || 0));
  const cleanRemarks = (params.remarks || '').trim().slice(0, 300);
  if (amt > 0 || cleanRemarks) {
    const dueId = makeSafeDocId('due');
    batch.set(doc(db, 'fleets', FLEET_ID, 'dueEntries', dueId), {
      id: dueId,
      fleetId: FLEET_ID,
      driver: cleanName,
      d: String(params.date || getLocalDateStr()).slice(0, 16),
      du: params.type === 're' ? 0 : amt,
      re: params.type === 're' ? amt : 0,
      r: cleanRemarks || 'New registration',
      ok: true,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `fleets/${FLEET_ID}`);
  }
}

export async function approveAllDueForDriverCloud(
  entries: DueEntry[]
): Promise<void> {
  requireUid();
  const pending = entries.filter((e) => !e.ok && e.id);
  if (pending.length === 0) return;

  const batch = writeBatch(db);
  pending.forEach((entry) => {
    if (entry.id) {
      batch.update(doc(db, 'fleets', FLEET_ID, 'dueEntries', entry.id), {
        ok: true,
        updatedAt: serverTimestamp(),
      });
    }
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `fleets/${FLEET_ID}/dueEntries`);
  }
}

const VALID_NOTIFICATION_KINDS: FleetNotificationKind[] = [
  'income',
  'due',
  'maintenance',
  'docs',
  'vehicle',
  'admin',
];

function normalizeNotificationKind(raw: unknown): FleetNotificationKind {
  return typeof raw === 'string' &&
    VALID_NOTIFICATION_KINDS.includes(raw as FleetNotificationKind)
    ? (raw as FleetNotificationKind)
    : 'income';
}

export async function publishFleetNotificationCloud(params: {
  kind?: FleetNotificationKind;
  title: string;
  body: string;
  actorName: string;
  vehicle?: string;
  amount?: number;
  dateStr?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAccount(user)) return;

  const invertedTs = String(Math.max(0, 9999999999999 - Date.now())).padStart(13, '0');
  const rand = Math.random().toString(36).slice(2, 8);
  const notifId = makeSafeDocId(`ntf_${invertedTs}_${rand}`);
  const kind: FleetNotificationKind = normalizeNotificationKind(params.kind || 'income');

  const payload: Record<string, unknown> = {
    id: notifId,
    fleetId: FLEET_ID,
    kind,
    title: params.title.trim().slice(0, 120) || 'Apna360 Update',
    body: params.body.trim().slice(0, 240) || 'Fleet record updated.',
    actorUid: user.uid,
    actorName: params.actorName.trim().slice(0, 80) || 'Member',
    createdAt: serverTimestamp(),
  };

  if (params.vehicle && params.vehicle.trim()) {
    payload.vehicle = params.vehicle.trim().slice(0, 40);
  }
  if (typeof params.amount === 'number' && Number.isFinite(params.amount) && params.amount >= 0) {
    payload.amount = Math.min(10000000, Math.round(params.amount));
  }
  if (params.dateStr && params.dateStr.trim()) {
    payload.dateStr = params.dateStr.trim().slice(0, 16);
  }

  try {
    await setDoc(doc(db, 'fleets', FLEET_ID, 'notifications', notifId), payload);
  } catch {
    // Keep fleet write resilient if notification push write is blocked or offline
  }
}

export function subscribeFleetNotificationsCloud(
  onUpdate: (items: FleetNotificationRecord[]) => void,
  onAsyncError: (err: Error) => void
): Unsubscribe {
  const path = `fleets/${FLEET_ID}/notifications`;
  return onSnapshot(
    query(
      collection(db, path),
      where('fleetId', '==', FLEET_ID),
      orderBy(documentId(), 'asc'),
      limit(60)
    ),
    (snap) => {
      const items: FleetNotificationRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const createdMillis =
          d.createdAt && typeof d.createdAt.toMillis === 'function'
            ? d.createdAt.toMillis()
            : null;
        items.push({
          id: docSnap.id,
          fleetId: String(d.fleetId || FLEET_ID),
          kind: normalizeNotificationKind(d.kind),
          title: String(d.title || 'Apna360 Update'),
          body: String(d.body || ''),
          actorUid: String(d.actorUid || ''),
          actorName: String(d.actorName || 'Member'),
          vehicle: typeof d.vehicle === 'string' ? d.vehicle : undefined,
          amount: typeof d.amount === 'number' ? d.amount : undefined,
          dateStr: typeof d.dateStr === 'string' ? d.dateStr : undefined,
          createdAt: createdMillis,
        });
      });
      items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      onUpdate(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// ---------- Cloud Backup Snapshots & Full Safe Restore ----------

export async function updateAutoBackupConfigCloud(enabled: boolean): Promise<void> {
  const uid = requireUid();
  const path = `fleets/${FLEET_ID}`;
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID), {
      autoBackup2Am: Boolean(enabled),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createCloudBackupSnapshot(
  snapshot: FleetBackupSnapshot
): Promise<void> {
  const uid = requireUid();
  const backupId = snapshot.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || makeSafeDocId('bak');
  const compact = compactStateForSnapshot(snapshot.data);
  const summary = computeBackupSummary(compact);
  const path = `fleets/${FLEET_ID}/backups/${backupId}`;

  const cleanDocsMap: Record<string, unknown> = {};
  for (const [key, rec] of Object.entries(compact.docs || {})) {
    const safeKey = normalizeSafePlateId(rec.detectedNumber || rec.vehicle || key);
    cleanDocsMap[safeKey] = {
      vehicle: String(rec.vehicle || safeKey).slice(0, 40),
      ...(rec.detectedNumber ? { detectedNumber: String(rec.detectedNumber).slice(0, 40) } : {}),
      ...(rec.rcStatus ? { rcStatus: String(rec.rcStatus).slice(0, 32) } : {}),
      ...(rec.vehicleClass ? { vehicleClass: String(rec.vehicleClass).slice(0, 80) } : {}),
      ...(rec.fuelType ? { fuelType: String(rec.fuelType).slice(0, 40) } : {}),
      ...(rec.vehicleAge ? { vehicleAge: String(rec.vehicleAge).slice(0, 60) } : {}),
      ...(rec.registrationDate ? { registrationDate: String(rec.registrationDate).slice(0, 30) } : {}),
      updatedAt: String(rec.updatedAt || '').slice(0, 20),
      items: (rec.items || []).slice(0, 20),
    };
  }

  const cleanDrMap: Record<string, unknown> = {};
  for (const [driver, list] of Object.entries(compact.dr || {}).slice(0, 50)) {
    const cleanDriver = driver.trim().toUpperCase().slice(0, 60);
    if (!cleanDriver) continue;
    cleanDrMap[cleanDriver] = (list || []).slice(0, 500).map((e) => ({
      d: String(e.d || '').slice(0, 16),
      du: Math.max(0, Number(e.du) || 0),
      re: Math.max(0, Number(e.re) || 0),
      r: String(e.r || '').slice(0, 300),
      ok: Boolean(e.ok),
    }));
  }

  const cleanIncMap: Record<string, Record<string, number>> = {};
  for (const [ym, map] of Object.entries(compact.inc || {}).slice(0, 120)) {
    if (!/^\d{4}-\d{2}$/.test(ym) || !map) continue;
    cleanIncMap[ym] = map;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'fleets', FLEET_ID, 'backups', backupId), {
    id: backupId,
    fleetId: FLEET_ID,
    version: 1,
    label: String(snapshot.label || 'Backup Snapshot').slice(0, 120),
    trigger: snapshot.trigger,
    scheduleSlot: String(snapshot.scheduleSlot || '').slice(0, 16),
    createdAtMs: Number(snapshot.createdAtMs) || Date.now(),
    createdAt: serverTimestamp(),
    createdBy: uid,
    createdByName: String(snapshot.createdByName || 'Admin').slice(0, 80),
    summary,
    target: Math.max(0, Number(compact.target) || 30000),
    targetHistory: sanitizeTargetHistory(compact.targetHistory),
    veh: sanitizeVehicles(compact.veh),
    qf: sanitizeQuickEntry(compact.qf),
    inc: cleanIncMap,
    mt: (compact.mt || []).slice(0, 1000).map((m) => ({
      v: String(m.v || '').slice(0, 32),
      d: String(m.d || '').slice(0, 16),
      p: Math.max(0, Number(m.p) || 0),
      c: Math.max(0, Number(m.c) || 0),
      b: String(m.b || '').slice(0, 80),
      l: Math.max(0, Number(m.l) || 5000),
      lm: Math.max(1, Math.min(60, Math.round(Number(m.lm) || 2))),
      g: String(m.g || '').slice(0, 80),
      k: Math.max(0, Number(m.k) || 0),
      y: m.y === 'Yes' ? 'Yes' : 'No',
    })),
    dr: cleanDrMap,
    docs: cleanDocsMap,
  });

  batch.update(doc(db, 'fleets', FLEET_ID), {
    lastBackupAt: Number(snapshot.createdAtMs) || Date.now(),
    lastBackupTrigger: snapshot.trigger,
    lastBackupSlot: String(snapshot.scheduleSlot || '').slice(0, 16),
    lastBackupBy: String(snapshot.createdByName || 'Admin').slice(0, 80),
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });

  try {
    await batch.commit();
    recordBackendUsage({
      kind: 'backup',
      bytes: measureUtf8Bytes({
        summary,
        target: compact.target,
        targetHistory: compact.targetHistory,
        veh: compact.veh,
        qf: compact.qf,
        inc: cleanIncMap,
        mt: compact.mt,
        dr: cleanDrMap,
        docs: cleanDocsMap,
      }),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  // Best-effort cleanup: keep newest 25 cloud snapshots so query limit is never crowded out
  try {
    const existingSnaps = await getDocs(
      query(collection(db, 'fleets', FLEET_ID, 'backups'), where('fleetId', '==', FLEET_ID))
    );
    if (existingSnaps.size > 25) {
      const sortedDocs = existingSnaps.docs
        .map((d) => ({
          id: d.id,
          createdAtMs: Number(d.data().createdAtMs) || 0,
        }))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      const stale = sortedDocs.slice(25);
      if (stale.length > 0) {
        const pruneBatch = writeBatch(db);
        stale.forEach((item) => {
          pruneBatch.delete(doc(db, 'fleets', FLEET_ID, 'backups', item.id));
        });
        await pruneBatch.commit();
      }
    }
  } catch {
    // Non-fatal pruning failure
  }
}

export function subscribeCloudBackups(
  onUpdate: (snapshots: FleetBackupSnapshot[]) => void,
  onAsyncError: (err: Error) => void
): Unsubscribe {
  const path = `fleets/${FLEET_ID}/backups`;
  return onSnapshot(
    query(collection(db, path), where('fleetId', '==', FLEET_ID), limit(60)),
    (snap) => {
      const items: FleetBackupSnapshot[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const trig = d.trigger;
        const trigger: BackupTrigger =
          trig === 'manual' ||
          trig === 'auto_2am' ||
          trig === 'catchup' ||
          trig === 'pre_restore' ||
          trig === 'pre_reset'
            ? trig
            : 'manual';
        const restoredState: AppState = {
          target: typeof d.target === 'number' ? d.target : 30000,
          targetHistory: sanitizeTargetHistory(d.targetHistory),
          veh: Array.isArray(d.veh) ? (d.veh as Vehicle[]) : [],
          inc: (d.inc && typeof d.inc === 'object' ? d.inc : {}) as Record<
            string,
            Record<string, number>
          >,
          mt: Array.isArray(d.mt)
            ? (d.mt as MaintenanceEntry[]).map((row) => ({
                ...row,
                lm: Math.max(1, Math.min(60, Math.round(Number(row.lm) || 2))),
                ph: row.ph || '',
              }))
            : [],
          dr: (d.dr && typeof d.dr === 'object' ? d.dr : {}) as Record<string, DueEntry[]>,
          docs: (d.docs && typeof d.docs === 'object' ? d.docs : {}) as Record<
            string,
            VehicleDocRecord
          >,
          qf:
            d.qf && Array.isArray(d.qf.v) && Array.isArray(d.qf.a)
              ? (d.qf as QuickEntryConfig)
              : { v: [], a: [200, 380, 400, 450] },
          set: { theme: 'dark', fs: 15 },
        };
        const createdAtMs =
          typeof d.createdAtMs === 'number'
            ? d.createdAtMs
            : d.createdAt && typeof d.createdAt.toMillis === 'function'
            ? d.createdAt.toMillis()
            : Date.now();
        items.push({
          id: docSnap.id,
          version: Number(d.version) || 1,
          label: String(d.label || 'Cloud Snapshot'),
          trigger,
          source: 'cloud',
          scheduleSlot: typeof d.scheduleSlot === 'string' ? d.scheduleSlot : '',
          createdAtMs,
          createdBy: String(d.createdBy || ''),
          createdByName: String(d.createdByName || 'Admin'),
          summary:
            d.summary && typeof d.summary === 'object'
              ? (d.summary as FleetBackupSnapshot['summary'])
              : computeBackupSummary(restoredState),
          data: restoredState,
        });
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function deleteCloudBackupSnapshot(backupId: string): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/backups/${backupId}`;
  try {
    await deleteDoc(doc(db, 'fleets', FLEET_ID, 'backups', backupId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function restoreBackupToCloud(nextState: AppState): Promise<void> {
  const uid = requireUid();
  const path = `fleets/${FLEET_ID}`;

  try {
    // 1. Update main fleet workspace config
    await updateFleetConfigCloud({
      target: nextState.target,
      targetHistory: nextState.targetHistory || {},
      veh: nextState.veh,
      drList: sanitizeDrivers(nextState.dr),
      qf: nextState.qf,
    });

    // 2. Collect existing subcollection docs so restore replaces cleanly with zero duplicate ghosts
    const [incSnap, mtSnap, dueSnap, docsSnap] = await Promise.all([
      getDocs(query(collection(db, `fleets/${FLEET_ID}/incomeMonths`), where('fleetId', '==', FLEET_ID))),
      getDocs(query(collection(db, `fleets/${FLEET_ID}/maintenance`), where('fleetId', '==', FLEET_ID))),
      getDocs(query(collection(db, `fleets/${FLEET_ID}/dueEntries`), where('fleetId', '==', FLEET_ID))),
      getDocs(query(collection(db, `fleets/${FLEET_ID}/vehicleDocs`), where('fleetId', '==', FLEET_ID))),
    ]);

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    const nextIncMonths = new Set<string>();
    for (const [ym, map] of Object.entries(nextState.inc || {})) {
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      const cleanMap: Record<string, number> = {};
      for (const [k, val] of Object.entries(map || {})) {
        const [, veh] = k.split('|');
        if (veh && veh !== 'Other' && Number.isFinite(Number(val))) {
          cleanMap[k] = Number(val);
        }
      }
      if (Object.keys(cleanMap).length === 0) continue;
      nextIncMonths.add(ym);
      ops.push((b) =>
        b.set(doc(db, 'fleets', FLEET_ID, 'incomeMonths', ym), {
          fleetId: FLEET_ID,
          ym,
          entries: cleanMap,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        })
      );
    }
    incSnap.forEach((docSnap) => {
      if (!nextIncMonths.has(docSnap.id)) {
        ops.push((b) => b.delete(docSnap.ref));
      }
    });

    mtSnap.forEach((docSnap) => ops.push((b) => b.delete(docSnap.ref)));
    (nextState.mt || []).forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const id = makeSafeDocId(`mt_rst_${idx}`);
      ops.push((b) =>
        b.set(doc(db, 'fleets', FLEET_ID, 'maintenance', id), {
          ...sanitizeMaintenancePayload(id, entry),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });

    dueSnap.forEach((docSnap) => ops.push((b) => b.delete(docSnap.ref)));
    Object.entries(nextState.dr || {}).forEach(([driver, list]) => {
      (list || []).forEach((dEntry, idx) => {
        if (!dEntry || typeof dEntry !== 'object') return;
        const id = makeSafeDocId(`due_rst_${idx}`);
        ops.push((b) =>
          b.set(doc(db, 'fleets', FLEET_ID, 'dueEntries', id), {
            id,
            fleetId: FLEET_ID,
            driver: driver.trim().toUpperCase().slice(0, 60),
            d: String(dEntry.d || '').slice(0, 16),
            du: Math.max(0, Number(dEntry.du) || 0),
            re: Math.max(0, Number(dEntry.re) || 0),
            r: String(dEntry.r || '').slice(0, 300),
            ok: Boolean(dEntry.ok),
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      });
    });

    const existingDocMeta = new Map<string, { hasImage?: boolean; imageByteSize?: number }>();
    docsSnap.forEach((docSnap) => {
      const d = docSnap.data();
      const hasImg =
        d.hasImage === true || (typeof d.screenshot === 'string' && d.screenshot.length > 0);
      const size =
        typeof d.imageByteSize === 'number' && Number.isFinite(d.imageByteSize)
          ? d.imageByteSize
          : typeof d.screenshot === 'string'
            ? measureUtf8Bytes(d.screenshot)
            : undefined;
      existingDocMeta.set(docSnap.id, { hasImage: hasImg || undefined, imageByteSize: size });
    });

    const nextPlateKeys = new Set<string>();
    for (const [key, rec] of Object.entries(nextState.docs || {})) {
      if (!rec?.items?.length) continue;
      const candidateKey = normalizeSafePlateId(key || rec.detectedNumber || rec.vehicle);
      const fallbackKey = normalizeSafePlateId(rec.detectedNumber || rec.vehicle || key);
      const plateKey = existingDocMeta.has(candidateKey) ? candidateKey : fallbackKey;
      const prevMeta = existingDocMeta.get(plateKey);
      const mergedRec: VehicleDocRecord = {
        ...rec,
        hasImage: rec.hasImage === true ? true : prevMeta?.hasImage,
        imageByteSize:
          typeof rec.imageByteSize === 'number' ? rec.imageByteSize : prevMeta?.imageByteSize,
      };
      nextPlateKeys.add(plateKey);
      ops.push((b) =>
        b.set(doc(db, 'fleets', FLEET_ID, 'vehicleDocs', plateKey), {
          ...sanitizeVehicleDocPayload(plateKey, mergedRec),
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    docsSnap.forEach((docSnap) => {
      if (!nextPlateKeys.has(docSnap.id)) {
        ops.push((b) => b.delete(docSnap.ref));
      }
    });

    // Execute in 400-op chunks to respect Firestore 500-op writeBatch limit
    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      const chunk = ops.slice(i, i + 400);
      chunk.forEach((fn) => fn(batch));
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---------- Pending Income Approval & Offline Conflict Resolution ----------

export async function checkIncomeCellHasExistingEntryCloud(
  ym: string,
  day: number,
  vehicle: string
): Promise<boolean> {
  const docSnap = await getDoc(doc(db, 'fleets', FLEET_ID, 'incomeMonths', ym));
  if (!docSnap.exists()) return false;
  const entries = (docSnap.data().entries as Record<string, number>) || {};
  const existing = entries[ikey(day, vehicle)];
  return existing != null && Number(existing) > 0;
}

export async function submitPendingIncomeCloud(params: {
  id?: string;
  ym: string;
  day: number;
  vehicle: string;
  amount: number;
  source: 'Quick Entry' | 'Income';
  submittedByName: string;
  submittedRole: 'manager' | 'owner';
  submittedOffline: boolean;
  createdAtMs?: number;
}): Promise<void> {
  const uid = requireUid();
  const submissionId = (
    params.id || makeInvertedDocId('pinc_0', params.createdAtMs ?? Date.now())
  )
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  const path = `fleets/${FLEET_ID}/pendingIncome/${submissionId}`;

  try {
    await setDoc(doc(db, 'fleets', FLEET_ID, 'pendingIncome', submissionId), {
      id: submissionId,
      fleetId: FLEET_ID,
      ym: params.ym,
      day: Math.max(1, Math.min(31, Math.round(params.day))),
      vehicle: params.vehicle.trim().slice(0, 32),
      amount: Math.max(1, Math.min(10000000, Math.round(params.amount))),
      source: params.source,
      submittedBy: uid,
      submittedByName: (params.submittedByName || 'Member').trim().slice(0, 80),
      submittedRole: params.submittedRole,
      submittedOffline: Boolean(params.submittedOffline),
      status: 'pending',
      createdAtMs: Number(params.createdAtMs) || Date.now(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribePendingIncomeCloud(
  params: { isAdmin: boolean; uid: string },
  onUpdate: (items: PendingIncomeSubmission[]) => void,
  onAsyncError: (err: Error) => void
): Unsubscribe {
  const path = `fleets/${FLEET_ID}/pendingIncome`;
  const q = params.isAdmin
    ? query(collection(db, path), where('fleetId', '==', FLEET_ID), limit(500))
    : query(
        collection(db, path),
        where('fleetId', '==', FLEET_ID),
        where('submittedBy', '==', params.uid),
        limit(200)
      );

  return onSnapshot(
    q,
    (snap) => {
      const list: PendingIncomeSubmission[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.status !== 'pending') return;
        list.push({
          id: docSnap.id,
          fleetId: String(d.fleetId || FLEET_ID),
          ym: String(d.ym || ''),
          day: Number(d.day) || 1,
          vehicle: String(d.vehicle || ''),
          amount: Number(d.amount) || 0,
          source: d.source === 'Income' ? 'Income' : 'Quick Entry',
          submittedBy: String(d.submittedBy || ''),
          submittedByName: String(d.submittedByName || 'Member'),
          submittedRole: d.submittedRole === 'owner' ? 'owner' : 'manager',
          submittedOffline: Boolean(d.submittedOffline),
          status: 'pending',
          createdAtMs:
            typeof d.createdAtMs === 'number'
              ? d.createdAtMs
              : d.createdAt && typeof d.createdAt.toMillis === 'function'
              ? d.createdAt.toMillis()
              : Date.now(),
        });
      });
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function approvePendingIncomeCloud(
  submission: PendingIncomeSubmission,
  competingIds: string[] = []
): Promise<void> {
  const uid = requireUid();
  const monthRef = doc(db, 'fleets', FLEET_ID, 'incomeMonths', submission.ym);
  const key = ikey(submission.day, submission.vehicle);

  try {
    const existingSnap = await getDoc(monthRef);
    const serverEntries = existingSnap.exists()
      ? { ...((existingSnap.data().entries as Record<string, number>) || {}) }
      : {};
    serverEntries[key] = submission.amount;

    const batch = writeBatch(db);
    if (!existingSnap.exists()) {
      batch.set(monthRef, {
        fleetId: FLEET_ID,
        ym: submission.ym,
        entries: serverEntries,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    } else {
      batch.update(monthRef, {
        entries: serverEntries,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    }

    batch.update(doc(db, 'fleets', FLEET_ID, 'pendingIncome', submission.id), {
      status: 'approved',
      reviewedBy: uid,
      reviewedAt: serverTimestamp(),
    });

    for (const otherId of competingIds) {
      if (otherId && otherId !== submission.id) {
        batch.update(doc(db, 'fleets', FLEET_ID, 'pendingIncome', otherId), {
          status: 'rejected',
          reviewedBy: uid,
          reviewedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `fleets/${FLEET_ID}/pendingIncome/${submission.id}`
    );
  }
}

export async function rejectPendingIncomeCloud(submissionId: string): Promise<void> {
  const uid = requireUid();
  const path = `fleets/${FLEET_ID}/pendingIncome/${submissionId}`;
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'pendingIncome', submissionId), {
      status: 'rejected',
      reviewedBy: uid,
      reviewedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- Manager Admin Panel Approval Queue ----------

export async function submitPendingAdminChangeCloud(params: {
  actionType: PendingAdminActionType;
  summary: string;
  payload: Record<string, unknown>;
  submittedByName: string;
  submittedRole: 'manager' | 'owner';
}): Promise<string> {
  const uid = requireUid();
  const changeId = makeInvertedDocId('padm_0', Date.now())
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  const path = `fleets/${FLEET_ID}/pendingAdminChanges/${changeId}`;

  // Strip undefined values & keep payload compact (<= 20 top-level keys)
  const cleanPayload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params.payload || {}).slice(0, 20)) {
    if (v !== undefined) {
      cleanPayload[k] = v;
    }
  }

  try {
    await setDoc(doc(db, 'fleets', FLEET_ID, 'pendingAdminChanges', changeId), {
      id: changeId,
      fleetId: FLEET_ID,
      actionType: params.actionType,
      summary: String(params.summary || params.actionType).trim().slice(0, 200) || 'Admin Change Request',
      payload: cleanPayload,
      submittedBy: uid,
      submittedByName: (params.submittedByName || 'Manager').trim().slice(0, 80) || 'Manager',
      submittedRole: params.submittedRole,
      status: 'pending',
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
    return changeId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    return changeId;
  }
}

export function subscribePendingAdminChangesCloud(
  params: { isAdmin: boolean; uid: string },
  onUpdate: (items: PendingAdminChange[]) => void,
  onAsyncError: (err: Error) => void
): Unsubscribe {
  const path = `fleets/${FLEET_ID}/pendingAdminChanges`;
  const q = params.isAdmin
    ? query(collection(db, path), where('fleetId', '==', FLEET_ID), limit(300))
    : query(
        collection(db, path),
        where('fleetId', '==', FLEET_ID),
        where('submittedBy', '==', params.uid),
        limit(150)
      );

  return onSnapshot(
    q,
    (snap) => {
      const list: PendingAdminChange[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.status !== 'pending') return;
        list.push({
          id: docSnap.id,
          fleetId: String(d.fleetId || FLEET_ID),
          actionType: d.actionType as PendingAdminActionType,
          summary: String(d.summary || 'Pending change'),
          payload:
            d.payload && typeof d.payload === 'object'
              ? (d.payload as Record<string, unknown>)
              : {},
          submittedBy: String(d.submittedBy || ''),
          submittedByName: String(d.submittedByName || 'Manager'),
          submittedRole: d.submittedRole === 'owner' ? 'owner' : 'manager',
          status: 'pending',
          createdAtMs:
            typeof d.createdAtMs === 'number'
              ? d.createdAtMs
              : d.createdAt && typeof d.createdAt.toMillis === 'function'
              ? d.createdAt.toMillis()
              : Date.now(),
        });
      });
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function resolvePendingAdminChangeCloud(
  changeId: string,
  decision: 'approved' | 'rejected'
): Promise<void> {
  const uid = requireUid();
  const path = `fleets/${FLEET_ID}/pendingAdminChanges/${changeId}`;
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'pendingAdminChanges', changeId), {
      status: decision,
      reviewedBy: uid,
      reviewedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- Background Web Push Subscriptions ----------

export interface PushSubscriptionRecord {
  id: string;
  fleetId: string;
  uid: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  enabled: boolean;
  privacyMode: boolean;
  platform?: string;
}

export async function upsertPushSubscriptionCloud(params: {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  enabled: boolean;
  privacyMode: boolean;
  platform?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAccount(user)) return;

  const subId = makeSafeDocId(params.id);
  const path = `fleets/${FLEET_ID}/pushSubscriptions/${subId}`;
  const docRef = doc(db, 'fleets', FLEET_ID, 'pushSubscriptions', subId);

  try {
    const existing = await getDoc(docRef);
    const baseFields: Record<string, unknown> = {
      endpoint: params.endpoint.trim().slice(0, 1000),
      p256dh: params.p256dh.trim().slice(0, 200),
      auth: params.auth.trim().slice(0, 100),
      enabled: Boolean(params.enabled),
      privacyMode: Boolean(params.privacyMode),
      updatedAt: serverTimestamp(),
    };
    if (params.platform && params.platform.trim()) {
      baseFields.platform = params.platform.trim().slice(0, 40);
    }

    if (existing.exists()) {
      await updateDoc(docRef, baseFields);
    } else {
      await setDoc(docRef, {
        id: subId,
        fleetId: FLEET_ID,
        uid: user.uid,
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function disablePushSubscriptionCloud(subId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAccount(user) || !subId) return;
  try {
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'pushSubscriptions', makeSafeDocId(subId)), {
      enabled: false,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore missing doc or offline errors during sign-out
  }
}

export async function listPushSubscriptionsCloud(): Promise<PushSubscriptionRecord[]> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAccount(user)) return [];
  const path = `fleets/${FLEET_ID}/pushSubscriptions`;
  try {
    const snap = await getDocs(
      query(collection(db, path), where('fleetId', '==', FLEET_ID), limit(100))
    );
    const list: PushSubscriptionRecord[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (d.enabled !== true) return;
      const endpoint = typeof d.endpoint === 'string' ? d.endpoint : '';
      const p256dh = typeof d.p256dh === 'string' ? d.p256dh : '';
      const authKey = typeof d.auth === 'string' ? d.auth : '';
      if (!endpoint || !p256dh || !authKey) return;
      list.push({
        id: docSnap.id,
        fleetId: String(d.fleetId || FLEET_ID),
        uid: String(d.uid || ''),
        endpoint,
        p256dh,
        auth: authKey,
        enabled: true,
        privacyMode: Boolean(d.privacyMode),
        platform: typeof d.platform === 'string' ? d.platform : undefined,
      });
    });
    return list;
  } catch {
    return [];
  }
}

export async function deletePushSubscriptionCloud(subId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAccount(user) || !subId) return;
  try {
    await deleteDoc(doc(db, 'fleets', FLEET_ID, 'pushSubscriptions', makeSafeDocId(subId)));
  } catch {
    // Ignore cleanup errors for dead push tokens
  }
}
export function makeVehicleLogKey(vehicleName: string): string {
  const cleaned = vehicleName.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || 'veh';
}

const VALID_DAY_STATUSES = new Set<VehicleDayStatus>(['full', 'half', 'leave', 'extra']);

export function subscribeVehicleLogsCloud(
  onLogs: (logs: Record<string, VehicleLogRecord>) => void,
  onAsyncError: (error: Error) => void
): Unsubscribe {
  const path = `fleets/${FLEET_ID}/vehicleLogs`;
  return onSnapshot(
    query(collection(db, path), where('fleetId', '==', FLEET_ID), limit(60)),
    (snap) => {
      const nextMap: Record<string, VehicleLogRecord> = {};
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const key = String(d.vehicleKey || docSnap.id);
        const dayStatuses: Record<string, Record<string, VehicleDayStatus>> = {};
        if (d.dayStatuses && typeof d.dayStatuses === 'object') {
          Object.entries(d.dayStatuses as Record<string, unknown>).forEach(([ymKey, ymVal]) => {
            if (!/^[0-9]{4}-[0-9]{2}$/.test(ymKey) || !ymVal || typeof ymVal !== 'object') return;
            const cleanedMonth: Record<string, VehicleDayStatus> = {};
            Object.entries(ymVal as Record<string, unknown>).forEach(([dayKey, st]) => {
              if (typeof st === 'string' && VALID_DAY_STATUSES.has(st as VehicleDayStatus)) {
                cleanedMonth[dayKey] = st as VehicleDayStatus;
              }
            });
            if (Object.keys(cleanedMonth).length > 0) {
              dayStatuses[ymKey] = cleanedMonth;
            }
          });
        }
        nextMap[key] = {
          vehicleKey: key,
          plateNumber: typeof d.plateNumber === 'string' ? d.plateNumber : undefined,
          ownerName: typeof d.ownerName === 'string' ? d.ownerName : undefined,
          currentDriver: typeof d.currentDriver === 'string' ? d.currentDriver : undefined,
          dayStatuses: Object.keys(dayStatuses).length > 0 ? dayStatuses : undefined,
        };
      });
      onLogs(nextMap);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveVehicleLogCloud(
  vehicleName: string,
  patch: {
    plateNumber?: string;
    ownerName?: string;
    currentDriver?: string;
    dayOverride?: { ym: string; day: number; status: VehicleDayStatus | null };
  },
  existingLog?: VehicleLogRecord
): Promise<void> {
  const actorUid = requireUid();
  const vehicleKey = makeVehicleLogKey(vehicleName);
  const path = `fleets/${FLEET_ID}/vehicleLogs/${vehicleKey}`;
  const docRef = doc(db, 'fleets', FLEET_ID, 'vehicleLogs', vehicleKey);

  const nextPlate = (patch.plateNumber !== undefined ? patch.plateNumber : existingLog?.plateNumber || '')
    .trim()
    .slice(0, 32);
  const nextOwner = (patch.ownerName !== undefined ? patch.ownerName : existingLog?.ownerName || '')
    .trim()
    .slice(0, 80);
  const nextDriver = (patch.currentDriver !== undefined ? patch.currentDriver : existingLog?.currentDriver || '')
    .trim()
    .slice(0, 80);

  const nextDayStatuses: Record<string, Record<string, VehicleDayStatus>> = {};
  if (existingLog?.dayStatuses) {
    Object.entries(existingLog.dayStatuses).forEach(([ymKey, ymMap]) => {
      nextDayStatuses[ymKey] = { ...ymMap };
    });
  }
  if (patch.dayOverride) {
    const { ym, day, status } = patch.dayOverride;
    const dayStr = String(day);
    if (status === null) {
      if (nextDayStatuses[ym]) {
        delete nextDayStatuses[ym][dayStr];
        if (Object.keys(nextDayStatuses[ym]).length === 0) {
          delete nextDayStatuses[ym];
        }
      }
    } else {
      nextDayStatuses[ym] = nextDayStatuses[ym] || {};
      nextDayStatuses[ym][dayStr] = status;
    }
  }

  try {
    const snap = await getDoc(docRef);
    const payload: Record<string, unknown> = {
      vehicleKey,
      fleetId: FLEET_ID,
      plateNumber: nextPlate,
      ownerName: nextOwner,
      currentDriver: nextDriver,
      dayStatuses: nextDayStatuses,
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      payload.createdAt = serverTimestamp();
      await setDoc(docRef, payload);
    } else {
      await updateDoc(docRef, {
        plateNumber: nextPlate,
        ownerName: nextOwner,
        currentDriver: nextDriver,
        dayStatuses: nextDayStatuses,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
