import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  setPersistence,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function isEmbeddedFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

// Enable IndexedDB persistence so repeat app opens render cached data immediately.
// Inside cross-origin preview iframes, force HTTP long polling so WebChannel streaming
// does not stall for 10 seconds before falling back offline.
function createDb(): Firestore {
  const embedded = isEmbeddedFrame();
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        ...(embedded
          ? { experimentalForceLongPolling: true }
          : { experimentalAutoDetectLongPolling: true }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

// CRITICAL: Always pass the named firestoreDatabaseId from firebase-applet-config.json
export const db = createDb();
export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.warn('[Auth] Failed to set browserLocalPersistence:', err);
  });
}
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');

export type AuthMethod = 'google' | 'apple' | 'phone';

export const FLEET_ID = 'main';
export const ADMIN_EMAIL = 'dhrubojyoti.sen2003@gmail.com';

// Dedicated provider for Owner-only Google Sheets permanent income backup
export const SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

export const sheetsProvider = new GoogleAuthProvider();
SHEETS_SCOPES.forEach((scope) => sheetsProvider.addScope(scope));
sheetsProvider.setCustomParameters({
  prompt: 'consent',
  login_hint: ADMIN_EMAIL,
});

export function isVerifiedAccount(user: User | null | undefined): boolean {
  if (!user) return false;
  return Boolean(user.emailVerified || (user.phoneNumber && user.phoneNumber.trim().length >= 8));
}

export function getAuthMethod(user: User | null | undefined): AuthMethod {
  if (!user) return 'google';
  const ids = user.providerData?.map((p) => p.providerId) || [];
  if (ids.includes('apple.com')) return 'apple';
  if (ids.includes('phone') || (user.phoneNumber && !user.email)) return 'phone';
  return 'google';
}

export function isVerifiedAdminUser(user: User | null | undefined): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.toLowerCase() === ADMIN_EMAIL;
}

export async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      typeof navigator !== 'undefined' &&
      navigator.onLine !== false &&
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.warn('Firestore connection check deferred: client is temporarily offline.');
    }
  }
}

if (typeof window !== 'undefined') {
  let didProbeConnection = false;
  const unsubProbe = onAuthStateChanged(auth, (u) => {
    if (!u || didProbeConnection) return;
    didProbeConnection = true;
    unsubProbe();
    void testConnection();
  });
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
