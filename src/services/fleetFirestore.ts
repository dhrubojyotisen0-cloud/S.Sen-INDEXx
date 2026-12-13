import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  FLEET_ID,
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  AppState,
  DueEntry,
  MaintenanceEntry,
  QuickEntryConfig,
  Vehicle,
  VehicleDocRecord,
} from '../types/fleet';
import { ikey } from '../data/seed';

export interface FleetSyncCallbacks {
  onConfig: (config: {
    target: number;
    veh: Vehicle[];
    drList: string[];
    qf: QuickEntryConfig;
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

export function normalizeSafePlateId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 40);
  return clean || `VEH_${Date.now()}`;
}

function sanitizeVehicles(list: Vehicle[]): Array<{ n: string; e: number; active: boolean }> {
  return (list || [])
    .filter((v) => v && typeof v.n === 'string' && v.n.trim() && v.n !== 'Other')
    .slice(0, 50)
    .map((v) => ({
      n: v.n.trim().slice(0, 32),
      e: Math.max(0, Number(v.e) || 0),
      active: v.active !== false,
    }));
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

function sanitizeMaintenancePayload(
  id: string,
  entry: MaintenanceEntry
): Omit<MaintenanceEntry, 'id'> & { id: string; fleetId: string } {
  return {
    id,
    fleetId: FLEET_ID,
    v: String(entry.v || '').trim().slice(0, 32) || '4532',
    d: String(entry.d || new Date().toISOString().slice(0, 10)).trim().slice(0, 16),
    p: Math.max(0, Math.min(10000000, Number(entry.p) || 0)),
    c: Math.max(0, Math.min(10000000, Number(entry.c) || 0)),
    b: String(entry.b || '').trim().slice(0, 80),
    l: Math.max(0, Math.min(1000000, Number(entry.l) || 5000)),
    g: String(entry.g || '').trim().slice(0, 80),
    k: Math.max(0, Math.min(10000000, Number(entry.k) || 0)),
    y: entry.y === 'Yes' ? 'Yes' : 'No',
    ph:
      typeof entry.ph === 'string' && entry.ph.length <= 195000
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
    updatedDate: String(record.updatedAt || new Date().toISOString().slice(0, 10)).trim().slice(0, 20),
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
  if (record.vehicleClass) {
    payload.vehicleClass = String(record.vehicleClass).trim().slice(0, 80);
  }
  if (record.registrationDate) {
    payload.registrationDate = String(record.registrationDate).trim().slice(0, 30);
  }
  if (typeof record.screenshot === 'string' && record.screenshot.length > 0 && record.screenshot.length <= 195000) {
    payload.screenshot = record.screenshot;
  }

  return payload;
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

export async function ensureWorkspaceAndJoin(
  user: User,
  localBootstrap: AppState
): Promise<void> {
  const memberPath = `fleets/${FLEET_ID}/members/${user.uid}`;
  const memberRef = doc(db, 'fleets', FLEET_ID, 'members', user.uid);

  let memberSnap;
  try {
    memberSnap = await getDoc(memberRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, memberPath);
  }

  if (memberSnap.exists()) {
    return;
  }

  const displayName = (user.displayName || user.email || 'Operator').slice(0, 80);

  // Attempt to join an already-initialized main fleet workspace
  try {
    await setDoc(memberRef, {
      fleetId: FLEET_ID,
      uid: user.uid,
      displayName,
      role: 'operator',
      joinedAt: serverTimestamp(),
    });
    return;
  } catch {
    // If fleets/main does not exist yet, initialize it atomically with member doc
  }

  const fleetRef = doc(db, 'fleets', FLEET_ID);
  try {
    const batch = writeBatch(db);
    batch.set(fleetRef, {
      fleetId: FLEET_ID,
      ownerUid: user.uid,
      target: Math.max(0, Number(localBootstrap.target) || 30000),
      veh: sanitizeVehicles(localBootstrap.veh),
      drList: sanitizeDrivers(localBootstrap.dr),
      qf: sanitizeQuickEntry(localBootstrap.qf),
      seeded: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    });
    batch.set(memberRef, {
      fleetId: FLEET_ID,
      uid: user.uid,
      displayName,
      role: 'operator',
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
    await seedFleetCollections(user.uid, localBootstrap);
  } catch (err) {
    // Handle rare race where another user initialized fleets/main milliseconds earlier
    try {
      await setDoc(memberRef, {
        fleetId: FLEET_ID,
        uid: user.uid,
        displayName,
        role: 'operator',
        joinedAt: serverTimestamp(),
      });
    } catch (joinErr) {
      handleFirestoreError(joinErr || err, OperationType.WRITE, `fleets/${FLEET_ID}`);
    }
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
      callbacks.onConfig({
        target: typeof data.target === 'number' ? data.target : 30000,
        veh: Array.isArray(data.veh) ? (data.veh as Vehicle[]) : [],
        drList: Array.isArray(data.drList) ? (data.drList as string[]) : ['SONJOY', 'ARUN'],
        qf:
          data.qf && Array.isArray(data.qf.v) && Array.isArray(data.qf.a)
            ? (data.qf as QuickEntryConfig)
            : { v: ['4532', '8087', '9996', 'Rohit'], a: [200, 380, 400, 450] },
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
      callbacks.onIncome(incMap);
    },
    (err) => forwardError(err, OperationType.LIST, incPath)
  );

  const mtPath = `fleets/${FLEET_ID}/maintenance`;
  const unsubMt = onSnapshot(
    query(collection(db, mtPath), where('fleetId', '==', FLEET_ID), limit(300)),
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
      callbacks.onMaintenance(list.map(({ _ts: _ignored, ...rest }) => rest));
    },
    (err) => forwardError(err, OperationType.LIST, mtPath)
  );

  const duePath = `fleets/${FLEET_ID}/dueEntries`;
  const unsubDue = onSnapshot(
    query(collection(db, duePath), where('fleetId', '==', FLEET_ID), limit(500)),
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
          vehicleClass: typeof d.vehicleClass === 'string' ? d.vehicleClass : undefined,
          registrationDate: typeof d.registrationDate === 'string' ? d.registrationDate : undefined,
          updatedAt: String(d.updatedDate || ''),
          screenshot: typeof d.screenshot === 'string' ? d.screenshot : undefined,
          items: Array.isArray(d.items) ? d.items : [],
        };
      });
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
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function addMaintenanceCloud(entry: MaintenanceEntry): Promise<void> {
  const uid = requireUid();
  const id = makeSafeDocId('mt');
  const path = `fleets/${FLEET_ID}/maintenance/${id}`;
  try {
    await setDoc(doc(db, 'fleets', FLEET_ID, 'maintenance', id), {
      ...sanitizeMaintenancePayload(id, entry),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMaintenanceCloud(id: string, entry: MaintenanceEntry): Promise<void> {
  requireUid();
  const path = `fleets/${FLEET_ID}/maintenance/${id}`;
  try {
    const payload = sanitizeMaintenancePayload(id, entry);
    await updateDoc(doc(db, 'fleets', FLEET_ID, 'maintenance', id), {
      v: payload.v,
      d: payload.d,
      p: payload.p,
      c: payload.c,
      b: payload.b,
      l: payload.l,
      g: payload.g,
      k: payload.k,
      y: payload.y,
      ph: payload.ph,
      updatedAt: serverTimestamp(),
    });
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
  isAdmin: boolean
): Promise<void> {
  const uid = requireUid();
  const id = makeSafeDocId('due');
  const path = `fleets/${FLEET_ID}/dueEntries/${id}`;
  try {
    await setDoc(doc(db, 'fleets', FLEET_ID, 'dueEntries', id), {
      id,
      fleetId: FLEET_ID,
      driver: driver.trim().toUpperCase().slice(0, 60),
      d: String(entry.d || '').slice(0, 16),
      du: Math.max(0, Math.min(10000000, Number(entry.du) || 0)),
      re: Math.max(0, Math.min(10000000, Number(entry.re) || 0)),
      r: String(entry.r || '').trim().slice(0, 300),
      ok: isAdmin ? Boolean(entry.ok) : false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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

export async function saveVehicleDocCloud(
  plateKeyRaw: string,
  record: VehicleDocRecord
): Promise<void> {
  const uid = requireUid();
  const plateKey = normalizeSafePlateId(plateKeyRaw);
  const path = `fleets/${FLEET_ID}/vehicleDocs/${plateKey}`;
  const docRef = doc(db, 'fleets', FLEET_ID, 'vehicleDocs', plateKey);

  try {
    const existingSnap = await getDoc(docRef);
    const payload = sanitizeVehicleDocPayload(plateKey, record);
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
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteVehicleDocCloud(plateKeyRaw: string): Promise<void> {
  requireUid();
  const plateKey = normalizeSafePlateId(plateKeyRaw);
  const path = `fleets/${FLEET_ID}/vehicleDocs/${plateKey}`;
  try {
    await deleteDoc(doc(db, 'fleets', FLEET_ID, 'vehicleDocs', plateKey));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateFleetConfigCloud(partial: {
  target?: number;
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
      veh: nextState.veh,
      drList: sanitizeDrivers(nextState.dr),
      qf: nextState.qf,
    });
    await seedFleetCollections(uid, nextState);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
