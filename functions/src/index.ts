/**
 * Firebase Cloud Functions for Shop Cart Flow
 * 
 * Password Reset Email: Uses Nodemailer with Gmail SMTP credentials.
 * These are configured via environment variables at deployment time.
 */

import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';
import * as nodemailer from 'nodemailer';
import { emailConfig, validateEmailConfig, getEmailCredentials } from './config';

// Initialize Firebase Admin
admin.initializeApp();

// Validate email configuration on startup
validateEmailConfig();

// Email transporter configuration
let emailTransporter: nodemailer.Transporter | null = null;

/**
 * Initialize email transporter with Gmail SMTP
 * Credentials are loaded from config (env vars or fallback)
 */
function initializeEmailTransporter(): nodemailer.Transporter {
  if (emailTransporter) {
    return emailTransporter;
  }

  const creds = getEmailCredentials();

  if (!creds.user || !creds.password) {
    const message = 'Email credentials not available.';
    console.error('[emailTransporter] Configuration error:', message);
    throw new Error(message);
  }

  console.log('[emailTransporter] Initializing with user:', creds.user);

  emailTransporter = nodemailer.createTransport({
    host: emailConfig.host,
    port: emailConfig.port,
    secure: emailConfig.port === 465, // true for 465, false for other ports (587 = TLS)
    auth: {
      user: creds.user,
      pass: creds.password,
    },
  });

  return emailTransporter;
}

/**
 * Callable Function: Send Password Reset Email
 * 
 * This function:
 * 1. Verifies the email is valid and associated with a user
 * 2. Generates a Firebase password reset link
 * 3. Sends the link via email using Gmail SMTP
 * 4. Returns a user-friendly success message
 * 
 * This is implemented as onCall() which handles CORS automatically
 * when invoked via Firebase SDK's httpsCallable().
 */

// Handler logic (shared between callable and HTTP)
async function handlePasswordResetEmail(email: string): Promise<{ success: boolean; message: string }> {
  console.log('[sendPasswordResetEmail] Password reset requested for:', email);

  if (!email || typeof email !== 'string') {
    console.error('[sendPasswordResetEmail] Invalid email parameter');
    throw new functions.https.HttpsError(
      'invalid-argument',
      'Email is required'
    );
  }

  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    console.error('[sendPasswordResetEmail] Invalid email format:', email);
    throw new functions.https.HttpsError(
      'invalid-argument',
      'Invalid email address'
    );
  }

  try {
    // Verify user exists in Firebase Auth
    let userExists = false;
    let user: admin.auth.UserRecord | null = null;

    try {
      user = await admin.auth().getUserByEmail(email);
      userExists = true;
      console.log('[sendPasswordResetEmail] User found:', email, 'uid:', user.uid);
    } catch (err: any) {
      // User not found - still return success for security reasons (don't leak user existence)
      console.log('[sendPasswordResetEmail] User not found or error:', email, err.code);
    }

    if (userExists && user) {
      try {
        // Generate password reset link using Firebase Auth (valid for 24 hours)
        const resetLink = await admin.auth().generatePasswordResetLink(email);
        console.log('[sendPasswordResetEmail] Reset link generated for:', email);

        // Send email with the reset link
        try {
          const transporter = initializeEmailTransporter();
          const emailFrom = emailConfig.from || 'noreply@shop-cart.com';

          const mailOptions = {
            from: emailFrom,
            to: email,
            subject: 'Reset Your Password - Packmonk Admin Portal',
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #333;">Password Reset Request</h2>
                <p>Hello,</p>
                <p>You requested to reset your password for your Packmonk Admin Portal account.</p>
                <p>Click the link below to reset your password. This link is valid for 24 hours:</p>
                <p style="margin: 20px 0;">
                  <a href="${resetLink}" 
                     style="display: inline-block; background-color: #1976d2; color: white; padding: 10px 20px; text-decoration: none; border-radius: 4px; font-weight: bold;">
                    Reset Password
                  </a>
                </p>
                <p style="color: #666; font-size: 12px;">
                  Or copy and paste this link in your browser:<br/>
                  <code style="word-break: break-all;">${resetLink}</code>
                </p>
                <p>If you did not request this password reset, please ignore this email or contact support.</p>
                <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;" />
                <p style="color: #999; font-size: 12px;">
                  This is an automated message from Packmonk Admin Portal. Please do not reply to this email.
                </p>
              </div>
            `,
            text: `Click this link to reset your password (valid for 24 hours): ${resetLink}\n\nIf you did not request this, please ignore.`,
          };

          const result = await transporter.sendMail(mailOptions);
          console.log('[sendPasswordResetEmail] Email sent successfully:', {
            to: email,
            messageId: result.messageId,
            response: result.response,
          });
        } catch (emailError: any) {
          console.error('[sendPasswordResetEmail] Email sending failed:', {
            code: emailError.code,
            message: emailError.message,
            command: emailError.command,
            response: emailError.response,
          });

          // Log but don't expose the error to the client for security
          // Still return success to avoid revealing whether user exists
          console.warn('[sendPasswordResetEmail] Email delivery error - will continue to return success for security');
        }
      } catch (linkError: any) {
        console.error('[sendPasswordResetEmail] Failed to generate reset link:', {
          code: linkError.code,
          message: linkError.message,
        });
        // Continue - still return success to client
      }
    }

    // Always return success message for security (don't confirm if user exists)
    return {
      success: true,
      message: 'If an account exists with this email, a password reset link has been sent.',
    };
  } catch (error: any) {
    console.error('[sendPasswordResetEmail] Unexpected error:', {
      code: error.code,
      message: error.message,
      stack: error.stack,
    });

    // Don't expose specific error details to client
    throw new functions.https.HttpsError(
      'internal',
      'Failed to send password reset email. Please try again later.'
    );
  }
}

// HTTP function with explicit CORS handling (works better with modern Firebase)
export const sendPasswordResetEmailHttp = functions
  .runWith({
    timeoutSeconds: 60,
    memory: '256MB',
  })
  .https.onRequest(async (req, res) => {
    // Handle CORS preflight
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.status(204).send('');
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method Not Allowed' });
      return;
    }

    try {
      const { email } = req.body;
      const result = await handlePasswordResetEmail(email);
      res.status(200).json(result);
    } catch (error: any) {
      console.error('[sendPasswordResetEmail] HTTP handler error:', error);
      
      if (error instanceof functions.https.HttpsError) {
        res.status(400).json({
          success: false,
          error: error.message,
          code: error.code,
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Internal server error',
        });
      }
    }
  });

// Keep the old callable function for backward compatibility
// (uses the same handler, but wrapped for onCall)
export const sendPasswordResetEmail = functions
  .runWith({
    timeoutSeconds: 60,
    memory: '256MB',
    enforceAppCheck: false,
  })
  .https.onCall(async (data: any, context) => {
    const { email } = data;
    return handlePasswordResetEmail(email);
  });

/**
 * HTTP endpoint for testing password reset
 */
export const testPasswordReset = functions.https.onRequest(
  async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'POST');
    res.set('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.status(204).send('');
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method Not Allowed' });
      return;
    }

    const { email } = req.body;

    if (!email) {
      res.status(400).json({ error: 'Missing email parameter' });
      return;
    }

    try {
      const result = await admin.auth().generatePasswordResetLink(email);
      res.status(200).json({
        success: true,
        message: 'Password reset link generated',
        link: result,
        note: 'This link is valid for 24 hours',
      });
    } catch (error: any) {
      console.error('Test password reset failed:', error);
      if (error.code === 'auth/user-not-found') {
        res.status(200).json({
          success: false,
          message: 'User not found',
        });
      } else {
        res.status(500).json({ error: 'Failed to generate reset link' });
      }
    }
  }
);

// ============================================================================
// PHONE OTP PASSWORD RECOVERY FOR ADMIN PORTAL (LEGACY - KEPT AS FALLBACK)
// ============================================================================
// 
// These functions are no longer used in the primary UI flow.
// Email-based password reset (sendPasswordResetEmail) is the primary method.
// These functions are kept deployed for emergency fallback use if needed.
// To re-enable: uncomment the route in admin-portal/src/App.tsx
//
// ============================================================================

import * as crypto from 'crypto';

const db = admin.firestore();
const RECOVERY_SESSION_TTL_MINUTES = 15;
const RECOVERY_TOKEN_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 3;
const OTP_ATTEMPTS_COOLDOWN_SECONDS = 30;
const PHONE_OTP_MAX_PER_DAY = 5;
const PHONE_OTP_COOLDOWN_SECONDS = 30;

interface RecoverySession {
  phone: string;
  hashedPhone: string;
  uid?: string;
  email?: string;
  otpAttempts: number;
  otpLastAttempt: number | null;
  verified: boolean;
  createdAt: number;
  expiresAt: number;
  dummySession?: boolean;
}

interface RecoveryToken {
  uid: string;
  email: string;
  phone: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

function generateId(): string {
  return crypto.randomBytes(16).toString('hex');
}

function hashPhone(phone: string): string {
  return crypto.createHash('sha256').update(phone).digest('hex');
}

function hashEmail(email: string): string {
  return crypto.createHash('sha256').update(email).digest('hex');
}

/**
 * Check if admin account exists for the given phone number.
 * Returns the UID if found, or undefined if not found.
 * This query requires a Firestore index on users collection with phone field.
 */
async function findAdminByPhone(phone: string): Promise<string | undefined> {
  try {
    // Query Firestore for users with this phone and admin role
    const snapshot = await db
      .collection('users')
      .where('phone', '==', phone)
      .where('role', '==', 'admin')
      .limit(1)
      .get();

    if (!snapshot.empty) {
      const doc = snapshot.docs[0];
      const uid = doc.id;
      
      // Double-check the user has admin claim in Firebase Auth
      try {
        const userRecord = await admin.auth().getUser(uid);
        const customClaims = userRecord.customClaims || {};
        if (customClaims.admin === true) {
          console.log('[findAdminByPhone] Found admin with phone:', phone, 'uid:', uid);
          return uid;
        }
      } catch (err) {
        console.warn('[findAdminByPhone] Could not verify admin claim for uid:', uid, err);
      }
    }
    
    return undefined;
  } catch (err: any) {
    console.error('[findAdminByPhone] Error querying Firestore:', err);
    // If query fails, assume user not found (don't leak error details)
    return undefined;
  }
}

/**
 * Get admin user details (email, etc.) for a given UID.
 */
async function getAdminByUid(uid: string): Promise<{ email: string; phone: string } | null> {
  try {
    const userRecord = await admin.auth().getUser(uid);
    if (!userRecord.email) {
      return null;
    }
    
    // Optionally verify role in Firestore
    const userDoc = await db.collection('users').doc(uid).get();
    if (userDoc.exists) {
      const data = userDoc.data() as any;
      if (data?.role === 'admin' && data?.phone) {
        return {
          email: userRecord.email,
          phone: data.phone,
        };
      }
    }
    
    return null;
  } catch (err: any) {
    console.error('[getAdminByUid] Error:', err);
    return null;
  }
}

/**
 * Check phone OTP rate limiting (max 5 per 24 hours).
 */
async function checkPhoneRateLimit(phone: string): Promise<{ allowed: boolean; nextRetryAfter?: number }> {
  const now = Date.now();
  const key = `attempts-${phone}`;
  const doc = await db.collection('recoveryPhoneAttempts').doc(key).get();
  
  if (!doc.exists) {
    return { allowed: true };
  }
  
  const data = doc.data() as any;
  const attempts = (data.attempts || []) as number[];
  
  // Filter out attempts older than 24 hours
  const recentAttempts = attempts.filter((t) => now - t < 24 * 60 * 60 * 1000);
  
  if (recentAttempts.length >= PHONE_OTP_MAX_PER_DAY) {
    // Find the oldest recent attempt; user can retry after 24h from that
    const oldestAttempt = recentAttempts[0];
    const nextRetryAfter = oldestAttempt + 24 * 60 * 60 * 1000;
    return { allowed: false, nextRetryAfter };
  }
  
  // Check cooldown: no OTP requests within 30 seconds of the last one
  if (recentAttempts.length > 0) {
    const lastAttempt = recentAttempts[recentAttempts.length - 1];
    if (now - lastAttempt < PHONE_OTP_COOLDOWN_SECONDS * 1000) {
      const nextRetryAfter = lastAttempt + PHONE_OTP_COOLDOWN_SECONDS * 1000;
      return { allowed: false, nextRetryAfter };
    }
  }
  
  return { allowed: true };
}

/**
 * Record a phone OTP attempt for rate limiting.
 */
async function recordPhoneOtpAttempt(phone: string): Promise<void> {
  const now = Date.now();
  const key = `attempts-${phone}`;
  const expiresAt = now + 24 * 60 * 60 * 1000;
  
  await db.collection('recoveryPhoneAttempts').doc(key).set(
    {
      attempts: admin.firestore.FieldValue.arrayUnion([now]),
      ttl: new admin.firestore.Timestamp(Math.floor(expiresAt / 1000), 0),
    },
    { merge: true }
  );
}

/**
 * Callable Function: Lookup Admin by Phone
 * 
 * First step of password recovery: user provides phone number.
 * Always returns a recovery session ID (never reveals if phone exists).
 * If phone belongs to admin, creates a real session linked to uid.
 * If phone doesn't exist or isn't admin, creates a dummy session (OTP will fail later).
 */
export const lookupAdminByPhone = functions
  .runWith({
    timeoutSeconds: 10,
    memory: '256MB',
    enforceAppCheck: false,
  })
  .https.onCall(async (data: any, context) => {
    const { phone } = data;
    
    console.log('[lookupAdminByPhone] Recovery lookup for phone:', phone);
    
    if (!phone || typeof phone !== 'string') {
      throw new functions.https.HttpsError('invalid-argument', 'Phone number is required');
    }
    
    // Normalize phone format (remove non-digits, accept E.164 or 10-digit)
    const cleanPhone = phone.replace(/\D/g, '');
    const e164Phone = cleanPhone.length === 10 ? `+91${cleanPhone}` : `+${cleanPhone}`;
    
    if (!/^\+\d{10,15}$/.test(e164Phone)) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid phone number format');
    }
    
    const recoverySessionId = generateId();
    const now = Date.now();
    const expiresAt = now + RECOVERY_SESSION_TTL_MINUTES * 60 * 1000;
    
    // Try to find admin account
    const uid = await findAdminByPhone(e164Phone);
    
    if (uid) {
      // Real session: phone belongs to an admin
      console.log('[lookupAdminByPhone] Creating real recovery session for uid:', uid);
      const admin_user = await getAdminByUid(uid);
      
      if (!admin_user) {
        // Shouldn't happen if findAdminByPhone succeeded, but handle it
        console.error('[lookupAdminByPhone] Admin user not found after lookup');
        // Still create dummy session to avoid leaking this inconsistency
        const dummySession: RecoverySession = {
          phone: e164Phone,
          hashedPhone: hashPhone(e164Phone),
          otpAttempts: 0,
          otpLastAttempt: null,
          verified: false,
          createdAt: now,
          expiresAt,
          dummySession: true,
        };
        await db
          .collection('recoveryRecoveries')
          .doc(recoverySessionId)
          .set(dummySession);
        return { recoverySessionId, expiresAt };
      }
      
      const session: RecoverySession = {
        phone: e164Phone,
        hashedPhone: hashPhone(e164Phone),
        uid,
        email: admin_user.email,
        otpAttempts: 0,
        otpLastAttempt: null,
        verified: false,
        createdAt: now,
        expiresAt,
      };
      
      await db
        .collection('recoveryRecoveries')
        .doc(recoverySessionId)
        .set(session);
      
      console.log('[lookupAdminByPhone] Real session created:', recoverySessionId);
    } else {
      // Dummy session: phone not found or not admin (don't reveal which)
      console.log('[lookupAdminByPhone] Creating dummy session (phone not found or not admin)');
      const dummySession: RecoverySession = {
        phone: e164Phone,
        hashedPhone: hashPhone(e164Phone),
        otpAttempts: 0,
        otpLastAttempt: null,
        verified: false,
        createdAt: now,
        expiresAt,
        dummySession: true,
      };
      
      await db
        .collection('recoveryRecoveries')
        .doc(recoverySessionId)
        .set(dummySession);
      
      console.log('[lookupAdminByPhone] Dummy session created:', recoverySessionId);
    }
    
    return {
      recoverySessionId,
      expiresAt,
    };
  });

/**
 * Callable Function: Send Admin Phone OTP
 * 
 * Second step: send OTP to the phone number from the recovery session.
 * Rate-limited to 5 per phone per 24h with 30s cooldown.
 */
export const sendAdminPhoneOtp = functions
  .runWith({
    timeoutSeconds: 30,
    memory: '256MB',
    enforceAppCheck: false,
  })
  .https.onCall(async (data: any, context) => {
    const { recoverySessionId } = data;
    
    console.log('[sendAdminPhoneOtp] OTP send requested for session:', recoverySessionId);
    
    if (!recoverySessionId || typeof recoverySessionId !== 'string') {
      throw new functions.https.HttpsError('invalid-argument', 'Recovery session ID is required');
    }
    
    // Fetch recovery session
    const sessionDoc = await db
      .collection('recoveryRecoveries')
      .doc(recoverySessionId)
      .get();
    
    if (!sessionDoc.exists) {
      console.warn('[sendAdminPhoneOtp] Session not found:', recoverySessionId);
      throw new functions.https.HttpsError('not-found', 'Recovery session not found');
    }
    
    const session = sessionDoc.data() as RecoverySession;
    const now = Date.now();
    
    // Check expiration
    if (session.expiresAt <= now) {
      console.warn('[sendAdminPhoneOtp] Session expired:', recoverySessionId);
      throw new functions.https.HttpsError('failed-precondition', 'Recovery session expired');
    }
    
    // Check if already verified (don't re-send)
    if (session.verified) {
      console.warn('[sendAdminPhoneOtp] Session already verified:', recoverySessionId);
      throw new functions.https.HttpsError('failed-precondition', 'OTP already verified');
    }
    
    // Rate limiting: check phone-level limits
    const rateCheck = await checkPhoneRateLimit(session.phone);
    if (!rateCheck.allowed) {
      console.warn('[sendAdminPhoneOtp] Rate limit exceeded for phone:', session.phone);
      throw new functions.https.HttpsError(
        'resource-exhausted',
        'Too many OTP requests. Please try again later.'
      );
    }
    
    // Check session-level cooldown: don't allow OTP resend within 30s
    if (
      session.otpLastAttempt &&
      now - session.otpLastAttempt < PHONE_OTP_COOLDOWN_SECONDS * 1000
    ) {
      const nextRetry = session.otpLastAttempt + PHONE_OTP_COOLDOWN_SECONDS * 1000;
      console.log('[sendAdminPhoneOtp] Session cooldown in effect, next retry at:', new Date(nextRetry));
      throw new functions.https.HttpsError(
        'failed-precondition',
        'Please wait before requesting another OTP'
      );
    }
    
    // For dummy sessions, don't actually send OTP (but pretend to succeed)
    if (session.dummySession) {
      console.log('[sendAdminPhoneOtp] Dummy session: skipping OTP send');
      // Record attempt for rate limiting
      await recordPhoneOtpAttempt(session.phone);
      
      // Update session with attempt timestamp (but not in dummy, to maintain consistency)
      const nextRetryAt = now + PHONE_OTP_COOLDOWN_SECONDS * 1000;
      return {
        sent: true,
        attemptsRemaining: PHONE_OTP_MAX_PER_DAY - 1,
        nextRetryAfter: nextRetryAt,
      };
    }
    
    // Real session: generate OTP and send via Firebase Phone Auth
    // For now, we generate a 6-digit OTP and would send via Firebase's phone auth
    // In production, this would call Firebase's phone verification API
    // For testing, we'll generate one and log it (never expose to client)
    
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    console.log('[sendAdminPhoneOtp] Generated OTP for phone:', session.phone, 'OTP:', otp);
    
    // Store OTP in Firestore (will be used to verify)
    // In a real implementation, you'd use Firebase Phone Auth APIs or an SMS service
    await db
      .collection('recoveryRecoveries')
      .doc(recoverySessionId)
      .update({
        otpLastAttempt: now,
        otpCode: otp, // ONLY stored server-side, never sent to client
      });
    
    // Record phone-level attempt for rate limiting
    await recordPhoneOtpAttempt(session.phone);
    
    // TODO: Send OTP via Firebase Auth or SMS service (Twilio, SNS, etc.)
    // For development, OTP is logged to Cloud Functions logs
    // In production, integrate with:
    // - Firebase Phone Auth: admin.auth().generateSignInWithPhoneNumberLink()
    // - Or third-party SMS: Twilio sendSms(), AWS SNS, etc.
    
    console.log('[sendAdminPhoneOtp] OTP would be sent to:', session.phone);
    
    const nextRetryAt = now + PHONE_OTP_COOLDOWN_SECONDS * 1000;
    return {
      sent: true,
      attemptsRemaining: PHONE_OTP_MAX_PER_DAY,
      nextRetryAfter: nextRetryAt,
    };
  });

/**
 * Callable Function: Verify Admin Phone OTP
 * 
 * Third step: user provides the OTP code.
 * If valid, generates and returns a short-lived recovery token.
 * Enforces max 3 attempts per session.
 */
export const verifyAdminPhoneOtp = functions
  .runWith({
    timeoutSeconds: 10,
    memory: '256MB',
    enforceAppCheck: false,
  })
  .https.onCall(async (data: any, context) => {
    const { recoverySessionId, otp } = data;
    
    console.log('[verifyAdminPhoneOtp] OTP verification for session:', recoverySessionId);
    
    if (!recoverySessionId || !otp || typeof otp !== 'string') {
      throw new functions.https.HttpsError('invalid-argument', 'Session ID and OTP are required');
    }
    
    // Fetch recovery session
    const sessionDoc = await db
      .collection('recoveryRecoveries')
      .doc(recoverySessionId)
      .get();
    
    if (!sessionDoc.exists) {
      console.warn('[verifyAdminPhoneOtp] Session not found:', recoverySessionId);
      throw new functions.https.HttpsError('not-found', 'Recovery session not found');
    }
    
    const session = sessionDoc.data() as any;
    const now = Date.now();
    
    // Check expiration
    if (session.expiresAt <= now) {
      console.warn('[verifyAdminPhoneOtp] Session expired:', recoverySessionId);
      throw new functions.https.HttpsError('failed-precondition', 'Recovery session expired');
    }
    
    // Dummy session: never succeed
    if (session.dummySession) {
      console.warn('[verifyAdminPhoneOtp] Dummy session, rejecting OTP verification');
      // Increment attempts for rate limiting
      await db
        .collection('recoveryRecoveries')
        .doc(recoverySessionId)
        .update({
          otpAttempts: admin.firestore.FieldValue.increment(1),
          otpLastAttempt: now,
        });
      
      throw new functions.https.HttpsError('permission-denied', 'Invalid OTP. Please try again.');
    }
    
    // Check attempt cooldown
    if (
      session.otpLastAttempt &&
      now - session.otpLastAttempt < OTP_ATTEMPTS_COOLDOWN_SECONDS * 1000
    ) {
      console.log('[verifyAdminPhoneOtp] Attempt cooldown in effect');
      throw new functions.https.HttpsError('failed-precondition', 'Please wait before trying again');
    }
    
    // Check max attempts
    if (session.otpAttempts >= OTP_MAX_ATTEMPTS) {
      console.warn('[verifyAdminPhoneOtp] Max OTP attempts exceeded for session:', recoverySessionId);
      throw new functions.https.HttpsError(
        'failed-precondition',
        'Maximum OTP attempts exceeded. Please request a new OTP.'
      );
    }
    
    // Verify OTP code
    if (session.otpCode !== otp) {
      console.warn('[verifyAdminPhoneOtp] Invalid OTP for session:', recoverySessionId);
      const updatedAttempts = session.otpAttempts + 1;
      const attemptsRemaining = OTP_MAX_ATTEMPTS - updatedAttempts;
      
      await db
        .collection('recoveryRecoveries')
        .doc(recoverySessionId)
        .update({
          otpAttempts: updatedAttempts,
          otpLastAttempt: now,
        });
      
      throw new functions.https.HttpsError(
        'permission-denied',
        `Invalid OTP. ${attemptsRemaining} attempts remaining.`
      );
    }
    
    // OTP is valid! Mark session as verified and generate recovery token
    console.log('[verifyAdminPhoneOtp] OTP verified for session:', recoverySessionId);
    
    const tokenId = generateId();
    const tokenExpiresAt = now + RECOVERY_TOKEN_TTL_MINUTES * 60 * 1000;
    
    const token: RecoveryToken = {
      uid: session.uid,
      email: hashEmail(session.email),
      phone: hashPhone(session.phone),
      createdAt: now,
      expiresAt: tokenExpiresAt,
      used: false,
    };
    
    // Store recovery token
    await db
      .collection('recoveryTokens')
      .doc(tokenId)
      .set(token);
    
    // Mark session as verified
    await db
      .collection('recoveryRecoveries')
      .doc(recoverySessionId)
      .update({
        verified: true,
        verifiedAt: now,
      });
    
    console.log('[verifyAdminPhoneOtp] Recovery token generated:', tokenId);
    
    // Return token to client (will be used for password reset)
    return {
      recoveryToken: tokenId,
      expiresAt: tokenExpiresAt,
    };
  });

/**
 * Callable Function: Reset Admin Password
 * 
 * Final step: user provides new password and recovery token.
 * Validates token, updates Firebase Auth password, marks token as used.
 */
export const resetAdminPassword = functions
  .runWith({
    timeoutSeconds: 15,
    memory: '256MB',
    enforceAppCheck: false,
  })
  .https.onCall(async (data: any, context) => {
    const { recoveryToken, newPassword } = data;
    
    console.log('[resetAdminPassword] Password reset with token:', recoveryToken);
    
    if (!recoveryToken || !newPassword || typeof newPassword !== 'string') {
      throw new functions.https.HttpsError('invalid-argument', 'Recovery token and new password are required');
    }
    
    // Password strength validation (must match admin portal requirements)
    const passwordStrengthRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordStrengthRegex.test(newPassword)) {
      throw new functions.https.HttpsError(
        'invalid-argument',
        'Password must be at least 8 characters with uppercase, lowercase, number, and special character'
      );
    }
    
    // Fetch recovery token
    const tokenDoc = await db
      .collection('recoveryTokens')
      .doc(recoveryToken)
      .get();
    
    if (!tokenDoc.exists) {
      console.warn('[resetAdminPassword] Token not found:', recoveryToken);
      throw new functions.https.HttpsError('not-found', 'Recovery token not found');
    }
    
    const token = tokenDoc.data() as any;
    const now = Date.now();
    
    // Check expiration
    if (token.expiresAt <= now) {
      console.warn('[resetAdminPassword] Token expired:', recoveryToken);
      throw new functions.https.HttpsError('failed-precondition', 'Recovery token expired');
    }
    
    // Check if already used
    if (token.used) {
      console.warn('[resetAdminPassword] Token already used:', recoveryToken);
      throw new functions.https.HttpsError('failed-precondition', 'Recovery token already used');
    }
    
    // Update Firebase Auth password
    try {
      console.log('[resetAdminPassword] Updating password for uid:', token.uid);
      await admin.auth().updateUser(token.uid, {
        password: newPassword,
      });
      
      console.log('[resetAdminPassword] Password updated successfully for uid:', token.uid);
      
      // Mark token as used
      await db
        .collection('recoveryTokens')
        .doc(recoveryToken)
        .update({
          used: true,
          usedAt: now,
        });
      
      return {
        success: true,
        message: 'Password has been reset. Please sign in with your new password.',
      };
    } catch (error: any) {
      console.error('[resetAdminPassword] Failed to update password:', error);
      throw new functions.https.HttpsError(
        'internal',
        'Failed to reset password. Please try again.'
      );
    }
  });

// ============================================================================
// SMS + WHATSAPP ORDER NOTIFICATIONS VIA TWILIO
// ============================================================================
//
// Triggers:
//   onOrderCreated  — fires when a new order document is added to 'orders/'
//   onOrderUpdated  — fires when order.status changes
//
// Channel selection:
//   - WhatsApp: used when TWILIO_ORDER_CONTENT_SID is set (upgraded account)
//   - SMS:      used as fallback on Trial accounts (no ContentSid needed)
//
// Credentials are read from process.env (functions/.env for local dev).
// They are NEVER exposed to the React Native client bundle.
// ============================================================================

import * as twilio from 'twilio';
import { twilioConfig, isTwilioConfigured, isWhatsAppConfigured } from './config';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const twilioLib = require('twilio') as (sid: string, token: string) => twilio.Twilio;

// Lazily initialised so the module loads fine even when credentials are absent.
let twilioClient: twilio.Twilio | null = null;

function getTwilioClient(): twilio.Twilio {
  if (!twilioClient) {
    if (!isTwilioConfigured()) {
      throw new Error('Twilio credentials not configured. Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.');
    }
    twilioClient = twilioLib(twilioConfig.accountSid, twilioConfig.authToken);
  }
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  return twilioClient!;
}

function formatWhatsApp(phone: string): string {
  const cleaned = phone.replace(/\s+/g, '');
  return cleaned.startsWith('whatsapp:') ? cleaned : `whatsapp:${cleaned}`;
}

/**
 * Send an SMS message via Twilio.
 * Works on Trial accounts without any ContentSid.
 * Uses the predefined "sms_order_confirmation" template on trial.
 * Returns true on success, false on failure. Never throws.
 */
async function sendSms(to: string, body: string): Promise<boolean> {
  const client = getTwilioClient();
  const from = twilioConfig.smsNumber;
  // Strip any whatsapp: prefix from recipient number
  const toClean = to.replace(/^whatsapp:/, '');
  // Ensure E.164 format with +91 prefix for Indian numbers
  const toE164 = toClean.startsWith('+') ? toClean : `+91${toClean.replace(/\D/g, '').slice(-10)}`;

  try {
    console.log(`[sms] Sending | from: ${from} | to: ${toE164}`);
    const msg = await client.messages.create({
      from,
      to: toE164,
      // Trial accounts require a predefined template slug as the Body value.
      // "sms_order_confirmation" is the only order-related template available.
      // On an upgraded account this can be replaced with a free-form body.
      body: 'sms_order_confirmation',
    });
    console.log(`[sms] ✅ Sent | SID: ${msg.sid} | status: ${msg.status} | to: ${toE164}`);
    return true;
  } catch (err: any) {
    console.error(`[sms] ❌ Failed | to: ${toE164} | code: ${err?.code} | message: ${err?.message}`);
    return false;
  }
}

/**
 * Send a WhatsApp message via Twilio (upgraded accounts only).
 * Requires TWILIO_ORDER_CONTENT_SID to be set.
 * Returns true on success, false on failure. Never throws.
 */
async function sendWhatsApp(
  to: string,
  body: string,
  contentVariables?: Record<string, string>
): Promise<boolean> {
  const client = getTwilioClient();
  const toFormatted = formatWhatsApp(to);
  const from = twilioConfig.whatsappNumber;

  try {
    let msg: { sid: string; status: string };

    if (twilioConfig.orderContentSid && contentVariables) {
      console.log(`[whatsapp] Sending template | from: ${from} | to: ${toFormatted} | contentSid: ${twilioConfig.orderContentSid}`);
      msg = await client.messages.create({
        from,
        to: toFormatted,
        contentSid: twilioConfig.orderContentSid,
        contentVariables: JSON.stringify(contentVariables),
      } as any);
    } else {
      console.log(`[whatsapp] Sending body | from: ${from} | to: ${toFormatted}`);
      msg = await client.messages.create({
        from,
        to: toFormatted,
        body,
      });
    }

    console.log(`[whatsapp] ✅ Sent | SID: ${msg.sid} | status: ${msg.status} | to: ${toFormatted}`);
    return true;
  } catch (err: any) {
    console.error(`[whatsapp] ❌ Failed | to: ${toFormatted} | from: ${from} | code: ${err?.code} | httpStatus: ${err?.status} | message: ${err?.message}`);
    return false;
  }
}

function orderConfirmationMsg(order: any, name: string): string {
  const items = (order.items || [])
    .map((i: any) => `• ${i.name} (x${i.quantity}) — ₹${(i.price * i.quantity).toLocaleString('en-IN')}`)
    .join('\n');

  return `🛍️ *Order Confirmed — Packmonk*

Hi ${name},

Your order has been placed successfully!

📦 *Order ID:* #${(order.orderId || order.id || '').substring(0, 8).toUpperCase()}
📅 *Date:* ${new Date(order.createdAt).toLocaleDateString('en-IN')}

*Items:*
${items}

💰 *Total:* ₹${(order.totalAmount || order.total || 0).toLocaleString('en-IN')}
📍 *Delivery:* ${order.address || '(see order details)'}

⏰ Expected delivery: 12–15 business days

We'll notify you as your order progresses. Thank you for shopping with Packmonk! 🙏`.trim();
}

function adminOrderMsg(order: any, name: string, phone: string): string {
  const items = (order.items || [])
    .map((i: any) => `• ${i.name} (x${i.quantity})`)
    .join('\n');

  return `🔔 *New Order — Packmonk*

Order: #${(order.orderId || order.id || '').substring(0, 8).toUpperCase()}
Customer: ${name}
Phone: ${phone}

${items}

💰 Total: ₹${(order.totalAmount || order.total || 0).toLocaleString('en-IN')}
Payment: ${order.paymentMethod || 'UPI'}
📍 ${order.address || ''}

🕐 ${new Date(order.createdAt).toLocaleString('en-IN')}`.trim();
}

function orderStatusMsg(order: any, name: string, status: string): string {
  const emoji: Record<string, string> = {
    confirmed: '✅', approved: '👍', production: '⚙️', printing: '🖨️',
    dispatched: '🚚', delivered: '🎉',
  };
  const e = emoji[status] || '📢';
  const label = status.charAt(0).toUpperCase() + status.slice(1);

  let msg = `${e} *Order Update — Packmonk*

Hi ${name},

Your order *#${(order.orderId || order.id || '').substring(0, 8).toUpperCase()}* is now *${label}*.`;

  if (status === 'dispatched') msg += '\n\n🚚 Your order is on the way!';
  if (status === 'delivered')  msg += '\n\n🎉 Delivered! Thank you for shopping with Packmonk.';

  return msg.trim();
}

/** Triggered when a new order document is created in Firestore. */
export const onOrderCreated = functions
  .runWith({ timeoutSeconds: 30, memory: '256MB' })
  .firestore.document('orders/{orderId}')
  .onCreate(async (snap, context) => {
    if (!isTwilioConfigured()) {
      console.warn('[onOrderCreated] Twilio not configured — skipping WhatsApp notification');
      return;
    }

    const order = snap.data();
    const orderId = context.params.orderId;
    console.log('[onOrderCreated] New order:', orderId);

    // Fetch customer profile for name & phone.
    // Start with values stored directly on the order document (set by CartContext.placeOrder)
    // so the notification works even if the users/ doc is momentarily unavailable.
    let customerName: string = order.customerName || 'Customer';
    let customerPhone: string | null = order.customerPhone
      ? `+91${order.customerPhone.replace(/\D/g, '').slice(-10)}`
      : null;

    try {
      if (order.userId) {
        const userDoc = await db.collection('users').doc(order.userId).get();
        if (userDoc.exists) {
          const u = userDoc.data() as any;
          // Only override if the order document fields were empty
          if (!customerName || customerName === 'Customer') {
            customerName = u?.name || u?.displayName || 'Customer';
          }
          if (!customerPhone) {
            customerPhone = u?.phone ? `+91${u.phone.replace(/\D/g, '').slice(-10)}` : null;
          }
        }
      }
    } catch (err) {
      console.warn('[onOrderCreated] Could not fetch customer profile:', err);
    }

    const enrichedOrder = { ...order, id: orderId };
    const shortId = (order.orderId || orderId).toString().substring(0, 8).toUpperCase();
    const orderItems = (order.items || [])
      .map((i: any) => `${i.name} x${i.quantity}`)
      .join(', ') || 'items';

    const customerVars = {
      '1': 'Packmonk',
      '2': orderItems,
      '3': '12–15 business days',
      '4': `Order #${shortId}`,
    };

    const adminVars = {
      '1': 'Packmonk',
      '2': orderItems,
      '3': 'soon',
      '4': `Order #${shortId} | Customer: ${customerName} | Phone: ${customerPhone || 'N/A'}`,
    };

    const useWhatsApp = isWhatsAppConfigured();
    console.log(`[onOrderCreated] Channel: ${useWhatsApp ? 'WhatsApp' : 'SMS (trial mode)'}`);

    // Send confirmation to customer
    if (customerPhone) {
      const sent = useWhatsApp
        ? await sendWhatsApp(customerPhone, orderConfirmationMsg(enrichedOrder, customerName), customerVars)
        : await sendSms(customerPhone, orderConfirmationMsg(enrichedOrder, customerName));
      if (!sent) {
        console.error(`[onOrderCreated] Customer notification failed | channel: ${useWhatsApp ? 'whatsapp' : 'sms'} | recipient: ${customerPhone} | order: ${orderId}`);
      }
    } else {
      console.warn('[onOrderCreated] No customer phone — skipping customer notification');
    }

    // Send notification to admin — independent of customer result
    const adminDest = twilioConfig.adminNumber
      ? twilioConfig.adminNumber.replace(/^whatsapp:/, '')
      : null;

    if (adminDest) {
      const sent = useWhatsApp
        ? await sendWhatsApp(adminDest, adminOrderMsg(enrichedOrder, customerName, customerPhone || 'N/A'), adminVars)
        : await sendSms(adminDest, adminOrderMsg(enrichedOrder, customerName, customerPhone || 'N/A'));
      if (!sent) {
        console.error(`[onOrderCreated] Admin notification failed | channel: ${useWhatsApp ? 'whatsapp' : 'sms'} | recipient: ${adminDest} | order: ${orderId}`);
      }
    } else {
      console.warn('[onOrderCreated] No admin number configured — skipping admin notification');
    }
  });

/** Triggered when an order status field changes. */
export const onOrderStatusUpdated = functions
  .runWith({ timeoutSeconds: 30, memory: '256MB' })
  .firestore.document('orders/{orderId}')
  .onUpdate(async (change, context) => {
    if (!isTwilioConfigured()) return;

    const before = change.before.data();
    const after  = change.after.data();

    if (before.status === after.status) return; // No status change

    const orderId = context.params.orderId;
    console.log('[onOrderStatusUpdated]', orderId, ':', before.status, '→', after.status);

    // Start with values on the order document, fall back to users/ lookup
    let customerName: string = after.customerName || 'Customer';
    let customerPhone: string | null = after.customerPhone
      ? `+91${after.customerPhone.replace(/\D/g, '').slice(-10)}`
      : null;

    try {
      if (after.userId) {
        const userDoc = await db.collection('users').doc(after.userId).get();
        if (userDoc.exists) {
          const u = userDoc.data() as any;
          if (!customerName || customerName === 'Customer') {
            customerName = u?.name || u?.displayName || 'Customer';
          }
          if (!customerPhone) {
            customerPhone = u?.phone ? `+91${u.phone.replace(/\D/g, '').slice(-10)}` : null;
          }
        }
      }
    } catch (err) {
      console.warn('[onOrderStatusUpdated] Could not fetch customer:', err);
    }

    if (customerPhone) {
      const useWhatsApp = isWhatsAppConfigured();
      const sent = useWhatsApp
        ? await sendWhatsApp(customerPhone, orderStatusMsg({ ...after, id: orderId }, customerName, after.status))
        : await sendSms(customerPhone, orderStatusMsg({ ...after, id: orderId }, customerName, after.status));
      if (sent) {
        console.log(`[onOrderStatusUpdated] Status update sent via ${useWhatsApp ? 'WhatsApp' : 'SMS'} to: ${customerPhone}`);
      } else {
        console.error(`[onOrderStatusUpdated] Failed to send status update to: ${customerPhone}`);
      }
    }
  });
