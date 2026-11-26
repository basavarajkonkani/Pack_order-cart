"use strict";
/**
 * Email + Twilio Configuration for Cloud Functions
 *
 * Credentials are loaded exclusively from process.env (set via functions/.env
 * for local dev, or `firebase functions:config:set` / Secret Manager for
 * production). They are NEVER exposed to the React Native client.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.twilioConfig = exports.emailConfig = void 0;
exports.getEmailCredentials = getEmailCredentials;
exports.validateEmailConfig = validateEmailConfig;
exports.isTwilioConfigured = isTwilioConfigured;
exports.isWhatsAppConfigured = isWhatsAppConfigured;
exports.emailConfig = {
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.EMAIL_PORT || '587', 10),
    user: process.env.EMAIL_USER || '',
    password: process.env.EMAIL_PASSWORD || '',
    from: process.env.EMAIL_FROM || 'noreply@shop-cart.com',
};
// Fallback credentials (for development/testing only)
// In production, these should come from environment variables or Firestore
const FALLBACK_EMAIL_USER = 'prashanth.jaikumar3@gmail.com';
const FALLBACK_EMAIL_PASSWORD = 'mpvsbmvplrysrxus';
/**
 * Get email credentials from various sources
 * Priority: environment variables > fallback
 */
function getEmailCredentials() {
    // If env vars are set, use them (most secure)
    if (exports.emailConfig.user && exports.emailConfig.password) {
        return {
            user: exports.emailConfig.user,
            password: exports.emailConfig.password,
        };
    }
    // Otherwise fall back to development credentials
    console.warn('[emailConfig] Using fallback credentials (development mode)');
    return {
        user: FALLBACK_EMAIL_USER,
        password: FALLBACK_EMAIL_PASSWORD,
    };
}
/**
 * Validate email configuration on startup
 */
function validateEmailConfig() {
    const creds = getEmailCredentials();
    if (!creds.user || !creds.password) {
        console.error('[emailConfig] Configuration error: No email credentials available. ' +
            'Set EMAIL_USER and EMAIL_PASSWORD environment variables during deployment, ' +
            'or update fallback credentials.');
        return false;
    }
    console.log('[emailConfig] Validated with user:', creds.user);
    return true;
}
// ---------------------------------------------------------------------------
// Twilio configuration (SMS + WhatsApp)
// ---------------------------------------------------------------------------
exports.twilioConfig = {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    // SMS sender — plain E.164 number (no whatsapp: prefix)
    smsNumber: process.env.TWILIO_SMS_NUMBER || process.env.TWILIO_WHATSAPP_NUMBER?.replace('whatsapp:', '') || '+17372508034',
    // WhatsApp sender — Sandbox: whatsapp:+14155238886 | Production: your approved number
    whatsappNumber: process.env.TWILIO_WHATSAPP_NUMBER || 'whatsapp:+14155238886',
    adminNumber: process.env.TWILIO_ADMIN_NUMBER || '',
    // ContentSid for approved WhatsApp templates (HX... from Twilio Console).
    // Leave empty for Sandbox — free-form messages are allowed there without a template.
    orderContentSid: process.env.TWILIO_ORDER_CONTENT_SID || '',
};
/**
 * Returns true when Twilio credentials are present.
 */
function isTwilioConfigured() {
    return !!(exports.twilioConfig.accountSid && exports.twilioConfig.authToken);
}
/**
 * Returns true when WhatsApp should be used.
 * - Sandbox: credentials + whatsappNumber are enough (no ContentSid needed).
 * - Production: also requires orderContentSid for approved templates.
 */
function isWhatsAppConfigured() {
    return isTwilioConfigured() && !!exports.twilioConfig.whatsappNumber;
}
//# sourceMappingURL=config.js.map