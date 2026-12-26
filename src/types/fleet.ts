export type PageView = 'home' | 'vehicle' | 'quick' | 'inc' | 'rev' | 'mt' | 'due' | 'docs' | 'tracking' | 'users' | 'admin';

export type UserRole = 'viewer' | 'manager' | 'owner';

export type ActivityCategory = 'entry' | 'doc' | 'visit' | 'auth' | 'admin';

export type FleetNotificationKind = 'income' | 'due' | 'maintenance' | 'docs' | 'vehicle' | 'admin';

export interface FleetNotificationRecord {
  id: string;
  fleetId: string;
  kind: FleetNotificationKind;
  title: string;
  body: string;
  actorUid: string;
  actorName: string;
  vehicle?: string;
  amount?: number;
  dateStr?: string;
  createdAt: number | null;
}

export interface MemberActivityRecord {
  id: string;
  uid: string;
  category: ActivityCategory;
  action: string;
  detail?: string;
  createdAt: number | null;
}

export type AccountApprovalStatus = 'pending' | 'approved' | 'blocked';

export interface ViewerBannerConfig {
  showNotifications?: boolean;
  showDaysDriven?: boolean;
  showLeaveCount?: boolean;
  showLeaveDates?: boolean;
  showDueAmount?: boolean;
  customMessage?: string;
}

export interface FleetMemberRecord {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  authMethod?: 'google' | 'apple' | 'phone';
  onboardingCompleted?: boolean;
  approvalStatus?: AccountApprovalStatus;
  approvalRequestedAtMs?: number;
  role: UserRole;
  adminPanelAllowed?: boolean;
  assignedVehicle?: string;
  bannerConfig?: ViewerBannerConfig;
  joinedAt: number | null;
  lastActiveAt: number | null;
  lastAction: string;
}

export interface Vehicle {
  n: string; // Vehicle identifier (e.g. last 4 digits or name)
  e: number; // Expected fixed daily amount (Rs)
  active?: boolean; // Controlled from Admin Panel (defaults to true)
  linkedGmail?: string; // Reference Gmail account holding tracker (e.g. JioTag)
  trackingUrl?: string; // Direct Google Find Hub / Google Maps device URL
}

export type VehicleDayStatus = 'full' | 'half' | 'leave' | 'extra';

export interface VehicleLogRecord {
  vehicleKey: string; // Matches Vehicle.n (e.g. '8087')
  plateNumber?: string; // Full plate number (e.g. 'WB 25 A 8087')
  ownerName?: string; // Vehicle owner name
  currentDriver?: string; // Current assigned driver name
  dayStatuses?: Record<string, Record<string, VehicleDayStatus>>; // YYYY-MM -> ("day" -> status)
}

export interface MaintenanceEntry {
  id?: string; // Firestore document ID
  v: string; // Vehicle
  d: string; // Date YYYY-MM-DD
  p: number; // Past KM
  c: number; // Current KM
  b: string; // Oil Brand
  l: number; // Next change limit (KM)
  lm?: number; // Next change limit (Months, default 2)
  g: string; // Garage
  k: number; // Cost (Rs)
  y: 'Yes' | 'No'; // Oil changed?
  ph: string; // Odometer photo data URL or empty
}

export interface DueEntry {
  id?: string; // Firestore document ID
  d: string; // Date YYYY-MM-DD
  du: number; // Due amount
  re: number; // Recovery amount
  r: string; // Remarks
  ok?: boolean; // Admin approved
}

export interface QuickEntryConfig {
  v: string[]; // Quick vehicle/driver options
  a: number[]; // Preset amount options
}

export interface AppSettings {
  theme: 'dark' | 'light';
  fs: number;
}

export interface VehicleDocumentItem {
  id: string;
  docType: string; // e.g. 'Fitness', 'Tax', 'Insurance', 'PUCC', 'Permit'
  validUpto: string; // 'YYYY-MM-DD' or 'LTT'
  rawText?: string;
}

export interface VehicleDocRecord {
  vehicle: string;
  detectedNumber?: string;
  rcStatus?: string;
  vehicleClass?: string;
  fuelType?: string;
  vehicleAge?: string;
  registrationDate?: string;
  updatedAt: string; // YYYY-MM-DD
  screenshot?: string; // Legacy inline preview (empty when stored in lazy vehicleDocImages vault)
  hasImage?: boolean; // True when a full photo is stored separately and loaded only on tap
  imageByteSize?: number; // Exact stored byte size of the separate photo
  items: VehicleDocumentItem[];
}

export interface AppState {
  target: number;
  targetHistory?: Record<string, number>;
  veh: Vehicle[];
  inc: Record<string, Record<string, number>>; // YYYY-MM -> ("day|vehicle" -> amount)
  mt: MaintenanceEntry[];
  dr: Record<string, DueEntry[]>;
  docs?: Record<string, VehicleDocRecord>;
  qf?: QuickEntryConfig;
  impd?: Record<string, number>;
  imp?: number;
  set: AppSettings;
}

export type BackupTrigger = 'manual' | 'auto_2am' | 'catchup' | 'pre_restore' | 'pre_reset';

export type BackupSource = 'cloud' | 'local';

export interface BackupSummaryCounts {
  vehicles: number;
  incomeMonths: number;
  maintenance: number;
  dueEntries: number;
  docs: number;
  totalIncome: number;
}

export interface FleetBackupSnapshot {
  id: string;
  version: number;
  label: string;
  trigger: BackupTrigger;
  source: BackupSource;
  scheduleSlot: string;
  createdAtMs: number;
  createdBy: string;
  createdByName: string;
  summary: BackupSummaryCounts;
  data: AppState;
}

export interface FleetBackupMeta {
  autoBackup2Am: boolean;
  lastBackupAt: number | null;
  lastBackupTrigger: BackupTrigger | null;
  lastBackupSlot: string;
  lastBackupBy: string;
  fleetUpdatedAt: number | null;
}

export interface PendingIncomeSubmission {
  id: string;
  fleetId: string;
  ym: string;
  day: number;
  vehicle: string;
  amount: number;
  source: 'Quick Entry' | 'Income';
  submittedBy: string;
  submittedByName: string;
  submittedRole: 'manager' | 'owner';
  submittedOffline: boolean;
  status: 'pending' | 'approved' | 'rejected';
  createdAtMs: number;
  reviewedBy?: string;
}

export type PendingAdminActionType =
  | 'update_target'
  | 'delete_target_milestone'
  | 'onboard_vehicle'
  | 'exchange_vehicle'
  | 'save_vehicle_tracking'
  | 'toggle_vehicle_active'
  | 'delete_vehicle'
  | 'set_income_cell'
  | 'clear_income_month'
  | 'add_maintenance'
  | 'update_maintenance'
  | 'delete_maintenance'
  | 'add_due_entry'
  | 'update_due_entry'
  | 'approve_due_entry'
  | 'delete_due_entry'
  | 'add_driver'
  | 'rename_driver'
  | 'delete_driver'
  | 'delete_doc_record'
  | 'update_quick_entry';

export interface PendingAdminChange {
  id: string;
  fleetId: string;
  actionType: PendingAdminActionType;
  summary: string;
  payload: Record<string, unknown>;
  submittedBy: string;
  submittedByName: string;
  submittedRole: 'manager' | 'owner';
  status: 'pending' | 'approved' | 'rejected';
  createdAtMs: number;
  reviewedBy?: string;
}

export type OfflineOutboxItem =
  | {
      id: string;
      kind: 'income';
      ym: string;
      day: number;
      vehicle: string;
      amount: number | null;
      source: 'Quick Entry' | 'Income';
      submittedBy: string;
      submittedByName: string;
      submittedRole: 'manager' | 'owner';
      createdAtMs: number;
    }
  | {
      id: string;
      kind: 'due';
      driver: string;
      entry: DueEntry;
      isAdminAtCreation: boolean;
      createdAtMs: number;
    }
  | {
      id: string;
      kind: 'maintenance';
      entry: MaintenanceEntry;
      createdAtMs: number;
    }
  | {
      id: string;
      kind: 'doc';
      vehicleKey: string;
      record: VehicleDocRecord;
      createdAtMs: number;
    };


