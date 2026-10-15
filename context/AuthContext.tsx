import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInAnonymously,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { initializeAuthSafe, getDb } from '@/lib/firebase';
import { recordStartupError } from '@/lib/startupErrorReporter';
import {
  confirmOtp,
  isPhoneAuthAvailable,
  resetPhoneAuth,
  sendOtp,
  toE164,
  type ConfirmOtpResult,
} from '@/lib/phoneAuth';
import {
  registerForPushNotifications,
  saveFCMToken,
  removeFCMToken,
} from '@/lib/notifications';

export interface Address {
  id: string;
  label: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface UserProfile {
  name?: string;
  email?: string;
  phone?: string;
  company?: string;
  gstNumber?: string;
  /** Registered business address used on GST invoices (distinct from delivery addresses). */
  registeredAddress?: string;
  addresses?: Address[];
  /** Product ids the buyer has saved to their wishlist. */
  wishlist?: string[];
  role: 'customer' | 'admin';
}

/** Formats the "city, state – pincode" line, omitting separators for missing fields. */
export function formatAddressLine2(addr: Address): string {
  const cityState = [addr.city, addr.state].filter(Boolean).join(', ');
  return [cityState, addr.pincode].filter(Boolean).join(' – ');
}

/** Formats a saved address into the multi-line string used for delivery/order records. */
export function formatAddress(addr: Address): string {
  const secondLine = formatAddressLine2(addr);
  return secondLine ? `${addr.line1}\n${secondLine}` : addr.line1;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  /**
   * If an error occurred during auth initialization, it's stored here.
   * The app should show an error screen instead of continuing if initError is set.
   */
  initError: Error | null;
  isAdmin: boolean;
  /** True while the buyer is still on an anonymous (guest) session. */
  isGuest: boolean;
  /** False on native, where the JS SDK cannot run reCAPTCHA. See lib/phoneAuth.ts. */
  phoneAuthAvailable: boolean;
  /** Sends an OTP to a 10-digit number and resolves with the verificationId. */
  sendPhoneOtp: (tenDigitNumber: string) => Promise<string>;
  /**
   * Verifies the OTP, upgrading the guest account in place where possible, and
   * persists the number on the profile.
   */
  verifyPhoneOtp: (verificationId: string, code: string, tenDigitNumber: string) => Promise<ConfirmOtpResult>;
  updateProfile: (updates: Partial<Omit<UserProfile, 'role'>>) => Promise<void>;
  addAddress: (addr: Omit<Address, 'id' | 'isDefault'>) => Promise<void>;
  updateAddress: (id: string, addr: Omit<Address, 'id' | 'isDefault'>) => Promise<void>;
  deleteAddress: (id: string) => Promise<void>;
  setDefaultAddress: (id: string) => Promise<void>;
  /** The address to prefill on checkout: the default saved address, or the first one. */
  defaultAddress: Address | undefined;
  wishlist: string[];
  toggleWishlist: (productId: string) => Promise<void>;
  isWishlisted: (productId: string) => boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

const USERS_COLLECTION = 'users';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<Error | null>(null);

  // Initialize Firebase Auth on first mount
  // This must happen in useEffect to ensure it runs after component mounts
  useEffect(() => {
    let isMounted = true;

    (async () => {
      try {
        console.log('[AuthContext] Starting Firebase Auth initialization...');
        
        // Await Firebase Auth initialization (may throw if AsyncStorage not ready, etc.)
        const authInstance = await initializeAuthSafe();

        if (!isMounted) {
          console.log('[AuthContext] Component unmounted during auth init, skipping setup');
          return;
        }

        console.log('[AuthContext] Firebase Auth instance obtained successfully');

        // Set up the auth state listener
        const unsubscribeAuth = onAuthStateChanged(authInstance, async (firebaseUser) => {
          if (!isMounted) {
            console.log('[AuthContext] Auth state changed but component unmounted');
            return;
          }

          console.log('[AuthContext] Auth state changed:', firebaseUser?.uid ? 'User logged in' : 'No user');

          if (!firebaseUser) {
            // No session yet — sign in anonymously so every device has a stable,
            // real Firebase UID we can attach orders/profile data to.
            try {
              console.log('[AuthContext] Initiating anonymous sign-in...');
              await signInAnonymously(authInstance);
              console.log('[AuthContext] Anonymous sign-in successful, awaiting auth state callback...');
              // Note: the onAuthStateChanged callback will fire again automatically
              // after anonymous sign-in completes, with the new user. We don't set
              // anything here; the next callback iteration will handle it.
            } catch (err) {
              console.error('[auth] Anonymous sign-in failed:', err);
              recordStartupError(
                err instanceof Error ? err.message : 'Unknown error',
                'firebase',
                'Anonymous sign-in'
              );
              // Don't set initError here; anonymous sign-in failure isn't fatal yet
              // (may recover on next attempt)
              if (isMounted) setLoading(false);
            }
            return;
          }

          if (isMounted) {
            console.log('[AuthContext] Setting authenticated user:', firebaseUser.uid);
            setUser(firebaseUser);
          }
        });

        return () => {
          unsubscribeAuth();
        };
      } catch (err) {
        // Firebase Auth initialization failed
        const error = err instanceof Error ? err : new Error(String(err));

        console.error('[auth] Firebase Auth initialization failed:', error);
        recordStartupError(error.message, 'firebase', 'Auth initialization', error.stack);

        if (isMounted) {
          console.error('[AuthContext] Setting initError and stopping loader');
          setInitError(error);
          setLoading(false);
        }
      }
    })();

    return () => {
      isMounted = false;
    };
  }, []);

  // Live-sync the customer profile (addresses, wishlist, GST, etc.) from
  // Firestore so it stays consistent across devices/sessions for this UID,
  // creating the doc on first sign-in if it doesn't exist yet.
  useEffect(() => {
    if (!user) {
      setProfile(null);
      return;
    }

    let isMounted = true;
    const userRef = doc(getDb(), USERS_COLLECTION, user.uid);

    (async () => {
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists() && isMounted) {
          const newProfile: UserProfile = { role: 'customer' };
          await setDoc(userRef, { ...newProfile, createdAt: serverTimestamp() });
        }
      } catch (err) {
        console.error('[auth] Failed to initialize profile:', err);
        recordStartupError(
          err instanceof Error ? err.message : 'Unknown error',
          'firebase',
          'Profile initialization'
        );
      }
    })();

    const unsubscribeProfile = onSnapshot(userRef, (snap) => {
      if (isMounted) {
        if (snap.exists()) setProfile(snap.data() as UserProfile);
        setLoading(false);
      }
    }, (err) => {
      console.error('[auth] Failed to sync profile from Firestore:', err);
      recordStartupError(
        err instanceof Error ? err.message : 'Unknown error',
        'firebase',
        'Profile sync'
      );
      if (isMounted) setLoading(false);
    });

    return () => {
      isMounted = false;
      unsubscribeProfile();
    };
  }, [user]);

  const updateProfile = async (updates: Partial<Omit<UserProfile, 'role'>>) => {
    if (!user) return;
    const userRef = doc(getDb(), USERS_COLLECTION, user.uid);
    await setDoc(userRef, updates, { merge: true });
    setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
  };

  const sendPhoneOtp = async (tenDigitNumber: string) => {
    return sendOtp(toE164(tenDigitNumber));
  };

  const verifyPhoneOtp = async (
    verificationId: string,
    code: string,
    tenDigitNumber: string
  ): Promise<ConfirmOtpResult> => {
    console.log('[AuthContext] Starting verifyPhoneOtp');
    console.log('[AuthContext] verificationId length:', verificationId?.length);
    console.log('[AuthContext] code:', code);
    
    let result: ConfirmOtpResult;
    try {
      result = await confirmOtp(verificationId, code);
      console.log('[AuthContext] confirmOtp succeeded, preservedGuestData:', result.preservedGuestData);
    } catch (err) {
      console.error('[AuthContext] confirmOtp failed:', err);
      recordStartupError(
        err instanceof Error ? err.message : 'Unknown error',
        'firebase',
        'Phone OTP verification'
      );
      throw err;
    }

    // The challenge is single-use; drop it so a later verification starts fresh.
    resetPhoneAuth();
    console.log('[AuthContext] resetPhoneAuth called');

    // Write against auth.currentUser rather than the `user` state value: on the
    // fallback path confirmOtp swapped the account, and the onAuthStateChanged
    // listener has not re-rendered us yet, so `user` still holds the old UID.
    try {
      const { getAuthInstanceSync } = await import('@/lib/firebase');
      const authInstance = getAuthInstanceSync();
      const active = authInstance.currentUser;
      console.log('[AuthContext] Current user after confirmOtp:', active?.uid);
      
      if (active) {
        const userRef = doc(getDb(), USERS_COLLECTION, active.uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          // Only the phone number. `role` is deliberately left alone: when a phone
          // sign-in lands on an account that is already an admin, writing
          // role: 'customer' would demote it, and firestore.rules permits that
          // write through the isAdmin() branch rather than blocking it. `createdAt`
          // is left alone too so the original signup date survives re-verification.
          await setDoc(userRef, { phone: tenDigitNumber }, { merge: true });
          console.log('[AuthContext] Phone number saved to existing profile');
        } else {
          await setDoc(userRef, {
            phone: tenDigitNumber,
            role: 'customer',
            createdAt: serverTimestamp(),
          });
          console.log('[AuthContext] New profile created with phone number');
        }

        // Register for push notifications after successful phone verification
        try {
          const permissionResult = await registerForPushNotifications();
          if (permissionResult.granted) {
            await saveFCMToken();
          }
        } catch (err) {
          console.warn('[auth] Failed to setup push notifications:', err);
        }
      }
    } catch (err) {
      console.error('[AuthContext] Failed to save phone number to profile:', err);
      recordStartupError(
        err instanceof Error ? err.message : 'Unknown error',
        'firebase',
        'Phone profile save'
      );
      // Don't rethrow; the verification succeeded, just the profile save failed
    }

    console.log('[AuthContext] verifyPhoneOtp completed successfully');
    return result;
  };

  const saveAddresses = async (addresses: Address[]) => {
    if (!user) return;
    const userRef = doc(getDb(), USERS_COLLECTION, user.uid);
    await setDoc(userRef, { addresses }, { merge: true });
    setProfile((prev) => (prev ? { ...prev, addresses } : prev));
  };

  const addAddress = async (addr: Omit<Address, 'id' | 'isDefault'>) => {
    const current = profile?.addresses ?? [];
    const newAddr: Address = { ...addr, id: Date.now().toString(), isDefault: current.length === 0 };
    await saveAddresses([...current, newAddr]);
  };

  const updateAddress = async (id: string, addr: Omit<Address, 'id' | 'isDefault'>) => {
    const current = profile?.addresses ?? [];
    await saveAddresses(current.map((a) => (a.id === id ? { ...addr, id, isDefault: a.isDefault } : a)));
  };

  const deleteAddress = async (id: string) => {
    const current = profile?.addresses ?? [];
    const remaining = current.filter((a) => a.id !== id);
    // Promote another address to default if the deleted one was the default.
    const removedWasDefault = current.find((a) => a.id === id)?.isDefault;
    if (removedWasDefault && remaining.length > 0) remaining[0] = { ...remaining[0], isDefault: true };
    await saveAddresses(remaining);
  };

  const setDefaultAddress = async (id: string) => {
    const current = profile?.addresses ?? [];
    await saveAddresses(current.map((a) => ({ ...a, isDefault: a.id === id })));
  };

  const defaultAddress = profile?.addresses?.find((a) => a.isDefault) ?? profile?.addresses?.[0];

  const wishlist = profile?.wishlist ?? [];

  const toggleWishlist = async (productId: string) => {
    const current = profile?.wishlist ?? [];
    const next = current.includes(productId)
      ? current.filter((id) => id !== productId)
      : [...current, productId];
    await updateProfile({ wishlist: next });
  };

  const isWishlisted = (productId: string) => wishlist.includes(productId);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        initError,
        isAdmin: profile?.role === 'admin',
        isGuest: user?.isAnonymous ?? true,
        phoneAuthAvailable: isPhoneAuthAvailable(),
        sendPhoneOtp,
        verifyPhoneOtp,
        updateProfile,
        addAddress,
        updateAddress,
        deleteAddress,
        setDefaultAddress,
        defaultAddress,
        wishlist,
        toggleWishlist,
        isWishlisted,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
}
