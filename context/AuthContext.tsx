import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInAnonymously,
  signInWithCustomToken,
} from 'firebase/auth';
import auth from '@react-native-firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { initializeAuthSafe, getDb, getAuthInstanceSync } from '@/lib/firebase';
import { recordStartupError } from '@/lib/startupErrorReporter';
import {
  confirmOtp,
  consumeWebSdkBridgeFn,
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
import { Platform } from 'react-native';

export interface Address {
  id: string;
  label: string;
  /** House / Flat / Building Number (required). */
  buildingNumber: string;
  /** Street Address 1 (required). */
  streetAddress1: string;
  /** Street Address 2 (optional). */
  streetAddress2?: string;
  /** Area / Locality (required). */
  area: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
  /**
   * Legacy single-line street field for addresses saved before the structured
   * form was introduced. New addresses store the structured fields above; this
   * is kept only so old records keep rendering until they are re-saved.
   */
  line1?: string;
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

/** Formats the first line of an address from the structured fields, falling
 *  back to the legacy single-line `line1` for addresses saved before the
 *  structured form was introduced (keeps old records rendering correctly). */
export function formatAddressLine1(addr: Address): string {
  if (addr.buildingNumber || addr.streetAddress1 || addr.streetAddress2 || addr.area) {
    return [addr.buildingNumber, addr.streetAddress1, addr.streetAddress2, addr.area]
      .filter(Boolean)
      .join(', ');
  }
  return addr.line1 ?? '';
}

/** Formats the "city, state – pincode" line, omitting separators for missing fields. */
export function formatAddressLine2(addr: Address): string {
  const cityState = [addr.city, addr.state].filter(Boolean).join(', ');
  return [cityState, addr.pincode].filter(Boolean).join(' – ');
}

/** Formats a saved address into the multi-line string used for delivery/order records. */
export function formatAddress(addr: Address): string {
  const firstLine = formatAddressLine1(addr);
  const secondLine = formatAddressLine2(addr);
  return [firstLine, secondLine].filter(Boolean).join('\n');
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
    let unsubscribeAuth: (() => void) | undefined;
    let unsubscribeNativeAuth: (() => void) | undefined;

    (async () => {
      try {
        console.log('[AuthContext] Starting Firebase Auth initialization...');

        if (Platform.OS === 'web') {
          // Web: Use Firebase JS SDK
          const authInstance = await initializeAuthSafe();

          if (!isMounted) {
            console.log('[AuthContext] Component unmounted during auth init, skipping setup');
            return;
          }

          console.log('[AuthContext] Firebase Auth instance obtained successfully');

          // Set up the auth state listener
          unsubscribeAuth = onAuthStateChanged(authInstance, async (firebaseUser) => {
            if (!isMounted) {
              console.log('[AuthContext] Auth state changed but component unmounted');
              return;
            }

            console.log('[AuthContext] Auth state changed:', firebaseUser?.uid ? 'User logged in' : 'No user');

            if (!firebaseUser) {
              // No session yet — sign in anonymously
              try {
                console.log('[AuthContext] Initiating anonymous sign-in...');
                await signInAnonymously(authInstance);
                console.log('[AuthContext] Anonymous sign-in successful, awaiting auth state callback...');
              } catch (err) {
                console.error('[auth] Anonymous sign-in failed:', err);
                recordStartupError(
                  err instanceof Error ? err.message : 'Unknown error',
                  'firebase',
                  'Anonymous sign-in'
                );
                if (isMounted) setLoading(false);
              }
              return;
            }

            if (isMounted) {
              console.log('[AuthContext] Setting authenticated user:', firebaseUser.uid);
              setUser(firebaseUser);
            }
          });
        } else {
          // Native: Use @react-native-firebase/auth for OTP, but route all
          // Firestore operations through the web JS SDK (getDb()). The web JS
          // SDK has a separate auth session, so we must sign it in here too and
          // keep it in sync with the native SDK session.
          //
          // Architecture on native:
          //   @react-native-firebase/auth  → OTP sign-in (handles Android SMS)
          //   firebase/auth (web SDK)      → Firestore auth token (request.auth.uid)
          //
          // The web SDK user is the source of truth for `user` state and for
          // every document field that carries a userId — this ensures that
          // request.auth.uid always matches the userId stored on orders/carts/users.
          console.log('[AuthContext] Native platform detected, using dual-SDK bridge');

          // Initialize the web SDK auth (AsyncStorage persistence).
          const webAuth = await initializeAuthSafe();

          if (!isMounted) {
            console.log('[AuthContext] Component unmounted during auth init, skipping setup');
            return;
          }

          // Listen to the web SDK auth state.
          // This fires once immediately with the persisted session (if any),
          // then again whenever signInAnonymously / signInWithCredential changes it.
          unsubscribeAuth = onAuthStateChanged(webAuth, async (webUser) => {
            if (!isMounted) return;

            console.log('[AuthContext] Web SDK auth state changed:', webUser?.uid ?? 'no user', '| isAnonymous:', webUser?.isAnonymous);

            if (!webUser) {
              // No web SDK session — sign in anonymously so Firestore has a
              // request.auth.uid to match against carts/{uid} and users/{uid}.
              try {
                console.log('[AuthContext] Web SDK: signing in anonymously...');
                await signInAnonymously(webAuth);
                console.log('[AuthContext] Web SDK: anonymous sign-in sent, awaiting state callback...');
              } catch (err) {
                console.error('[auth] Web SDK anonymous sign-in failed:', err);
                recordStartupError(
                  err instanceof Error ? err.message : 'Unknown error',
                  'firebase',
                  'Web SDK anonymous sign-in (native)'
                );
                if (isMounted) setLoading(false);
              }
              return;
            }

            // Web SDK user is now authenticated — use its UID for all Firestore ops.
            if (isMounted) {
              console.log('[AuthContext] Setting user from web SDK:', webUser.uid);
              setUser(webUser);
            }
          });

          // Also subscribe to the native SDK so it triggers the OTP SMS flow,
          // but do NOT use the native user for `user` state. The native SDK is
          // only used by phoneAuth.ts for signInWithPhoneNumber.
          //
          // CRITICAL FIX: When the native SDK has a non-anonymous (phone-verified)
          // user — either on startup (returning user) or after OTP verification —
          // we must immediately bridge the web SDK to the SAME UID using the
          // native user's ID token (signInWithCustomToken). Without this, the web
          // SDK stays on its own anonymous session, Firestore sees a different
          // request.auth.uid, and all reads/writes fail with permission-denied.
          unsubscribeNativeAuth = auth().onAuthStateChanged(async (nativeUser) => {
            if (!isMounted) return;
            console.log('[AuthContext] Native SDK auth state changed:', nativeUser?.uid ?? 'no user', '| isAnonymous:', nativeUser?.isAnonymous);

            if (nativeUser && !nativeUser.isAnonymous) {
              // Native has a real (phone-verified) user. Check if the web SDK
              // is already on the same UID before attempting a bridge.
              const webAuth = getAuthInstanceSync();
              const webUser = webAuth.currentUser;

              if (webUser?.uid === nativeUser.uid) {
                console.log('[AuthContext] Native→Web bridge: web SDK already matches native UID, skipping');
                return;
              }

              console.log('[AuthContext] Native→Web bridge: native UID:', nativeUser.uid, '| web UID:', webUser?.uid ?? 'none');
              console.log('[AuthContext] Native→Web bridge: bridging web SDK using native ID token...');

              try {
                // Get the native user's current ID token and use it to sign
                // the web SDK into the same account via signInWithCustomToken.
                // Firebase accepts its own ID tokens as custom tokens when the
                // project is the same, allowing cross-SDK session sync.
                const idToken = await nativeUser.getIdToken(/* forceRefresh */ false);
                await signInWithCustomToken(webAuth, idToken);
                console.log('[AuthContext] Native→Web bridge: ✅ web SDK now signed in with native UID:', nativeUser.uid);
                // onAuthStateChanged on the web SDK will fire next and call setUser.
              } catch (bridgeErr: any) {
                console.error('[AuthContext] Native→Web bridge: ❌ failed:', bridgeErr?.code, bridgeErr?.message);
                // Non-fatal on fresh install (OTP flow will re-bridge after verification).
                // Fatal on returning users — record it so the error screen shows.
                recordStartupError(
                  bridgeErr instanceof Error ? bridgeErr.message : String(bridgeErr),
                  'firebase',
                  'Native→Web SDK bridge (startup)'
                );
              }
            }
          });
        }

        return () => {
          if (unsubscribeAuth) unsubscribeAuth();
          if (unsubscribeNativeAuth) unsubscribeNativeAuth();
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
    console.log('[AuthContext] ── STEP 3: verifyPhoneOtp() called ──────────────────');
    console.log('[AuthContext] Platform:', Platform.OS);
    console.log('[AuthContext] verificationId (truthy):', !!verificationId, '| length:', verificationId?.length);
    console.log('[AuthContext] code length:', code?.length);
    console.log('[AuthContext] tenDigitNumber:', tenDigitNumber);

    let result: ConfirmOtpResult;
    try {
      console.log('[AuthContext] STEP 3a: Calling confirmOtp() →');
      result = await confirmOtp(verificationId, code);
      console.log('[AuthContext] STEP 3b: confirmOtp() returned ✅');
      console.log('[AuthContext] preservedGuestData:', result.preservedGuestData);
    } catch (err) {
      console.error('[AuthContext] STEP 3 confirmOtp() FAILED ❌');
      console.error('[AuthContext] Error:', err);
      recordStartupError(
        err instanceof Error ? err.message : 'Unknown error',
        'firebase',
        'Phone OTP verification'
      );
      throw err;
    }

    // The challenge is single-use; drop it so a later verification starts fresh.
    resetPhoneAuth();
    console.log('[AuthContext] STEP 3c: resetPhoneAuth() called (web reCAPTCHA cleanup)');

    // On native: bridge the web SDK auth session to the same UID that the native
    // SDK just signed into. PRIMARY path: use the native user's fresh ID token
    // with signInWithCustomToken — this works even after the OTP window closes.
    // FALLBACK: try the credential bridge queued by confirmOtpNative (requires
    // the OTP window still being open on Firebase's server side).
    if (Platform.OS !== 'web') {
      const webAuth = getAuthInstanceSync();
      const webUser = webAuth.currentUser;
      const nativeUser = auth().currentUser;

      if (nativeUser && !nativeUser.isAnonymous) {
        if (webUser?.uid === nativeUser.uid) {
          console.log('[AuthContext] STEP 3c2: Web SDK already matches native UID ✅ — no bridge needed');
        } else {
          // PRIMARY: ID token bridge
          try {
            console.log('[AuthContext] STEP 3c2: Bridging via ID token (primary path)...');
            const idToken = await nativeUser.getIdToken(/* forceRefresh */ false);
            await signInWithCustomToken(webAuth, idToken);
            console.log('[AuthContext] STEP 3c2: ✅ Web SDK bridged via ID token — UID:', nativeUser.uid);
          } catch (primaryErr: any) {
            console.warn('[AuthContext] STEP 3c2: ID token bridge failed:', primaryErr?.code, '— trying credential bridge');
            // FALLBACK: credential bridge queued in confirmOtpNative
            const bridgeFn = consumeWebSdkBridgeFn();
            if (bridgeFn) {
              try {
                await bridgeFn(webAuth);
                console.log('[AuthContext] STEP 3c2: ✅ Web SDK bridged via credential bridge');
              } catch (fallbackErr) {
                console.warn('[AuthContext] STEP 3c2: ❌ Both bridge paths failed:', fallbackErr);
              }
            } else {
              consumeWebSdkBridgeFn(); // clear it
              console.warn('[AuthContext] STEP 3c2: No credential bridge queued either');
            }
          }
        }
      } else {
        // No native user yet — clear any stale bridge fn
        consumeWebSdkBridgeFn();
        console.warn('[AuthContext] STEP 3c2: Native user is null/anonymous after confirmOtp — cannot bridge');
      }
    }

    // Get the current user (from either SDK).
    // On native: the web SDK is now bridged, so read its currentUser directly.
    let activeUser;
    if (Platform.OS === 'web') {
      activeUser = getAuthInstanceSync().currentUser;
    } else {
      const webAuth = getAuthInstanceSync();
      activeUser = webAuth.currentUser;
      // If the web SDK is still anonymous (both bridge paths failed), fall back
      // to the native user so the phone number is at least written somewhere.
      if (!activeUser || activeUser.isAnonymous) {
        const nativeUser = auth().currentUser;
        if (nativeUser && !nativeUser.isAnonymous) {
          console.warn('[AuthContext] STEP 3d: Web SDK still anonymous after bridge — using native UID for profile write');
          activeUser = nativeUser as any;
        }
      }
    }

    console.log('[AuthContext] STEP 3d: activeUser after confirmOtp:', activeUser?.uid ?? 'null');
    console.log('[AuthContext] activeUser.isAnonymous:', activeUser?.isAnonymous);

    // Write against auth.currentUser rather than the `user` state value: on the
    // fallback path confirmOtp swapped the account, and the onAuthStateChanged
    // listener has not re-rendered us yet, so `user` still holds the old UID.
    try {
      if (activeUser) {
        const userRef = doc(getDb(), USERS_COLLECTION, activeUser.uid);
        const snap = await getDoc(userRef);
        console.log('[AuthContext] STEP 3e: Firestore profile doc exists:', snap.exists());
        if (snap.exists()) {
          await setDoc(userRef, { phone: tenDigitNumber }, { merge: true });
          console.log('[AuthContext] STEP 3f: Phone number merged into existing profile ✅');
        } else {
          await setDoc(userRef, {
            phone: tenDigitNumber,
            role: 'customer',
            createdAt: serverTimestamp(),
          });
          console.log('[AuthContext] STEP 3f: New Firestore profile created with phone ✅');
        }

        // Register for push notifications after successful phone verification
        try {
          const permissionResult = await registerForPushNotifications();
          console.log('[AuthContext] Push notification permission granted:', permissionResult.granted);
          if (permissionResult.granted) {
            await saveFCMToken();
            console.log('[AuthContext] STEP 3g: FCM token saved ✅');
          }
        } catch (err) {
          console.warn('[AuthContext] Push notification setup failed (non-fatal):', err);
        }
      } else {
        console.warn('[AuthContext] STEP 3e: activeUser is null — skipping Firestore profile write');
      }
    } catch (err) {
      console.error('[AuthContext] STEP 3f FAILED: Firestore profile save error ❌');
      console.error('[AuthContext] Error:', err);
      recordStartupError(
        err instanceof Error ? err.message : 'Unknown error',
        'firebase',
        'Phone profile save'
      );
      // Don't rethrow; the verification succeeded, just the profile save failed
    }

    console.log('[AuthContext] STEP 3 COMPLETE ✅ — returning to verify-mobile.tsx');
    return result;
  };

  const saveAddresses = async (addresses: Address[]) => {
    if (!user) {
      console.error('[auth] Cannot save addresses: user is not set');
      throw new Error('User not authenticated');
    }
    
    try {
      console.log('[auth] Saving addresses for user:', user.uid);
      console.log('[auth] Number of addresses:', addresses.length);
      
      const userRef = doc(getDb(), USERS_COLLECTION, user.uid);
      await setDoc(userRef, { addresses }, { merge: true });
      
      console.log('[auth] ✅ Addresses saved successfully to Firestore');
      setProfile((prev) => (prev ? { ...prev, addresses } : prev));
    } catch (err: any) {
      console.error('[auth] ❌ Failed to save addresses to Firestore');
      console.error('[auth] Error code:', err?.code);
      console.error('[auth] Error message:', err?.message);
      console.error('[auth] Full error:', err);
      throw err;
    }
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
