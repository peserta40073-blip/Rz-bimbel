import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatReadableError,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { clip } from '../lib/format';
import { isValidEmailFormat, normalizeEmail } from '../lib/services';
import {
  BOOTSTRAPPED_OWNER_EMAIL,
  type AllowedEmailEntry,
  type UserProfile,
} from '../types/models';

export type AccessDeniedReason = 'not_registered' | 'disabled' | 'unverified' | null;

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  connectionStatus: 'checking' | 'online' | 'offline';
  authError: string | null;
  accessDeniedReason: AccessDeniedReason;
  deniedEmail: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  clearAuthError: () => void;
  clearAccessDenied: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  authReady: false,
  connectionStatus: 'checking',
  authError: null,
  accessDeniedReason: null,
  deniedEmail: null,
  signInWithGoogle: async () => {},
  signInWithEmail: async () => {},
  requestPasswordReset: async () => '',
  clearAuthError: () => {},
  clearAccessDenied: () => {},
  signOut: async () => {},
});

function formatAuthCodeError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Metode masuk Email/Password belum diaktifkan di Firebase Authentication Console. Gunakan "Masuk dengan Google" atau minta Owner mengaktifkannya di Console.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Email atau kata sandi tidak sesuai. Silakan periksa kembali atau gunakan "Lupa kata sandi?".';
    case 'auth/user-not-found':
      return 'Akun email ini belum terdaftar pada metode kata sandi. Coba "Masuk dengan Google" atau hubungi Owner RZ Bimbel.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/user-disabled':
      return 'Akun ini telah dinonaktifkan. Hubungi Owner RZ Bimbel.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi.';
    case 'auth/popup-closed-by-user':
      return 'Jendela masuk Google ditutup sebelum selesai.';
    default:
      return formatReadableError(error);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'checking' | 'online' | 'offline'>(
    'checking'
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [accessDeniedReason, setAccessDeniedReason] = useState<AccessDeniedReason>(null);
  const [deniedEmail, setDeniedEmail] = useState<string | null>(null);

  // Ref keeps the denial screen visible even after automatic fbSignOut() triggers onAuthStateChanged(null).
  const pendingDenialRef = useRef<{ reason: AccessDeniedReason; email: string | null } | null>(null);

  useEffect(() => {
    let active = true;
    testConnection().then((status) => {
      if (active) setConnectionStatus(status === 'offline' ? 'offline' : 'online');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubAllowlist: (() => void) | null = null;

    const cleanupListeners = () => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubAllowlist) {
        unsubAllowlist();
        unsubAllowlist = null;
      }
    };

    const denyAndSignOut = async (reason: Exclude<AccessDeniedReason, null>, email: string | null) => {
      cleanupListeners();
      pendingDenialRef.current = { reason, email };
      setAccessDeniedReason(reason);
      setDeniedEmail(email);
      setUser(null);
      setProfile(null);
      setAuthReady(true);
      try {
        await fbSignOut(auth);
      } catch {
        // Ignore signOut race errors
      }
    };

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      cleanupListeners();
      setAuthError(null);

      if (!fbUser) {
        setUser(null);
        setProfile(null);
        if (pendingDenialRef.current) {
          setAccessDeniedReason(pendingDenialRef.current.reason);
          setDeniedEmail(pendingDenialRef.current.email);
        }
        setAuthReady(true);
        return;
      }

      const emailLower = normalizeEmail(fbUser.email || '');

      // Clear any previous denial banner once a valid login attempt starts checking
      pendingDenialRef.current = null;
      setAccessDeniedReason(null);
      setDeniedEmail(null);

      if (!emailLower || !fbUser.emailVerified) {
        await denyAndSignOut('unverified', emailLower || null);
        return;
      }

      const userRef = doc(db, 'users', fbUser.uid);
      const isPrimaryOwnerAccount = emailLower === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();

      try {
        if (isPrimaryOwnerAccount) {
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: fbUser.uid,
              email: emailLower,
              displayName: clip(fbUser.displayName || 'Owner RZ Bimbel', 120),
              ...(fbUser.photoURL ? { photoURL: clip(fbUser.photoURL, 500) } : {}),
              role: 'owner',
              status: 'aktif',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const existing = snap.data() as Partial<UserProfile>;
            if (existing.role !== 'owner' || existing.status !== 'aktif') {
              await updateDoc(userRef, {
                role: 'owner',
                status: 'aktif',
                updatedAt: serverTimestamp(),
              });
            }
          }

          setUser(fbUser);
          unsubProfile = onSnapshot(
            userRef,
            (docSnap) => {
              if (docSnap.exists()) {
                setProfile({
                  id: docSnap.id,
                  ...(docSnap.data() as Omit<UserProfile, 'id'>),
                });
              } else {
                setProfile(null);
              }
              setAuthReady(true);
            },
            (error) => {
              handleFirestoreError(error, OperationType.GET, `users/${fbUser.uid}`);
            }
          );
          return;
        }

        // Non-owner MUST be pre-registered and active in allowed_emails/{emailLower}
        if (!isValidEmailFormat(emailLower)) {
          await denyAndSignOut('not_registered', emailLower);
          return;
        }

        const allowRef = doc(db, 'allowed_emails', emailLower);
        const allowSnap = await getDoc(allowRef);
        if (!allowSnap.exists()) {
          await denyAndSignOut('not_registered', emailLower);
          return;
        }

        const allowData = allowSnap.data() as Omit<AllowedEmailEntry, 'id'>;
        if (allowData.status !== 'aktif') {
          await denyAndSignOut('disabled', emailLower);
          return;
        }

        // Claim linkedUid so Owner sees account is connected and can manage/reset it
        if (allowData.linkedUid !== fbUser.uid) {
          await updateDoc(allowRef, {
            linkedUid: fbUser.uid,
            updatedAt: serverTimestamp(),
          });
        }

        const userSnap = await getDoc(userRef);
        if (!userSnap.exists()) {
          await setDoc(userRef, {
            uid: fbUser.uid,
            email: emailLower,
            displayName: clip(
              fbUser.displayName || allowData.displayName || emailLower.split('@')[0],
              120
            ),
            ...(fbUser.photoURL ? { photoURL: clip(fbUser.photoURL, 500) } : {}),
            ...(allowData.phone ? { phone: clip(allowData.phone, 32) } : {}),
            role: allowData.role,
            status: 'aktif',
            ...(allowData.role === 'guru' && allowData.linkedTeacherId
              ? { teacherId: clip(allowData.linkedTeacherId, 128) }
              : {}),
            ...(allowData.role === 'orang_tua' && allowData.linkedParentId
              ? { parentId: clip(allowData.linkedParentId, 128) }
              : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const existing = userSnap.data() as Partial<UserProfile>;
          if (existing.role !== allowData.role || existing.status !== allowData.status) {
            await updateDoc(userRef, {
              role: allowData.role,
              status: allowData.status,
              updatedAt: serverTimestamp(),
            });
          }
        }

        setUser(fbUser);

        // Live listener on allowlist entry: immediately revokes session if Owner disables/deletes email
        unsubAllowlist = onSnapshot(
          allowRef,
          (liveAllowSnap) => {
            if (!liveAllowSnap.exists()) {
              void denyAndSignOut('not_registered', emailLower);
              return;
            }
            const live = liveAllowSnap.data() as Omit<AllowedEmailEntry, 'id'>;
            if (live.status !== 'aktif') {
              void denyAndSignOut('disabled', emailLower);
            }
          },
          () => {
            void denyAndSignOut('not_registered', emailLower);
          }
        );

        unsubProfile = onSnapshot(
          userRef,
          (docSnap) => {
            if (docSnap.exists()) {
              const p = {
                id: docSnap.id,
                ...(docSnap.data() as Omit<UserProfile, 'id'>),
              };
              if (p.status !== 'aktif') {
                void denyAndSignOut('disabled', emailLower);
                return;
              }
              setProfile(p);
            } else {
              void denyAndSignOut('not_registered', emailLower);
              return;
            }
            setAuthReady(true);
          },
          (error) => {
            handleFirestoreError(error, OperationType.GET, `users/${fbUser.uid}`);
          }
        );
      } catch (error) {
        const msg = formatReadableError(error);
        if (msg.includes('Akses ditolak') || msg.includes('Izin tidak cukup')) {
          await denyAndSignOut('not_registered', emailLower);
        } else {
          setAuthError(msg);
          setAuthReady(true);
        }
      }
    });

    return () => {
      unsubAuth();
      cleanupListeners();
    };
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    pendingDenialRef.current = null;
    setAccessDeniedReason(null);
    setDeniedEmail(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(formatAuthCodeError(error));
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    pendingDenialRef.current = null;
    setAccessDeniedReason(null);
    setDeniedEmail(null);
    const emailLower = normalizeEmail(email);
    if (!isValidEmailFormat(emailLower)) {
      setAuthError('Masukkan alamat email yang valid.');
      return;
    }
    if (!password) {
      setAuthError('Masukkan kata sandi Anda.');
      return;
    }
    try {
      await signInWithEmailAndPassword(auth, emailLower, password);
    } catch (error) {
      setAuthError(formatAuthCodeError(error));
    }
  };

  const requestPasswordReset = async (email: string): Promise<string> => {
    const emailLower = normalizeEmail(email);
    if (!isValidEmailFormat(emailLower)) {
      throw new Error('Masukkan alamat email yang valid terlebih dahulu.');
    }
    try {
      await sendPasswordResetEmail(auth, emailLower);
      return `Tautan pengaturan ulang kata sandi telah dikirim ke ${emailLower} (bila terdaftar dengan kata sandi di Firebase Auth).`;
    } catch (error) {
      throw new Error(formatAuthCodeError(error));
    }
  };

  const clearAuthError = () => setAuthError(null);

  const clearAccessDenied = () => {
    pendingDenialRef.current = null;
    setAccessDeniedReason(null);
    setDeniedEmail(null);
    setAuthError(null);
  };

  const signOut = async () => {
    setAuthError(null);
    pendingDenialRef.current = null;
    setAccessDeniedReason(null);
    setDeniedEmail(null);
    await fbSignOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        connectionStatus,
        authError,
        accessDeniedReason,
        deniedEmail,
        signInWithGoogle,
        signInWithEmail,
        requestPasswordReset,
        clearAuthError,
        clearAccessDenied,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
