/**
 * Email + Twilio Configuration for Cloud Functions
 *
 * Credentials are loaded exclusively from process.env (set via functions/.env
 * for local dev, or `firebase functions:config:set` / Secret Manager for
 * production). They are NEVER exposed to the React Native client.
 */
export declare const emailConfig: {
    host: string;
    port: number;
    user: string;
    password: string;
    from: string;
};
/**
 * Get email credentials from various sources
 * Priority: environment variables > fallback
 */
export declare function getEmailCredentials(): {
    user: string;
    password: string;
};
/**
 * Validate email configuration on startup
 */
export declare function validateEmailConfig(): boolean;
export declare const twilioConfig: {
    accountSid: string;
    authToken: string;
    smsNumber: string;
    whatsappNumber: string;
    adminNumber: string;
    orderContentSid: string;
};
/**
 * Returns true when Twilio credentials are present.
 */
export declare function isTwilioConfigured(): boolean;
/**
 * Returns true when WhatsApp should be used.
 * - Sandbox: credentials + whatsappNumber are enough (no ContentSid needed).
 * - Production: also requires orderContentSid for approved templates.
 */
export declare function isWhatsAppConfigured(): boolean;
//# sourceMappingURL=config.d.ts.map