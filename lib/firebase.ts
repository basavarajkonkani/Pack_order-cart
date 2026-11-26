import { initializeApp, getApps, getApp, FirebaseOptions, FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { getFirestore, Firestore } from 'firebase/firestore';
import { getStorage, FirebaseStorage } from 'firebase/storage';
import { initializeAuth, getAuth, Auth } from 'firebase/auth';
// @ts-expect-error — getReactNativePersistence exists at runtime in the RN bundle
// but isn't included in firebase's published type definitions (firebase-js-sdk#9316).
import { getReactNativePersistence } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { recordStartupError } from './startupErrorReporter';

// Environment configuration validation
// Try Android key first, fall back to web key if needed
const firebaseConfig: FirebaseOptions = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyCBqQ_OojR54lztFohoQ6I2gC8fDfeizXU',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'shop-cart-flow.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'shop-cart-flow',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'shop-cart-flow.firebasestorage.app',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '1057639253945',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:1057639253945:android:93c80ebc7efc96baa29868',
};

// Export for use by expo-firebase-recaptcha
export { firebaseConfig };

// DEBUG: Log all environment variables at startup
console.log('[firebase] ========== FIREBASE CONFIG DEBUG START ==========');
console.log('[firebase] EXPO_PUBLIC_FIREBASE_API_KEY:', process.env.EXPO_PUBLIC_FIREBASE_API_KEY);
console.log('[firebase] firebaseConfig.apiKey:', firebaseConfig.apiKey);
console.log('[firebase] Platform.OS:', Platform.OS);
console.log('[firebase] ========== FIREBASE CONFIG DEBUG END ==========');

// Validate Firebase config at module load (non-production startup check)
// These checks happen synchronously so we catch missing config early
const requiredConfigKeys: (keyof FirebaseOptions)[] = ['apiKey', 'projectId', 'appId'];
const missingKeys = requiredConfigKeys.filter(key => !firebaseConfig[key]);

if (missingKeys.length > 0) {
  console.error(
    `[firebase] Missing required Firebase configuration: ${missingKeys.join(', ')}. ` +
    `Ensure .env contains EXPO_PUBLIC_FIREBASE_API_KEY, EXPO_PUBLIC_FIREBASE_PROJECT_ID, ` +
    `and EXPO_PUBLIC_FIREBASE_APP_ID. App initialization will fail.`
  );
}

// Initialize Firebase app (singleton pattern via getApps)
let firebaseAppInstance: FirebaseApp | null = null;

function initializeFirebaseApp(): FirebaseApp {
  if (firebaseAppInstance) return firebaseAppInstance;
  
  const apps = getApps();
  if (apps.length > 0) {
    firebaseAppInstance = getApp();
  } else {
    firebaseAppInstance = initializeApp(firebaseConfig);
  }
  
  return firebaseAppInstance;
}

export function getFirebaseApp(): FirebaseApp {
  return initializeFirebaseApp();
}

// These are safe to export at module level (no async dependencies)
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;

export function getDb(): Firestore {
  if (!dbInstance) {
    dbInstance = getFirestore(getFirebaseApp());
  }
  return dbInstance;
}

export function getStorageRef(): FirebaseStorage {
  if (!storageInstance) {
    storageInstance = getStorage(getFirebaseApp());
  }
  return storageInstance;
}

// Maintain backward compatibility: export as direct references
// These are safe because they don't depend on AsyncStorage
export const firebaseApp = getFirebaseApp();
export const db = getDb();
export const storage = getStorageRef();

// App Check initialization (web-only, safe to call at module level)
const appCheckSiteKey = process.env.EXPO_PUBLIC_RECAPTCHA_SITE_KEY;

if (Platform.OS === 'web' && appCheckSiteKey) {
  if (__DEV__) {
    (
      globalThis as typeof globalThis & { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }
    ).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }
  try {
    initializeAppCheck(getFirebaseApp(), {
      provider: new ReCaptchaV3Provider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn('[firebase] App Check initialization skipped (may already be initialized)');
  }
} else if (Platform.OS === 'web') {
  if (__DEV__) {
    console.warn('[firebase] App Check not configured - EXPO_PUBLIC_RECAPTCHA_SITE_KEY missing.');
  }
}

// ============================================================================
// Firebase Auth: DEFERRED INITIALIZATION
// ============================================================================
//
// Auth initialization is deferred (lazy) on native because:
// 1. AsyncStorage native module bridge may not be ready at module load time
// 2. On Android release builds, native module initialization is unpredictable
// 3. initializeAuth() with AsyncStorage persistence must be called when both
//    the React Native bridge and AsyncStorage are fully initialized
//
// Web uses default browser persistence (automatic via getAuth).
// Native gets AsyncStorage persistence only after explicit initialization.

let authInstance: Auth | null = null;
let authInitError: Error | null = null;

// Use a promise-based initialization to prevent race conditions
let authInitPromise: Promise<Auth> | null = null;

/**
 * Initializes Firebase Auth with platform-appropriate persistence.
 * 
 * On web: Uses default browser persistence.
 * On native: Uses AsyncStorage-backed persistence (deterministic, safe for offline).
 * 
 * This function is idempotent: repeated calls return the same instance.
 * Errors are cached so callers can check initialization status.
 * 
 * The implementation uses a promise-based state machine to prevent:
 * - Duplicate initialization attempts
 * - Race conditions when multiple callers invoke this simultaneously
 * - State inconsistency on error
 * 
 * On Android, the function includes intelligent retry logic:
 * - If AsyncStorage initialization fails, it retries with backoff
 * - Retries up to 3 times over ~1 second before giving up
 * - Each retry logs detailed diagnostics to help identify the issue
 */
export async function initializeAuthSafe(): Promise<Auth> {
  // Return existing instance if already initialized successfully
  if (authInstance) {
    return authInstance;
  }

  // If initialization already failed, throw the cached error
  if (authInitError) {
    throw authInitError;
  }

  // If initialization is in progress, wait for it to complete
  if (authInitPromise) {
    try {
      return await authInitPromise;
    } catch (err) {
      // Rethrow the error from the in-flight initialization
      throw err;
    }
  }

  // Create the initialization promise and store it to prevent concurrent attempts
  authInitPromise = (async () => {
    const maxRetries = 5; // Increased from 3 to handle slower native initialization
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        if (Platform.OS === 'web') {
          // Web: use default browser persistence
          authInstance = getAuth(getFirebaseApp());
          console.log('[firebase] Auth initialized for web (browser persistence)');
          return authInstance;
        } else {
          // Native (iOS/Android): use AsyncStorage persistence
          // This call may fail if AsyncStorage bridge is not ready or has permission issues
          console.log(
            `[firebase] Initializing Auth for native (attempt ${attempt}/${maxRetries}) with AsyncStorage persistence...`
          );
          
          // Validate AsyncStorage is accessible before using it
          try {
            // Test AsyncStorage to ensure native bridge is ready
            await AsyncStorage.getItem('__init_test__');
            console.log('[firebase] AsyncStorage is ready');
          } catch (storageErr) {
            console.warn('[firebase] AsyncStorage not ready yet:', storageErr);
            throw new Error(`AsyncStorage bridge not initialized: ${storageErr}`);
          }
          
          authInstance = initializeAuth(getFirebaseApp(), {
            persistence: getReactNativePersistence(AsyncStorage),
          });
          console.log('[firebase] Auth initialized for native (AsyncStorage persistence)');
          return authInstance;
        }
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        
        console.warn(
          `[firebase] Auth initialization attempt ${attempt}/${maxRetries} failed:`,
          lastError.message
        );
        
        // DEBUG: Log full error details
        console.error('[firebase] === FULL ERROR DETAILS ===');
        console.error('[firebase] Error name:', (err as any)?.name);
        console.error('[firebase] Error code:', (err as any)?.code);
        console.error('[firebase] Error message:', lastError.message);
        console.error('[firebase] Error stack:', lastError.stack);
        console.error('[firebase] Firebase app:', getFirebaseApp());
        console.error('[firebase] === END ERROR DETAILS ===');

        // If it's not the last attempt, wait a bit and retry
        if (attempt < maxRetries) {
          // Exponential backoff with longer max delay for native modules
          const backoffMs = 100 * Math.pow(2, attempt - 1); // 100ms, 200ms, 400ms, 800ms, 1600ms
          console.log(`[firebase] Retrying in ${backoffMs}ms...`);
          await new Promise(r => setTimeout(r, backoffMs));
          continue;
        }

        // All retries exhausted - cache the error and rethrow
        authInitError = lastError;
        
        // Log the detailed error for diagnostics
        console.error(
          '[firebase] Auth initialization failed after all retries:',
          lastError.message,
          '\nStack:',
          lastError.stack
        );

        // Also record to startup error reporter for UI display
        recordStartupError(
          lastError.message,
          'firebase',
          `Auth initialization failed after ${maxRetries} attempts on ${Platform.OS}`,
          lastError.stack
        );

        throw authInitError;
      }
    }

    // This line should never be reached, but TypeScript needs it
    throw lastError || new Error('[firebase] Auth initialization failed');
  })().finally(() => {
    // Clear the promise so future errors don't return a rejected promise
    authInitPromise = null;
  });

  return authInitPromise;
}

/**
 * Synchronously returns the auth instance if already initialized, or throws.
 * Used for code paths that must not await (e.g., inside synchronous effects).
 * 
 * Call initializeAuthSafe() first to ensure auth is ready.
 */
export function getAuthInstanceSync(): Auth {
  if (authInstance) {
    return authInstance;
  }
  if (authInitError) {
    throw authInitError;
  }
  throw new Error(
    '[firebase] Auth not yet initialized. Call initializeAuthSafe() first. ' +
    'This usually means useAuth() was called before AuthProvider initialization completed.'
  );
}

/**
 * For backward compatibility, provide a lazy export.
 * This will throw if accessed before initializeAuthSafe() is called.
 */
Object.defineProperty(exports, 'auth', {
  get() {
    return getAuthInstanceSync();
  },
  enumerable: true,
});
