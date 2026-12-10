import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import type { UserProfile } from '@lost-found/shared';
import { api } from '../lib/api';
import { auth, isFirebaseWebConfigured } from '../lib/firebase';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  unreadNotifications: number;
  refreshUnreadCount: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  firebaseConfigured: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    if (!auth?.currentUser) {
      setUnreadNotifications(0);
      return;
    }
    try {
      const data = await api.listNotifications();
      setUnreadNotifications(data.unreadCount);
    } catch {
      // Keep current count if backend unavailable
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth?.currentUser) {
      setProfile(null);
      return;
    }
    try {
      const res = await api.getMe();
      setProfile(res.user);
    } catch {
      setProfile({
        uid: auth.currentUser.uid,
        email: auth.currentUser.email || '',
        displayName: auth.currentUser.displayName || 'User',
        role: 'user',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  }, []);

  useEffect(() => {
    if (!auth || !isFirebaseWebConfigured) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await Promise.all([refreshProfile(), refreshUnreadCount()]);
      } else {
        setProfile(null);
        setUnreadNotifications(0);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [refreshProfile, refreshUnreadCount]);

  const login = async (email: string, password: string) => {
    if (!auth) {
      throw new Error('Firebase Web Authentication is not configured.');
    }
    await signInWithEmailAndPassword(auth, email, password);
    await Promise.all([refreshProfile(), refreshUnreadCount()]);
  };

  const register = async (email: string, password: string, displayName: string) => {
    if (!auth) {
      throw new Error('Firebase Web Authentication is not configured.');
    }
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName });
    await cred.user.getIdToken(true);
    try {
      await api.updateProfile(displayName);
    } catch {
      // Fallback to token sync if backend is temporarily unreachable
    }
    await Promise.all([refreshProfile(), refreshUnreadCount()]);
  };

  const logout = async () => {
    if (!auth) return;
    await signOut(auth);
    setProfile(null);
    setUnreadNotifications(0);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        unreadNotifications,
        refreshUnreadCount,
        refreshProfile,
        login,
        register,
        logout,
        firebaseConfigured: isFirebaseWebConfigured,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
