import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import defaultConfig from '../../firebase-applet-config.json';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || defaultConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || defaultConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || defaultConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || defaultConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || defaultConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || defaultConfig.appId,
  firestoreDatabaseId:
    import.meta.env.VITE_FIREBASE_DATABASE_ID || defaultConfig.firestoreDatabaseId,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.firestoreDatabaseId &&
    firebaseConfig.projectId !== 'remixed-project-id'
);

const app = initializeApp(firebaseConfig);

// CRITICAL: Explicit firestoreDatabaseId required for Enterprise/named database
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

export function formatReadableError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded')) {
    return 'Kuota harian Firestore tercapai. Kuota akan direset pada tengah malam waktu Pasifik.';
  }
  if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
    return 'Akses ditolak oleh aturan keamanan Firebase (Security Rules). Pastikan peran akun Anda memiliki izin untuk tindakan ini.';
  }
  try {
    const parsed = JSON.parse(raw) as FirestoreErrorInfo;
    if (parsed.error) {
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return `Izin tidak cukup untuk operasi ${parsed.operationType} pada koleksi ${parsed.path || '-'}.`;
      }
      if (parsed.error.includes('Quota exceeded')) {
        return 'Kuota harian Firestore tercapai. Silakan coba lagi setelah reset harian.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return raw;
}

export async function testConnection(): Promise<'online' | 'offline' | 'error'> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return 'online';
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return 'offline';
    }
    // Permission denied means server responded properly and rules are active
    return 'online';
  }
}

export interface StorageUploadResult {
  url: string;
  path: string;
  fileName: string;
  fileSize: number;
  fileType: string;
}

export async function uploadFileToStorage(
  folder: 'students' | 'materials' | 'payments',
  entityId: string,
  file: File
): Promise<StorageUploadResult> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  const storagePath = `${folder}/${entityId}/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, storagePath);
  const snapshot = await uploadBytes(storageRef, file, {
    contentType: file.type || 'application/octet-stream',
  });
  const url = await getDownloadURL(snapshot.ref);
  return {
    url,
    path: storagePath,
    fileName: file.name.slice(0, 200),
    fileSize: file.size,
    fileType: (file.type || 'application/octet-stream').slice(0, 100),
  };
}

export const firebaseConsoleLinks = {
  overview: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/overview`,
  firestore: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data`,
  auth: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`,
  storage: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/storage`,
  messaging: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/settings/cloudmessaging`,
};

export function createSafeId(prefix?: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  const raw = prefix ? `${prefix}_${rand}` : rand;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}
