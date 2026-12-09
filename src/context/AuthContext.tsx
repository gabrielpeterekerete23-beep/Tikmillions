import React, { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
  testConnection
} from '../lib/firebase/client';
import {
  MarketplaceUser,
  UserPrivateProfile,
  MarketplaceNotification
} from '../types/marketplace';
import {
  syncUserProfileOnLogin,
  fetchUserWishlistIds,
  fetchUserNotifications,
  mergeCartWithFirestore
} from '../services/marketplaceService';
import { useCartStore } from '../store/useCartStore';

interface AuthContextValue {
  authReady: boolean;
  firebaseConnected: boolean;
  firebaseUser: FirebaseUser | null;
  profile: MarketplaceUser | null;
  privateProfile: UserPrivateProfile | null;
  isAdmin: boolean;
  notifications: MarketplaceNotification[];
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  refreshUserState: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseConnected, setFirebaseConnected] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<MarketplaceUser | null>(null);
  const [privateProfile, setPrivateProfile] = useState<UserPrivateProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [notifications, setNotifications] = useState<MarketplaceNotification[]>([]);

  const hydrateAccountData = useCallback(async (fbUser: FirebaseUser) => {
    try {
      const synced = await syncUserProfileOnLogin({
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        photoURL: fbUser.photoURL,
        emailVerified: fbUser.emailVerified
      });
      setProfile(synced.user);
      setPrivateProfile(synced.privateProfile);
      setIsAdmin(synced.isAdminUser);

      const [wishlist, notifs] = await Promise.all([
        fetchUserWishlistIds(fbUser.uid).catch(() => []),
        fetchUserNotifications(fbUser.uid).catch(() => [])
      ]);
      useCartStore.getState().setWishlistIds(wishlist);
      setNotifications(notifs);

      const localCart = useCartStore.getState().items;
      if (localCart.length > 0 && fbUser.emailVerified) {
        await mergeCartWithFirestore(fbUser.uid, localCart);
      }
    } catch (err) {
      console.error('Error hydrating user profile:', err);
    }
  }, []);

  useEffect(() => {
    testConnection().then((ok) => setFirebaseConnected(ok));

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        await hydrateAccountData(fbUser);
      } else {
        setProfile(null);
        setPrivateProfile(null);
        setIsAdmin(false);
        setNotifications([]);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [hydrateAccountData]);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
  };

  const registerWithEmail = async (email: string, password: string, displayName: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Verification email best-effort
    }
    await syncUserProfileOnLogin({
      uid: cred.user.uid,
      email: cred.user.email,
      displayName,
      photoURL: cred.user.photoURL,
      emailVerified: cred.user.emailVerified
    });
  };

  const sendResetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const resendVerification = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  const refreshUserState = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      await hydrateAccountData(auth.currentUser);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseConnected,
        firebaseUser,
        profile,
        privateProfile,
        isAdmin,
        notifications,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendResetPassword,
        resendVerification,
        logout,
        refreshUserState
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
