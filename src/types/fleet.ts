export type PageView = 'home' | 'quick' | 'inc' | 'rev' | 'mt' | 'due' | 'docs' | 'tracking' | 'users' | 'admin';

export type UserRole = 'viewer' | 'manager' | 'owner';

export type ActivityCategory = 'entry' | 'doc' | 'visit' | 'auth' | 'admin';

export interface FleetNotificationRecord {
  id: string;
  fleetId: string;
  kind: 'income';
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

export interface FleetMemberRecord {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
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

export interface MaintenanceEntry {
  id?: string; // Firestore document ID
  v: string; // Vehicle
  d: string; // Date YYYY-MM-DD
  p: number; // Past KM
  c: number; // Current KM
  b: string; // Oil Brand
  l: number; // Next change limit (KM)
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
  screenshot?: string; // Lightweight compressed preview data URL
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
