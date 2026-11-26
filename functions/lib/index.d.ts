/**
 * Firebase Cloud Functions for Shop Cart Flow
 *
 * Password Reset Email: Uses Nodemailer with Gmail SMTP credentials.
 * These are configured via environment variables at deployment time.
 */
import * as functions from 'firebase-functions';
export declare const sendPasswordResetEmailHttp: functions.HttpsFunction;
export declare const sendPasswordResetEmail: functions.HttpsFunction & functions.Runnable<any>;
/**
 * HTTP endpoint for testing password reset
 */
export declare const testPasswordReset: functions.HttpsFunction;
/**
 * Callable Function: Lookup Admin by Phone
 *
 * First step of password recovery: user provides phone number.
 * Always returns a recovery session ID (never reveals if phone exists).
 * If phone belongs to admin, creates a real session linked to uid.
 * If phone doesn't exist or isn't admin, creates a dummy session (OTP will fail later).
 */
export declare const lookupAdminByPhone: functions.HttpsFunction & functions.Runnable<any>;
/**
 * Callable Function: Send Admin Phone OTP
 *
 * Second step: send OTP to the phone number from the recovery session.
 * Rate-limited to 5 per phone per 24h with 30s cooldown.
 */
export declare const sendAdminPhoneOtp: functions.HttpsFunction & functions.Runnable<any>;
/**
 * Callable Function: Verify Admin Phone OTP
 *
 * Third step: user provides the OTP code.
 * If valid, generates and returns a short-lived recovery token.
 * Enforces max 3 attempts per session.
 */
export declare const verifyAdminPhoneOtp: functions.HttpsFunction & functions.Runnable<any>;
/**
 * Callable Function: Reset Admin Password
 *
 * Final step: user provides new password and recovery token.
 * Validates token, updates Firebase Auth password, marks token as used.
 */
export declare const resetAdminPassword: functions.HttpsFunction & functions.Runnable<any>;
/** Triggered when a new order document is created in Firestore. */
export declare const onOrderCreated: functions.CloudFunction<functions.firestore.QueryDocumentSnapshot>;
/** Triggered when an order status field changes. */
export declare const onOrderStatusUpdated: functions.CloudFunction<functions.Change<functions.firestore.QueryDocumentSnapshot>>;
//# sourceMappingURL=index.d.ts.map