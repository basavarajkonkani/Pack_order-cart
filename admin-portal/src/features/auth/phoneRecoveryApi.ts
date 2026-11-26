import { httpsCallable, getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { FirebaseError } from 'firebase/app';
import { firebaseApp } from '@/lib/firebase';

/**
 * Phone-based password recovery API client
 * 
 * This module provides functions to initiate and complete phone OTP-based
 * password recovery for admin accounts. The recovery flow is:
 * 
 * 1. lookupAdminByPhone(phone) - Create recovery session
 * 2. sendAdminPhoneOtp(sessionId) - Send OTP to phone
 * 3. verifyAdminPhoneOtp(sessionId, otp) - Verify OTP, get recovery token
 * 4. resetAdminPassword(token, newPassword) - Update password using token
 */

export interface RecoveryLookupResponse {
  recoverySessionId: string;
  expiresAt: number;
}

export interface SendOtpResponse {
  sent: boolean;
  attemptsRemaining: number;
  nextRetryAfter: number;
}

export interface VerifyOtpResponse {
  recoveryToken: string;
  expiresAt: number;
}

export interface ResetPasswordResponse {
  success: boolean;
  message: string;
}

export interface PhoneRecoveryError {
  code: string;
  message: string;
  attemptsRemaining?: number;
}

/**
 * Maps Firebase Cloud Functions errors to user-friendly messages
 */
function mapRecoveryError(error: unknown): PhoneRecoveryError {
  if (error instanceof FirebaseError) {
    const code = error.code || 'unknown';
    let message = 'An error occurred. Please try again.';

    switch (code) {
      case 'functions/invalid-argument':
        message = 'Invalid phone number format. Please use E.164 format (e.g., +91XXXXXXXXXX).';
        break;
      case 'functions/not-found':
        message = 'Recovery session not found. Please start over.';
        break;
      case 'functions/failed-precondition':
        message = error.message || 'Recovery session expired or invalid state. Please start over.';
        break;
      case 'functions/resource-exhausted':
        message = 'Too many OTP requests. Please wait before trying again.';
        break;
      case 'functions/permission-denied':
        message = error.message || 'Invalid OTP or account not authorized for recovery.';
        break;
      case 'functions/unauthenticated':
        message = 'Authentication required.';
        break;
      case 'functions/unauthenticated':
        message = 'You do not have permission to perform this action.';
        break;
      case 'functions/internal':
        message = 'Server error. Please try again later.';
        break;
      case 'functions/unavailable':
        message = 'Service temporarily unavailable. Please try again.';
        break;
      case 'functions/deadline-exceeded':
        message = 'Request timed out. Please try again.';
        break;
      default:
        message = error.message || 'An error occurred. Please try again.';
    }

    return { code, message };
  }

  if (error instanceof Error) {
    return { code: 'unknown', message: error.message };
  }

  return { code: 'unknown', message: 'An unexpected error occurred.' };
}

/**
 * Step 1: Lookup admin account by phone number
 * 
 * Creates a recovery session for the provided phone number.
 * Always returns success (doesn't leak whether account exists).
 * 
 * @param phone - Phone number in E.164 format (+91XXXXXXXXXX) or 10-digit format
 * @returns Recovery session ID to use in subsequent calls
 * @throws PhoneRecoveryError if phone format is invalid
 */
export async function lookupAdminByPhone(phone: string): Promise<RecoveryLookupResponse> {
  const functions = getFunctions(firebaseApp, 'us-central1');

  // Connect to emulator in development
  if (import.meta.env.DEV && window.location.hostname === 'localhost') {
    try {
      connectFunctionsEmulator(functions, 'localhost', 5001);
    } catch (err) {
      // Already connected or other error - ignore
    }
  }

  const lookupFunction = httpsCallable<
    { phone: string },
    RecoveryLookupResponse
  >(functions, 'lookupAdminByPhone');

  try {
    console.log('[phoneRecoveryApi] Looking up admin by phone:', phone);
    const response = await lookupFunction({ phone });

    if (response.data && response.data.recoverySessionId) {
      console.log('[phoneRecoveryApi] ✅ Recovery session created:', response.data.recoverySessionId);
      return response.data;
    }

    throw new Error('Invalid response from lookup function');
  } catch (error) {
    console.error('[phoneRecoveryApi] Lookup failed:', error);
    const recoveryError = mapRecoveryError(error);
    throw recoveryError;
  }
}

/**
 * Step 2: Send OTP to the phone number
 * 
 * Initiates OTP delivery to the phone associated with the recovery session.
 * Rate-limited to 5 requests per phone per 24 hours.
 * 
 * @param recoverySessionId - Session ID from lookupAdminByPhone()
 * @returns OTP send status and retry information
 * @throws PhoneRecoveryError if rate limited, session expired, or already verified
 */
export async function sendAdminPhoneOtp(recoverySessionId: string): Promise<SendOtpResponse> {
  const functions = getFunctions(firebaseApp, 'us-central1');

  // Connect to emulator in development
  if (import.meta.env.DEV && window.location.hostname === 'localhost') {
    try {
      connectFunctionsEmulator(functions, 'localhost', 5001);
    } catch (err) {
      // Already connected
    }
  }

  const sendOtpFunction = httpsCallable<
    { recoverySessionId: string },
    SendOtpResponse
  >(functions, 'sendAdminPhoneOtp');

  try {
    console.log('[phoneRecoveryApi] Sending OTP for session:', recoverySessionId);
    const response = await sendOtpFunction({ recoverySessionId });

    if (response.data) {
      console.log('[phoneRecoveryApi] ✅ OTP sent successfully');
      return response.data;
    }

    throw new Error('Invalid response from OTP send function');
  } catch (error) {
    console.error('[phoneRecoveryApi] OTP send failed:', error);
    const recoveryError = mapRecoveryError(error);
    throw recoveryError;
  }
}

/**
 * Step 3: Verify OTP code
 * 
 * Validates the OTP code provided by the user.
 * On success, returns a recovery token that can be used to reset the password.
 * Enforces max 3 attempts per session.
 * 
 * @param recoverySessionId - Session ID from lookupAdminByPhone()
 * @param otp - 6-digit OTP code entered by user
 * @returns Recovery token to use in resetAdminPassword()
 * @throws PhoneRecoveryError if OTP is invalid, expired, or max attempts exceeded
 */
export async function verifyAdminPhoneOtp(
  recoverySessionId: string,
  otp: string
): Promise<VerifyOtpResponse> {
  const functions = getFunctions(firebaseApp, 'us-central1');

  // Connect to emulator in development
  if (import.meta.env.DEV && window.location.hostname === 'localhost') {
    try {
      connectFunctionsEmulator(functions, 'localhost', 5001);
    } catch (err) {
      // Already connected
    }
  }

  const verifyOtpFunction = httpsCallable<
    { recoverySessionId: string; otp: string },
    VerifyOtpResponse
  >(functions, 'verifyAdminPhoneOtp');

  try {
    console.log('[phoneRecoveryApi] Verifying OTP for session:', recoverySessionId);
    const response = await verifyOtpFunction({ recoverySessionId, otp });

    if (response.data && response.data.recoveryToken) {
      console.log('[phoneRecoveryApi] ✅ OTP verified successfully');
      return response.data;
    }

    throw new Error('Invalid response from OTP verify function');
  } catch (error) {
    console.error('[phoneRecoveryApi] OTP verification failed:', error);
    const recoveryError = mapRecoveryError(error);

    // Extract attempts remaining from error message if present
    if (typeof error === 'object' && error !== null && 'message' in error) {
      const message = (error as any).message;
      const match = message.match(/(\d+)\s+attempts? remaining/);
      if (match) {
        recoveryError.attemptsRemaining = parseInt(match[1], 10);
      }
    }

    throw recoveryError;
  }
}

/**
 * Step 4: Reset admin password
 * 
 * Updates the admin user's password using the recovery token.
 * Token is single-use and expires after 10 minutes.
 * 
 * @param recoveryToken - Token from verifyAdminPhoneOtp()
 * @param newPassword - New password (must meet strength requirements)
 * @returns Success confirmation
 * @throws PhoneRecoveryError if token invalid, expired, or password weak
 */
export async function resetAdminPassword(
  recoveryToken: string,
  newPassword: string
): Promise<ResetPasswordResponse> {
  const functions = getFunctions(firebaseApp, 'us-central1');

  // Connect to emulator in development
  if (import.meta.env.DEV && window.location.hostname === 'localhost') {
    try {
      connectFunctionsEmulator(functions, 'localhost', 5001);
    } catch (err) {
      // Already connected
    }
  }

  const resetFunction = httpsCallable<
    { recoveryToken: string; newPassword: string },
    ResetPasswordResponse
  >(functions, 'resetAdminPassword');

  try {
    console.log('[phoneRecoveryApi] Resetting password with recovery token');
    const response = await resetFunction({ recoveryToken, newPassword });

    if (response.data && response.data.success) {
      console.log('[phoneRecoveryApi] ✅ Password reset successfully');
      return response.data;
    }

    throw new Error('Invalid response from password reset function');
  } catch (error) {
    console.error('[phoneRecoveryApi] Password reset failed:', error);
    const recoveryError = mapRecoveryError(error);
    throw recoveryError;
  }
}

/**
 * Validate phone number format
 * Accepts E.164 format (+91XXXXXXXXXX) or 10-digit Indian number
 */
export function validatePhoneFormat(phone: string): boolean {
  const cleaned = phone.replace(/\D/g, '');
  // Either 10 digits (will add +91) or full E.164
  return (cleaned.length === 10 && /^[6-9]/.test(cleaned)) || /^\+\d{10,15}$/.test(phone);
}

/**
 * Normalize phone to E.164 format
 */
export function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length === 10) {
    return `+91${cleaned}`;
  }
  return `+${cleaned}`;
}

/**
 * Validate password strength
 * Requirements: 8+ chars, uppercase, lowercase, number, special char
 */
export function validatePasswordStrength(password: string): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain an uppercase letter');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain a lowercase letter');
  }
  if (!/\d/.test(password)) {
    errors.push('Password must contain a number');
  }
  if (!/[@$!%*?&]/.test(password)) {
    errors.push('Password must contain a special character (@, $, !, %, *, ?, &)');
  }

  return { valid: errors.length === 0, errors };
}
