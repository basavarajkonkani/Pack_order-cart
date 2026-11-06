/**
 * Shared input-validation helpers for the buyer app.
 *
 * Kept dependency-free (plain regexes) so they can be reused across screens
 * and unit-tested under Node if needed. GST and email are optional fields —
 * blank values are allowed, but anything provided must match the format.
 */

/** Indian 10-digit mobile number (starts 6-9). */
export const PHONE_REGEX = /^[6-9]\d{9}$/;

/** Standard email format check. */
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * GST Identification Number (GSTIN), 15 chars:
 *   2 state-code digits + 5 PAN letters + 4 PAN digits + 1 entity letter
 *   + 'Z' + 1 checksum char.
 */
export const GST_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/** True for a non-empty, well-formed email. Blank is treated as valid (optional). */
export function isValidEmail(value: string): boolean {
  const v = value.trim();
  return v === '' || EMAIL_REGEX.test(v);
}

/** True for a 10-digit Indian mobile number. */
export function isValidPhone(value: string): boolean {
  return PHONE_REGEX.test(value.trim());
}

/** GSTIN is optional — blank is allowed, but a non-empty value must be valid. */
export function isValidGst(value: string): boolean {
  const v = value.trim();
  return v === '' || GST_REGEX.test(v);
}
