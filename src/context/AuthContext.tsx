import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  testConnection,
} from '../lib/firebase';
import type { OrganizerRecord, OrganizerStatus, Profile } from '../lib/types';

export type VerifiedRole = 'super_admin' | 'organizer' | 'player';

interface RegisterPayload {
  fullName: string;
  username: string;
  email: string;
  phone: string;
  password: string;
  freeFireUid: string;
}

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  authReady: boolean;
  isAdmin: boolean;
  isOrganizer: boolean;
  organizerStatus: OrganizerStatus | null;
  role: VerifiedRole;
  signInWithGoogle: (
    expectedRole?: 'player' | 'admin',
  ) => Promise<{ profile: Profile; isAdmin: boolean; isOrganizer: boolean; role: VerifiedRole }>;
  signInWithEmail: (
    email: string,
    password: string,
  ) => Promise<{ profile: Profile; isAdmin: boolean; isOrganizer: boolean; role: VerifiedRole }>;
  registerPlayer: (payload: RegisterPayload) => Promise<Profile>;
  resetPassword: (email: string) => Promise<void>;
  changePassword: (newPassword: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateOwnProfile: (
    patch: Partial<
      Pick<Profile, 'fullName' | 'username' | 'phone' | 'freeFireUid' | 'avatarUrl' | 'teamId'>
    >,
  ) => Promise<void>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function friendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not enabled yet in Firebase Console. Use Continue with Google, or enable Email/Password under Authentication → Sign-in method in Firebase Console.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid email or password. Please check your credentials and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Sign-in window was closed before completing authentication.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/requires-recent-login') {
    return 'Please sign out and sign back in before changing your password.';
  }
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

async function checkIsAdminUser(firebaseUser: User): Promise<boolean> {
  if (
    firebaseUser.email &&
    firebaseUser.emailVerified === true &&
    firebaseUser.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return true;
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

async function checkOrganizerRecord(firebaseUser: User): Promise<OrganizerStatus | null> {
  try {
    const orgSnap = await getDoc(doc(db, 'organizers', firebaseUser.uid));
    if (!orgSnap.exists()) return null;
    const data = orgSnap.data() as OrganizerRecord;
    return data.status || null;
  } catch {
    return null;
  }
}

function resolveRole(adminFlag: boolean, orgStatus: OrganizerStatus | null): VerifiedRole {
  if (adminFlag) return 'super_admin';
  if (orgStatus === 'active') return 'organizer';
  return 'player';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [organizerStatus, setOrganizerStatus] = useState<OrganizerStatus | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const isOrganizer = organizerStatus === 'active';
  const role: VerifiedRole = resolveRole(isAdmin, organizerStatus);

  const loadOrCreateProfile = useCallback(
    async (
      firebaseUser: User,
      extra?: Partial<RegisterPayload>,
    ): Promise<{ profile: Profile; isAdmin: boolean; isOrganizer: boolean; role: VerifiedRole }> => {
      const [adminFlag, orgStatus] = await Promise.all([
        checkIsAdminUser(firebaseUser),
        checkOrganizerRecord(firebaseUser),
      ]);
      const orgFlag = orgStatus === 'active';
      const verifiedRole = resolveRole(adminFlag, orgStatus);
      const profileRef = doc(db, 'profiles', firebaseUser.uid);

      try {
        const snap = await getDoc(profileRef);
        if (snap.exists()) {
          const existing = snap.data() as Profile;
          setProfile(existing);
          setIsAdmin(adminFlag);
          setOrganizerStatus(orgStatus);
          return { profile: existing, isAdmin: adminFlag, isOrganizer: orgFlag, role: verifiedRole };
        }
      } catch (error) {
        console.warn('Profile read warning:', error);
      }

      const now = new Date().toISOString();
      const derivedUsername =
        (
          extra?.username ||
          firebaseUser.displayName?.replace(/\s+/g, '_').toLowerCase() ||
          firebaseUser.email?.split('@')[0] ||
          'player'
        )
          .replace(/[^a-zA-Z0-9_\-]/g, '')
          .slice(0, 32) || 'player';

      // Every newly registered account automatically receives the 'player' role unless verified Super Admin.
      const newProfile: Profile = {
        uid: firebaseUser.uid,
        username: derivedUsername.length >= 2 ? derivedUsername : `p_${derivedUsername}`,
        fullName: (extra?.fullName || firebaseUser.displayName || derivedUsername).slice(0, 80),
        email: (firebaseUser.email || '').slice(0, 160),
        phone: (extra?.phone || '').slice(0, 24),
        role: adminFlag ? 'super_admin' : 'player',
        freeFireUid: (extra?.freeFireUid || '').slice(0, 24),
        avatarUrl: (firebaseUser.photoURL || '').slice(0, 500),
        totalKills: 0,
        totalBooyahs: 0,
        totalMatches: 0,
        totalPoints: 0,
        createdAt: now,
        updatedAt: now,
      };

      try {
        await setDoc(profileRef, newProfile);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `profiles/${firebaseUser.uid}`);
      }

      setProfile(newProfile);
      setIsAdmin(adminFlag);
      setOrganizerStatus(orgStatus);
      return { profile: newProfile, isAdmin: adminFlag, isOrganizer: orgFlag, role: verifiedRole };
    },
    [],
  );

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const [adminFlag, orgStatus] = await Promise.all([
            checkIsAdminUser(firebaseUser),
            checkOrganizerRecord(firebaseUser),
          ]);
          setIsAdmin(adminFlag);
          setOrganizerStatus(orgStatus);
          const snap = await getDoc(doc(db, 'profiles', firebaseUser.uid));
          if (snap.exists()) {
            setProfile(snap.data() as Profile);
          } else {
            await loadOrCreateProfile(firebaseUser);
          }
        } catch (err) {
          console.error('Auth hydration error:', err);
        }
      } else {
        setProfile(null);
        setIsAdmin(false);
        setOrganizerStatus(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadOrCreateProfile]);

  const signInWithGoogle = useCallback(
    async (expectedRole?: 'player' | 'admin') => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        const result = await signInWithPopup(auth, provider);
        const loaded = await loadOrCreateProfile(result.user);
        if (expectedRole === 'admin' && !loaded.isAdmin) {
          await signOut(auth);
          setUser(null);
          setProfile(null);
          setIsAdmin(false);
          setOrganizerStatus(null);
          throw new Error(
            'Access denied. This Google account is not authorized as a GH LEAGUES Super Admin.',
          );
        }
        return loaded;
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('Access denied.')) throw err;
        throw new Error(friendlyAuthError(err));
      }
    },
    [loadOrCreateProfile],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        return await loadOrCreateProfile(cred.user);
      } catch (err) {
        throw new Error(friendlyAuthError(err));
      }
    },
    [loadOrCreateProfile],
  );

  const registerPlayer = useCallback(
    async (payload: RegisterPayload) => {
      try {
        const cred = await createUserWithEmailAndPassword(
          auth,
          payload.email.trim(),
          payload.password,
        );
        await updateProfile(cred.user, { displayName: payload.fullName.trim() });
        const loaded = await loadOrCreateProfile(cred.user, payload);
        return loaded.profile;
      } catch (err) {
        throw new Error(friendlyAuthError(err));
      }
    },
    [loadOrCreateProfile],
  );

  const resetPassword = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const changePassword = useCallback(async (newPassword: string) => {
    if (!auth.currentUser) throw new Error('Not signed in.');
    try {
      await updatePassword(auth.currentUser, newPassword);
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const [snap, adminFlag, orgStatus] = await Promise.all([
      getDoc(doc(db, 'profiles', auth.currentUser.uid)),
      checkIsAdminUser(auth.currentUser),
      checkOrganizerRecord(auth.currentUser),
    ]);
    if (snap.exists()) setProfile(snap.data() as Profile);
    setIsAdmin(adminFlag);
    setOrganizerStatus(orgStatus);
  }, []);

  const updateOwnProfile = useCallback(
    async (
      patch: Partial<
        Pick<Profile, 'fullName' | 'username' | 'phone' | 'freeFireUid' | 'avatarUrl' | 'teamId'>
      >,
    ) => {
      if (!auth.currentUser) throw new Error('Authentication required.');
      const path = `profiles/${auth.currentUser.uid}`;
      const cleaned: Record<string, string> = {
        updatedAt: new Date().toISOString(),
      };
      if (patch.fullName !== undefined) cleaned.fullName = patch.fullName.trim().slice(0, 80);
      if (patch.username !== undefined) cleaned.username = patch.username.trim().slice(0, 40);
      if (patch.phone !== undefined) cleaned.phone = patch.phone.trim().slice(0, 24);
      if (patch.freeFireUid !== undefined)
        cleaned.freeFireUid = patch.freeFireUid.trim().slice(0, 24);
      if (patch.avatarUrl !== undefined) cleaned.avatarUrl = patch.avatarUrl.trim().slice(0, 500);
      if (patch.teamId !== undefined) cleaned.teamId = patch.teamId.trim().slice(0, 128);

      try {
        await updateDoc(doc(db, 'profiles', auth.currentUser.uid), cleaned);
        setProfile((prev) => (prev ? { ...prev, ...cleaned } : prev));
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    await signOut(auth);
    setUser(null);
    setProfile(null);
    setIsAdmin(false);
    setOrganizerStatus(null);
  }, []);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        isAdmin,
        isOrganizer,
        organizerStatus,
        role,
        signInWithGoogle,
        signInWithEmail,
        registerPlayer,
        resetPassword,
        changePassword,
        refreshProfile,
        updateOwnProfile,
        logout,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
