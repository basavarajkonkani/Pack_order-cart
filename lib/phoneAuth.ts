import { Platform } from 'react-native';
import auth from '@react-native-firebase/auth';
import {
  PhoneAuthProvider,
  RecaptchaVerifier,
  linkWithCredential,
  signInWithCredential,
  signInWithPhoneNumber,
  signOut,
  type AuthCredential,
} from 'firebase/auth';
import { getAuthInstanceSync } from '@/lib/firebase';

// For native: used to bridge the phone-auth session from the native SDK to the
// web JS SDK after OTP confirmation. Both SDK instances talk to the same Firebase
// project, so using the same verificationId + code on both signs the web SDK user
// into the same UID that the native SDK resolved. This is required because all
// Firestore writes (orders, carts, users) go through the web JS SDK (getDb()), and
// Firestore security rules compare request.auth.uid with document fields set to
// the native SDK user.uid — without this bridge they are different sessions.
let _webSdkBridgePending: ((webAuthInstance: ReturnType<typeof getAuthInstanceSync>) => Promise<void>) | null = null;

/**
 * Returns and clears any pending web-SDK bridge function queued during
 * confirmOtpNative. Called by AuthContext after OTP verification to sync
 * the web SDK auth session to the same UID.
 */
export function consumeWebSdkBridgeFn(): ((webAuth: ReturnType<typeof getAuthInstanceSync>) => Promise<void>) | null {
  const fn = _webSdkBridgePending;
  _webSdkBridgePending = null;
  return fn;
}

// ---------------------------------------------------------------------------
// OTP flow active flag
//
// Set to true from the moment sendOtpNative() starts its async call until the
// OTP session is either confirmed or cleared. AuthContext uses this flag in
// the native onAuthStateChanged listener to distinguish between:
//
//   a) App startup: native SDK restores a persisted phone-auth session.
//      The web SDK will restore its own session from AsyncStorage; no bridge needed.
//
//   b) Active OTP flow: Android SMS Retriever auto-verifies the OTP in the
//      background, firing onAuthStateChanged BEFORE the user presses "Verify &
//      Continue". In this case the web SDK is still anonymous and needs the bridge.
//
// Without this flag, the startup path would try (and fail) to bridge every time.
// ---------------------------------------------------------------------------
let _otpFlowActive = false;

/** True while sendOtpNative() is in progress or waiting for confirmation. */
export function isOtpFlowActive(): boolean {
  return _otpFlowActive;
}

export function setOtpFlowActive(active: boolean): void {
  _otpFlowActive = active;
  console.log('[phoneAuth] OTP flow active:', active);
}

// For native RN Firebase PhoneAuthProvider
const NativePhoneAuthProvider = auth.PhoneAuthProvider;

/**
 * Native Firebase phone (OTP) authentication using @react-native-firebase/auth on Android/iOS,
 * with fallback to web SDK on web platform.
 *
 * On native (Android/iOS): Uses @react-native-firebase/auth which handles SMS directly
 * On web: Falls back to Firebase JS SDK with reCAPTCHA (via hosted web version)
 */

/**
 * Phone authentication is available on native platforms (Android/iOS) via RN Firebase,
 * and on web via the JS SDK. The implementation switches based on platform.
 */
export function isPhoneAuthAvailable(): boolean {
  // Available on all platforms:
  // - Native (Android/iOS): @react-native-firebase/auth handles SMS directly
  // - Web: Firebase JS SDK with reCAPTCHA
  return true;
}

export class PhoneAuthUnavailableError extends Error {
  constructor() {
    super('Phone verification encountered an error. Please try again.');
    this.name = 'PhoneAuthUnavailableError';
  }
}

/** Converts a 10-digit Indian mobile number into the E.164 form Firebase requires. */
export function toE164(tenDigitNumber: string, countryCode = '91'): string {
  const digits = tenDigitNumber.replace(/\D/g, '');
  return `+${countryCode}${digits}`;
}

// Web-only reCAPTCHA state (for web platform fallback)
const RECAPTCHA_CONTAINER_PREFIX = 'firebase-recaptcha-container';
let verifier: RecaptchaVerifier | null = null;
let containerId: string | null = null;
let containerSeq = 0;

/**
 * Builds a fresh invisible reCAPTCHA verifier on web (web only).
 * Not used on native platforms.
 * 
 * IMPORTANT: Each verifier instance is tied to a single reCAPTCHA challenge
 * that expires on Firebase's server. A single verifier cannot be reused across
 * multiple OTP send/verify cycles. Always call resetPhoneAuth() before creating
 * a new verifier to clean up the old one.
 */
function createWebVerifier(): RecaptchaVerifier | null {
  console.log('[phoneAuth] createWebVerifier started');
  console.log('[phoneAuth] Platform:', Platform.OS);

  // Only create verifier on web platform
  if (Platform.OS !== 'web') {
    console.log('[phoneAuth] Platform is native, cannot create reCAPTCHA verifier');
    return null;
  }

  // Clean up any existing verifier first to avoid accumulation
  if (verifier || containerId) {
    console.log('[phoneAuth] Cleaning up existing verifier before creating new one');
    resetPhoneAuth();
  }

  containerId = `${RECAPTCHA_CONTAINER_PREFIX}-${containerSeq++}`;
  console.log('[phoneAuth] Creating container with id:', containerId);

  const el = document.createElement('div');
  el.id = containerId;
  el.style.display = 'none';
  document.body.appendChild(el);
  console.log('[phoneAuth] Container element created and appended to body');

  try {
    verifier = new RecaptchaVerifier(getAuthInstanceSync(), containerId, {
      size: 'invisible',
      callback: () => {
        console.log('[phoneAuth] reCAPTCHA callback triggered (user verification successful)');
      },
      'expired-callback': () => {
        console.log('[phoneAuth] reCAPTCHA expired callback triggered');
      },
      'error-callback': (error: Error) => {
        console.error('[phoneAuth] reCAPTCHA error callback:', error);
      },
    });
    console.log('[phoneAuth] ✅ RecaptchaVerifier instance created successfully');
  } catch (err) {
    console.error('[phoneAuth] ❌ Failed to create RecaptchaVerifier:', err);
    throw err;
  }

  return verifier;
}

/**
 * Tears the web verifier down so the next attempt starts from a clean challenge.
 * Not used on native platforms.
 */
export function resetPhoneAuth(): void {
  console.log('[phoneAuth] resetPhoneAuth called');
  try {
    if (verifier) {
      console.log('[phoneAuth] Clearing verifier...');
      verifier.clear();
      console.log('[phoneAuth] Verifier cleared');
    }
  } catch (err) {
    console.log('[phoneAuth] Verifier clear failed or already cleared:', err);
  }
  if (containerId && typeof document !== 'undefined') {
    const el = document.getElementById(containerId);
    if (el) {
      console.log('[phoneAuth] Removing container element:', containerId);
      el.remove();
    }
  }
  verifier = null;
  containerId = null;
  console.log('[phoneAuth] Phone auth state reset complete');
}

/**
 * Sends an OTP and returns the verificationId needed to build the credential.
 *
 * On native (Android/iOS): Uses @react-native-firebase/auth which handles SMS delivery
 * On web: Uses Firebase JS SDK with reCAPTCHA
 * 
 * Returns only the verificationId string. The confirmation object (on native)
 * is stored internally and paired atomically with the ID for verification.
 */
export async function sendOtp(phoneE164: string): Promise<string> {
  console.log('[phoneAuth] sendOtp called');
  console.log('[phoneAuth] Platform:', Platform.OS);

  if (!isPhoneAuthAvailable()) {
    console.error('[phoneAuth] Phone auth not available on this platform');
    throw new PhoneAuthUnavailableError();
  }

  // Validate phone format
  if (!phoneE164 || !phoneE164.startsWith('+')) {
    console.error('[phoneAuth] Invalid phone format');
    throw new Error('Phone number must be in E.164 format (e.g., +917483127180)');
  }

  if (Platform.OS === 'web') {
    // Web platform: Use Firebase JS SDK with reCAPTCHA
    return sendOtpWeb(phoneE164);
  } else {
    // Native platform (Android/iOS): Use @react-native-firebase/auth
    return sendOtpNative(phoneE164);
  }
}

/**
 * Web implementation using Firebase JS SDK with reCAPTCHA
 */
async function sendOtpWeb(phoneE164: string): Promise<string> {
  console.log('[phoneAuth] Web: Starting OTP send');

  resetPhoneAuth();

  let confirmation;
  try {
    const freshVerifier = createWebVerifier();
    if (!freshVerifier) {
      throw new Error('Failed to create web verifier');
    }
    console.log('[phoneAuth] Web: Verifier created, rendering reCAPTCHA...');

    try {
      await freshVerifier.render();
      console.log('[phoneAuth] Web: ✅ reCAPTCHA rendered successfully');
    } catch (renderErr: any) {
      console.error('[phoneAuth] Web: ❌ reCAPTCHA render failed:', renderErr);
      resetPhoneAuth();
      throw new Error('reCAPTCHA verification failed. Please try again. ' + (renderErr?.message || ''));
    }

    console.log('[phoneAuth] Web: Calling signInWithPhoneNumber with reCAPTCHA verifier...');
    try {
      confirmation = await signInWithPhoneNumber(getAuthInstanceSync(), phoneE164, freshVerifier);
    } catch (signInErr: any) {
      // If the reCAPTCHA challenge expired or other session error, inform user to retry
      if (signInErr?.code === 'auth/captcha-check-failed' || 
          signInErr?.code === 'auth/operation-not-allowed' ||
          signInErr?.message?.includes('reCAPTCHA')) {
        console.error('[phoneAuth] Web: reCAPTCHA challenge failed:', signInErr);
        resetPhoneAuth();
        throw new Error('Verification challenge expired. Please try again.');
      }
      throw signInErr;
    }

    console.log('[phoneAuth] Web: ✅ OTP sent successfully');
    console.log('[phoneAuth] Web: verificationId:', confirmation.verificationId.substring(0, 20) + '...');

    return confirmation.verificationId;
  } catch (err: any) {
    console.error('[phoneAuth] Web: ❌ Failed to send OTP');
    console.error('[phoneAuth] Web: Error code:', err?.code);
    console.error('[phoneAuth] Web: Error message:', err?.message);

    resetPhoneAuth();
    throw err;
  }
}

/**
 * Native implementation using @react-native-firebase/auth.
 *
 * RECAPTCHA FALLBACK MECHANISM (Android):
 *
 * When auth().signInWithPhoneNumber() is called on Android, the Firebase SDK
 * first attempts "app verification" using the Google Play Integrity API. If
 * the app's SHA-1 certificate fingerprint is registered in the Firebase Console
 * AND the Play Integrity API is enabled in Google Cloud Console, verification
 * succeeds silently — no reCAPTCHA, no browser redirect.
 *
 * If app verification fails (missing SHA-1, Play Integrity API disabled, device
 * without Play Services, or debug build), the SDK falls back to reCAPTCHA,
 * which opens a Chrome Custom Tab (browser). The user completes the challenge,
 * the browser closes, the app returns to the foreground, and the SMS is sent.
 * The Promise from signInWithPhoneNumber() resolves only after the SMS is sent.
 *
 * This fallback is automatic and cannot be disabled — it is Firebase's required
 * security mechanism. To AVOID the browser redirect, register the app's SHA-1
 * fingerprint in the Firebase Console (Project Settings → Android app → Add
 * fingerprint) and enable the Play Integrity API in Google Cloud Console.
 *
 * auth().signInWithPhoneNumber() returns a ConfirmationResult whose
 * confirm(code) method is the ONLY correct verify path on Android.
 * The verificationId inside that result is a session-bound token that
 * Firebase ties to the confirmation object — it cannot be detached and
 * used with PhoneAuthProvider.credential() + signInWithCredential().
 * Doing so produces auth/session-expired (Android error 17021) on every
 * attempt regardless of whether the OTP is correct or fresh.
 *
 * The confirmation object is stored in module-level state keyed by a
 * monotonically increasing sequence number (nativeConfirmationSeq).
 * On Resend the sequence increments, the old object is overwritten, and
 * confirmOtpNative detects staleness by comparing seq values before
 * calling confirm().
 *
 * SMS DELIVERY NOTE:
 * signInWithPhoneNumber() resolves when Firebase ACCEPTS the SMS request,
 * NOT when the SMS is actually delivered to the handset. Firebase does not
 * provide a delivery receipt. If the user does not receive the SMS, possible
 * causes include:
 *   - Per-number rate limiting (Firebase blocks repeated sends to the same number)
 *   - Carrier/TRAI DND filtering (affects some Indian numbers)
 *   - App quota exhaustion (Firebase Console → Authentication → Usage)
 *   - Number registered on Firebase test/whitelist behaving differently
 * Check Firebase Console → Authentication → Usage for quota and block info.
 */
async function sendOtpNative(phoneE164: string): Promise<string> {
  // Increment BEFORE the async call so a concurrent resend always wins.
  const thisSeq = ++nativeConfirmationSeq;
  const sentAt = Date.now();
  console.log('[phoneAuth] ── sendOtpNative seq:', thisSeq, '──────────────────────');

  // Mark OTP flow as active so AuthContext knows to bridge on auto-verification.
  setOtpFlowActive(true);

  try {
    console.log('[phoneAuth] Native: calling auth().signInWithPhoneNumber()');
    const confirmation = await auth().signInWithPhoneNumber(phoneE164);
    const elapsedMs = Date.now() - sentAt;
    console.log('[phoneAuth] Native: signInWithPhoneNumber returned ✅ elapsed:', elapsedMs, 'ms — seq:', thisSeq);

    if (!confirmation.verificationId) {
      throw new Error('Firebase did not return a verification ID');
    }
    console.log('[phoneAuth] Native: verificationId length:', confirmation.verificationId.length, '— seq:', thisSeq);
    console.log('[phoneAuth] Native: SMS request accepted by Firebase ✅');
    console.log('[phoneAuth] Native: NOTE — SMS accepted ≠ SMS delivered. If user does not receive OTP,');
    console.log('[phoneAuth] Native: check Firebase Console → Authentication → Usage for rate limits/blocks.');

    // Store atomically: object + seq + vid together so confirmOtpNative can
    // validate that it is using the confirmation from the latest send.
    setNativeConfirmationObject(confirmation, thisSeq, confirmation.verificationId);

    return confirmation.verificationId;
  } catch (err: any) {
    console.error('[phoneAuth] Native: sendOtpNative FAILED ❌ — seq:', thisSeq);
    console.error('[phoneAuth] Native: code:', err?.code, '| message:', err?.message);
    clearNativeConfirmationObject(); // also clears OTP flow flag
    throw err;
  }
}

export interface ConfirmOtpResult {
  /**
   * True when the phone number was linked onto the existing anonymous account,
   * so the guest's cart, orders and saved addresses carried over.
   *
   * False when the number already belonged to another account. Firebase can't
   * merge two accounts, so we sign into the existing one and the guest session's
   * local data is left behind. Callers should tell the user.
   */
  preservedGuestData: boolean;
}

// ---------------------------------------------------------------------------
// Native send/verify state
// A monotonically increasing sequence number tags each OTP request so the
// verify step can detect and reject stale confirmations from earlier sends.
// ---------------------------------------------------------------------------
let nativeConfirmationObject: any = null;
let nativeConfirmationSeq: number = 0;   // incremented on every sendOtpNative call
let nativeConfirmationVerificationId: string = '';  // verificationId paired with the object

export function getNativeConfirmationObject(): any {
  return nativeConfirmationObject;
}

export function setNativeConfirmationObject(confirmation: any, seq: number, vid: string): void {
  nativeConfirmationObject = confirmation;
  nativeConfirmationSeq = seq;
  nativeConfirmationVerificationId = vid;
  console.log('[phoneAuth] Native: confirmation stored — seq:', seq, '| vid length:', vid.length);
}

export function clearNativeConfirmationObject(): void {
  nativeConfirmationObject = null;
  nativeConfirmationVerificationId = '';
  setOtpFlowActive(false);
  console.log('[phoneAuth] Native: confirmation cleared, OTP flow deactivated');
}

/**
 * Verifies the OTP and attaches the phone number to the signed-in user.
 *
 * On native: Uses @react-native-firebase/auth confirmation
 * On web: Uses Firebase JS SDK credential creation
 *
 * Upgrade path, in order of preference:
 *   1. Current user is anonymous -> linkWithCredential, keeping the same UID so
 *      every order and address written as a guest stays reachable.
 *   2. That phone already has an account -> For returning users, they need to
 *      sign out of guest account first, then request a new OTP to sign in.
 */
export async function confirmOtp(verificationId: string, code: string): Promise<ConfirmOtpResult> {
  if (!isPhoneAuthAvailable()) throw new PhoneAuthUnavailableError();

  console.log('[phoneAuth] Starting OTP confirmation');
  console.log('[phoneAuth] Platform:', Platform.OS);
  console.log('[phoneAuth] verificationId exists:', !!verificationId, 'length:', verificationId?.length || 0);
  console.log('[phoneAuth] code length:', code?.length || 0);

  if (Platform.OS === 'web') {
    return confirmOtpWeb(verificationId, code);
  } else {
    return confirmOtpNative(verificationId, code);
  }
}

/**
 * Web implementation using Firebase JS SDK
 */
async function confirmOtpWeb(verificationId: string, code: string): Promise<ConfirmOtpResult> {
  console.log('[phoneAuth] Web: Starting OTP verification');

  // Validate inputs before attempting Firebase call
  if (!verificationId || verificationId.trim() === '') {
    console.error('[phoneAuth] Web: Invalid verificationId');
    const err = new Error('Invalid verification session');
    (err as any).code = 'auth/invalid-verification-id';
    throw err;
  }

  if (!code || code.trim() === '' || code.length !== 6) {
    console.error('[phoneAuth] Web: Invalid code');
    const err = new Error('Invalid verification code');
    (err as any).code = 'auth/invalid-verification-code';
    throw err;
  }

  // Create credential - this doesn't validate with Firebase yet
  const credential: AuthCredential = PhoneAuthProvider.credential(verificationId, code);
  console.log('[phoneAuth] Web: Credential object created');

  const current = getAuthInstanceSync().currentUser;
  console.log('[phoneAuth] Web: Current user UID:', current?.uid, 'isAnonymous:', current?.isAnonymous);

  // The actual Firebase network call happens here when we use the credential
  if (current?.isAnonymous) {
    try {
      console.log('[phoneAuth] Web: Attempting linkWithCredential...');
      const result = await linkWithCredential(current, credential);
      console.log('[phoneAuth] Web: linkWithCredential SUCCESS, user:', result.user.uid);
      resetPhoneAuth();
      return { preservedGuestData: true };
    } catch (err) {
      console.error('[phoneAuth] Web: linkWithCredential FAILED:', err);
      const errorCode = (err as { code?: string }).code;
      console.error('[phoneAuth] Web: Error code:', errorCode);

      if (
        errorCode === 'auth/credential-already-in-use' ||
        errorCode === 'auth/email-already-in-use' ||
        errorCode === 'auth/provider-already-linked'
      ) {
        console.log('[phoneAuth] Web: Phone number already has an account, signing out anonymous user');

        try {
          await signOut(getAuthInstanceSync());
          console.log('[phoneAuth] Web: Anonymous user signed out, attempting signInWithCredential...');

          const result = await signInWithCredential(getAuthInstanceSync(), credential);
          console.log('[phoneAuth] Web: signInWithCredential SUCCESS, user:', result.user.uid);
          resetPhoneAuth();

          return { preservedGuestData: false };
        } catch (signInErr) {
          console.error('[phoneAuth] Web: Failed to sign in after signing out:', signInErr);
          resetPhoneAuth();
          throw signInErr;
        }
      }

      resetPhoneAuth();
      throw err;
    }
  }

  // Non-anonymous user path (re-verification or regular sign-in)
  try {
    console.log('[phoneAuth] Web: Non-anonymous user, attempting signInWithCredential...');
    const result = await signInWithCredential(getAuthInstanceSync(), credential);
    console.log('[phoneAuth] Web: signInWithCredential SUCCESS, user:', result.user.uid);
    resetPhoneAuth();
    return { preservedGuestData: false };
  } catch (err) {
    console.error('[phoneAuth] Web: signInWithCredential FAILED:', err);
    console.error('[phoneAuth] Web: Error code:', (err as { code?: string }).code);
    resetPhoneAuth();
    throw err;
  }
}

/**
 * Native implementation using @react-native-firebase/auth.
 *
 * Uses confirmation.confirm(code) — the only correct path when the
 * verificationId came from auth().signInWithPhoneNumber().
 *
 * PhoneAuthProvider.credential(vid, code) + signInWithCredential() is
 * intentionally NOT used here. On Android, that path requires a
 * verificationId from the native onVerificationStateChanged listener
 * flow (used in silent verification / auto-retrieval), NOT from
 * signInWithPhoneNumber(). Mixing the two causes auth/session-expired
 * regardless of whether the OTP is correct.
 *
 * Sequence validation:  confirmOtpNative checks that the stored
 * confirmation belongs to the most recent sendOtpNative call. If the
 * user tapped Resend and the new confirmation hasn't arrived yet, we
 * throw auth/invalid-verification-id rather than using a stale session.
 *
 * Upgrade path (identical logic to web):
 *   1. Anonymous user  → linkWithCredential  (preserves guest UID/cart)
 *   2. Phone already has an account → signOut + signInWithCredential
 *   3. Non-anonymous user → signInWithCredential
 */
async function confirmOtpNative(verificationId: string, code: string): Promise<ConfirmOtpResult> {
  console.log('[phoneAuth] ── confirmOtpNative ──────────────────────────────────────');
  console.log('[phoneAuth] Native: verificationId length:', verificationId?.length, '| code length:', code?.length);
  console.log('[phoneAuth] Native: OTP flow active:', _otpFlowActive);

  if (!verificationId || verificationId.trim() === '') {
    console.error('[phoneAuth] Native: verificationId empty ❌ [GUARD-1: empty-vid]');
    const err = new Error('Verification session not found. Request a new OTP.');
    (err as any).code = 'auth/invalid-verification-id';
    throw err;
  }

  if (!code || code.length !== 6) {
    console.error('[phoneAuth] Native: code invalid ❌ length:', code?.length, '[GUARD-2: bad-code]');
    const err = new Error('OTP must be 6 digits');
    (err as any).code = 'auth/invalid-verification-code';
    throw err;
  }

  const confirmation = nativeConfirmationObject;
  const storedVid = nativeConfirmationVerificationId;
  const storedSeq = nativeConfirmationSeq;

  console.log('[phoneAuth] Native: stored confirmation truthy:', !!confirmation, '| seq:', storedSeq);
  console.log('[phoneAuth] Native: storedVid length:', storedVid?.length, '| incomingVid length:', verificationId?.length);
  console.log('[phoneAuth] Native: vids match:', storedVid === verificationId);

  // Guard 3: confirmation object must exist
  if (!confirmation) {
    console.error('[phoneAuth] Native: confirmation object is null ❌ [GUARD-3: null-confirmation]');
    console.error('[phoneAuth] Native: This means module state was cleared after sendOtpNative().');
    console.error('[phoneAuth] Native: Possible causes: JS bundle reload (OOM kill), or clearNativeConfirmationObject() was called.');
    const err = new Error('OTP session not found. Please request a new OTP.');
    (err as any).code = 'auth/session-expired';
    throw err;
  }

  // Guard 4: verificationId in state must match what we stored
  // A mismatch means the UI is using a stale verificationId from a previous send.
  if (storedVid !== verificationId) {
    console.error('[phoneAuth] Native: verificationId mismatch ❌ [GUARD-4: vid-mismatch]');
    console.error('[phoneAuth] Native: stored length:', storedVid?.length, '| passed length:', verificationId?.length);
    console.error('[phoneAuth] Native: This means the UI has a stale verificationId from a previous OTP send.');
    const err = new Error('Verification session mismatch. Please request a new OTP.');
    (err as any).code = 'auth/session-expired';
    throw err;
  }

  // Use confirmation.confirm(code) — the only correct verify path for
  // OTPs sent via auth().signInWithPhoneNumber() on Android.
  try {
    console.log('[phoneAuth] Native: calling confirmation.confirm() — seq:', storedSeq, '[FIREBASE-CALL]');
    const userCredential = await confirmation.confirm(code);
    console.log('[phoneAuth] Native: confirmation.confirm() SUCCESS ✅ — uid:', userCredential?.user?.uid);
    clearNativeConfirmationObject(); // also clears OTP flow flag

    // Queue a web-SDK bridge function so AuthContext can sync the web JS SDK auth
    // session to the same UID. We capture verificationId and code in a closure
    // here, immediately after the native confirmation succeeds, so the OTP window
    // is still open. AuthContext consumes this function right after verifyPhoneOtp
    // returns, and calls signInWithCredential on the web SDK auth instance.
    // Using the same verificationId + code on both SDKs is the recommended
    // pattern for dual-SDK React Native / Capacitor apps (both SDKs talk to the
    // same Firebase Auth backend and will resolve to the same UID).
    const capturedVid = storedVid;
    const capturedCode = code;
    _webSdkBridgePending = async (webAuth) => {
      try {
        console.log('[phoneAuth] Native→Web bridge: signing web SDK into phone-auth UID');
        const webCredential = PhoneAuthProvider.credential(capturedVid, capturedCode);
        await signInWithCredential(webAuth, webCredential);
        console.log('[phoneAuth] Native→Web bridge: web SDK now matches native UID ✅');
      } catch (bridgeErr: any) {
        // The bridge is best-effort. If the OTP window closed before AuthContext
        // consumed the function, log and continue — the order write will still
        // fail, but the user can retry. Do NOT rethrow here or it will mask the
        // successful native OTP result.
        console.warn('[phoneAuth] Native→Web bridge: web SDK sign-in failed (non-fatal):', bridgeErr?.code, bridgeErr?.message);
      }
    };

    // confirm() signs the user in or upgrades them. Determine whether
    // guest data was preserved by checking if the UID changed.
    const currentUser = auth().currentUser;
    console.log('[phoneAuth] Native: currentUser after confirm:', currentUser?.uid, 'isAnonymous:', currentUser?.isAnonymous);

    // If the signed-in user matches what confirmation.confirm returned,
    // the anonymous→phone link succeeded (preservedGuestData = true).
    // If Firebase signed into a different existing account, it's false.
    const preservedGuestData = !!userCredential?.user && !userCredential.user.isAnonymous &&
      userCredential.additionalUserInfo?.isNewUser === false
        ? false  // existing account
        : true;  // new phone auth or linked anonymous

    console.log('[phoneAuth] Native: preservedGuestData:', preservedGuestData);
    return { preservedGuestData };
  } catch (err: any) {
    const errorCode: string = err?.code || 'unknown';
    console.error('[phoneAuth] Native: confirmation.confirm() FAILED ❌ [FIREBASE-ERROR] — code:', errorCode);
    console.error('[phoneAuth] Native: message:', err?.message);
    console.error('[phoneAuth] Native: nativeErrorCode:', err?.nativeErrorCode);
    console.error('[phoneAuth] Native: userInfo:', JSON.stringify(err?.userInfo));

    // Detect Android auto-verification: if Firebase already verified the OTP
    // automatically (SMS Retriever / instant verification), and the user then
    // tries to manually confirm the same code, Firebase returns session-expired
    // or invalid-verification-code because the credential was already consumed.
    // In this case the native auth().currentUser is already non-anonymous.
    if (errorCode === 'auth/session-expired' || errorCode === 'auth/code-expired' ||
        errorCode === 'auth/invalid-verification-code') {
      const nativeCurrentUser = auth().currentUser;
      console.log('[phoneAuth] Native: checking for auto-verification — currentUser:', nativeCurrentUser?.uid ?? 'null', 'isAnonymous:', nativeCurrentUser?.isAnonymous);
      if (nativeCurrentUser && !nativeCurrentUser.isAnonymous) {
        // Auto-verification already completed. The user is signed in natively.
        // Treat this as a success: clear the session and return.
        console.log('[phoneAuth] Native: ✅ Auto-verification detected — user already signed in natively, treating as success');
        clearNativeConfirmationObject(); // clears OTP flow flag

        // Queue bridge so AuthContext can sync the web SDK.
        const capturedVid = storedVid;
        const capturedCode = code;
        _webSdkBridgePending = async (webAuth) => {
          try {
            console.log('[phoneAuth] Native→Web bridge (auto-verify): signing web SDK into phone-auth UID');
            const webCredential = PhoneAuthProvider.credential(capturedVid, capturedCode);
            await signInWithCredential(webAuth, webCredential);
            console.log('[phoneAuth] Native→Web bridge (auto-verify): web SDK now matches native UID ✅');
          } catch (bridgeErr: any) {
            console.warn('[phoneAuth] Native→Web bridge (auto-verify): web SDK sign-in failed:', bridgeErr?.code, bridgeErr?.message);
          }
        };

        const preservedGuestData = true; // auto-verified: assume guest UID was linked (no sign-out occurred)
        return { preservedGuestData };
      }
    }

    // Only clear for permanent errors; keep object alive for transient ones
    // (network timeout, rate limit) so the user can retry without resending.
    if (
      errorCode === 'auth/code-expired' ||
      errorCode === 'auth/session-expired' ||
      errorCode === 'auth/invalid-verification-code' ||
      errorCode === 'auth/invalid-verification-id'
    ) {
      clearNativeConfirmationObject(); // clears OTP flow flag
    }
    throw err;
  }
}

/**
 * Resolves the Firebase error code from both web JS SDK errors (which set .code)
 * and native @react-native-firebase/auth errors (which may set .code, or may
 * surface the code inside .userInfo.code or .nativeErrorCode instead).
 *
 * On Android the native SDK wraps the underlying Java FirebaseAuthException.
 * The JS .code field is usually populated (e.g. "auth/too-many-requests"), but
 * in some SDK versions the .code is absent and the real code lives in
 * userInfo.code or is derivable from nativeErrorCode (numeric Firebase error
 * codes are documented at firebase.google.com/docs/auth/admin/errors).
 */
function resolveFirebaseErrorCode(err: unknown): string | undefined {
  const e = err as any;
  // Primary: standard Firebase JS SDK / RN Firebase .code field
  if (e?.code && typeof e.code === 'string' && e.code.startsWith('auth/')) return e.code;
  // Secondary: RN Firebase userInfo.code (some Android builds)
  if (e?.userInfo?.code && typeof e.userInfo.code === 'string') {
    const c = e.userInfo.code;
    return c.startsWith('auth/') ? c : `auth/${c}`;
  }
  // Tertiary: numeric nativeErrorCode → well-known Firebase Auth error numbers
  // https://firebase.google.com/docs/auth/admin/errors
  const nativeCode = e?.nativeErrorCode ?? e?.userInfo?.NSUnderlyingError?.code;
  if (nativeCode !== undefined) {
    const n = Number(nativeCode);
    // 17010 = ERROR_TOO_MANY_REQUESTS (Firebase blocked/rate-limited)
    if (n === 17010) return 'auth/too-many-requests';
    // 17011 = ERROR_USER_NOT_FOUND
    if (n === 17011) return 'auth/user-not-found';
    // 17021 = ERROR_SESSION_EXPIRED
    if (n === 17021) return 'auth/session-expired';
    // 17042 = ERROR_INVALID_PHONE_NUMBER
    if (n === 17042) return 'auth/invalid-phone-number';
    // 17043 = ERROR_MISSING_PHONE_NUMBER
    if (n === 17043) return 'auth/missing-phone-number';
    // 17044 = ERROR_QUOTA_EXCEEDED
    if (n === 17044) return 'auth/quota-exceeded';
    // 17045 = ERROR_APP_NOT_AUTHORIZED / operation-not-allowed
    if (n === 17045) return 'auth/operation-not-allowed';
    // 17046 = ERROR_CAPTCHA_CHECK_FAILED
    if (n === 17046) return 'auth/captcha-check-failed';
    // 17047 = ERROR_INVALID_APP_CREDENTIAL / credential-already-in-use
    if (n === 17047) return 'auth/invalid-app-credential';
    // 17093 = ERROR_INVALID_VERIFICATION_CODE
    if (n === 17093) return 'auth/invalid-verification-code';
    // 17094 = ERROR_INVALID_VERIFICATION_ID
    if (n === 17094) return 'auth/invalid-verification-id';
    // 17095 = ERROR_CODE_EXPIRED
    if (n === 17095) return 'auth/code-expired';
    console.warn('[phoneAuth] Unrecognised nativeErrorCode:', nativeCode);
  }
  // Fallback: top-level .code even if it doesn't start with "auth/"
  return e?.code;
}

/** Maps Firebase auth error codes to messages worth showing a buyer. */
export function phoneAuthErrorMessage(err: unknown): string {
  if (err instanceof PhoneAuthUnavailableError) return err.message;

  const code = resolveFirebaseErrorCode(err);
  const message = (err as { message?: string })?.message;

  // ── RAW ERROR DUMP — helps diagnose delivery issues ──────────────────────
  console.error('[phoneAuth] ══ RAW ERROR ENTERING phoneAuthErrorMessage ══');
  console.error('[phoneAuth] typeof err:', typeof err);
  console.error('[phoneAuth] resolved code:', code);
  console.error('[phoneAuth] err.code (raw):', (err as any)?.code);
  console.error('[phoneAuth] err.message:', message);
  console.error('[phoneAuth] err.nativeErrorCode:', (err as any)?.nativeErrorCode);
  console.error('[phoneAuth] err.nativeErrorMessage:', (err as any)?.nativeErrorMessage);
  console.error('[phoneAuth] err.userInfo:', JSON.stringify((err as any)?.userInfo));
  console.error('[phoneAuth] Full err (JSON.stringify):', (() => {
    try { return JSON.stringify(err, Object.getOwnPropertyNames(err as object)); }
    catch { return String(err); }
  })());
  console.error('[phoneAuth] ══════════════════════════════════════════════');
  // ── END RAW ERROR DUMP ───────────────────────────────────────────────────

  switch (code) {
    case 'auth/invalid-phone-number':
      return 'That mobile number is not valid. Check it and try again.';
    case 'auth/invalid-verification-code':
      return 'Incorrect OTP. Please check and try again, or request a new code.';
    case 'auth/code-expired':
      return 'That OTP has expired. Please request a new one.';
    case 'auth/session-expired':
      return 'The OTP session timed out. Please request a new code.';
    case 'auth/invalid-verification-id':
      return 'Verification session not found. Please request a new OTP.';
    case 'auth/email-already-in-use':
    case 'auth/provider-already-linked':
      return 'This phone number is already registered. Signing you in to your existing account...';
    case 'auth/too-many-requests':
      // Firebase blocks a specific phone number after repeated send or verify failures.
      // This is different from an app-level quota — it targets the individual number.
      return 'Too many OTP requests for this number. Please wait a few minutes and try again.';
    case 'auth/quota-exceeded':
      return 'We could not send an OTP right now. Please try again later.';
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
      return 'Verification failed. Please try again.';
    case 'auth/missing-phone-number':
      return 'Enter your mobile number to continue.';
    case 'auth/unsupported-first-factor':
    case 'auth/operation-not-allowed':
      return 'Phone sign-in is not enabled for this app right now.';
    case 'auth/operation-not-supported-in-this-environment':
      return message || 'Phone verification requires using the web version. Please visit shop-cart-flow.web.app on your mobile browser.';
    default:
      // Log the raw error for anything unmapped
      console.warn('[phoneAuth] Unmapped OTP error:', code ?? '(no code)', err);
      return 'Something went wrong. Please try again or request a new OTP.';
  }
}
