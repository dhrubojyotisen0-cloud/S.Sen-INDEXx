// Phase 0 Security Specification Reference Tests (Firestore Rules Unit Suite)
// Covers all 12 Dirty Dozen payloads against firestore.rules.
export interface DirtyDozenScenario {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Unauthenticated read of income month',
    operation: 'get',
    path: '/fleets/main/incomeMonths/2026-10',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email spoofing admin email',
    operation: 'create',
    path: '/fleets/main',
    auth: { uid: 'spoof', email: 'dhrubojyoti.sen2003@gmail.com', email_verified: false },
    payload: { fleetId: 'main', ownerUid: 'spoof', target: 30000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Viewer self-promotion to owner role in members',
    operation: 'create',
    path: '/fleets/main/members/op1',
    auth: { uid: 'op1', email: 'op1@example.com', email_verified: true },
    payload: { fleetId: 'main', uid: 'op1', displayName: 'Op', role: 'owner' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow ghost field in maintenance entry',
    operation: 'create',
    path: '/fleets/main/maintenance/mt1',
    auth: { uid: 'op1', email: 'op1@example.com', email_verified: true },
    payload: { id: 'mt1', fleetId: 'main', v: '4532', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Non-admin overwrite of existing income cell',
    operation: 'update',
    path: '/fleets/main/incomeMonths/2026-10',
    auth: { uid: 'op1', email: 'op1@example.com', email_verified: true },
    payload: { entries: { '1|4532': 999 } },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Non-admin creating due entry',
    operation: 'create',
    path: '/fleets/main/dueEntries/due1',
    auth: { uid: 'op1', email: 'op1@example.com', email_verified: true },
    payload: { id: 'due1', fleetId: 'main', driver: 'SONJOY', du: 500, re: 0, ok: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned write to nonexistent fleet',
    operation: 'create',
    path: '/fleets/ghost/maintenance/mt1',
    auth: { uid: 'op1', email: 'op1@example.com', email_verified: true },
    payload: { id: 'mt1', fleetId: 'ghost', v: '4532' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Non-admin listing workspace members PII',
    operation: 'list',
    path: '/fleets/main/members',
    auth: { uid: 'op1', email: 'op1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client-side timestamp forgery',
    operation: 'create',
    path: '/fleets/main/maintenance/mt2',
    auth: { uid: 'op1', email: 'op1@example.com', email_verified: true },
    payload: { id: 'mt2', fleetId: 'main', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Viewer deletion of mParivahan vehicle document',
    operation: 'delete',
    path: '/fleets/main/vehicleDocs/WB16BG9234',
    auth: { uid: 'viewer1', email: 'viewer1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Invalid/oversized document ID poisoning',
    operation: 'create',
    path: `/fleets/main/vehicleDocs/${'X'.repeat(200)}`,
    auth: { uid: 'op1', email: 'op1@example.com', email_verified: true },
    payload: { plateKey: 'X'.repeat(200) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Non-member listing due entries',
    operation: 'list',
    path: '/fleets/main/dueEntries',
    auth: { uid: 'outsider', email: 'outsider@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Viewer creating income notification or spoofing actorUid',
    operation: 'create',
    path: '/fleets/main/notifications/notif1',
    auth: { uid: 'viewer1', email: 'viewer1@example.com', email_verified: true },
    payload: {
      id: 'notif1',
      fleetId: 'main',
      kind: 'income',
      title: 'Income Added',
      body: 'Spoofed entry',
      actorUid: 'owner1',
      actorName: 'Owner',
    },
    expected: 'PERMISSION_DENIED',
  },
];
