// Pure, dependency-free helpers that turn admin-configured product delivery +
// printing fields into customer-facing strings.
//
// Deliberately free of React Native / Firebase imports so they can be
// unit-tested directly under Node (see tests/unit/delivery-display.test.mjs).
// This module is the single source of truth for the display logic — the app
// imports it via lib/products.ts (typed re-export) and tests import it here.

const PREDEFINED_DELIVERY_LABELS = {
  within_60_minutes: 'Ships within 60 minutes',
  within_24_hours: 'Ships within 24 hours',
  within_7_days: 'Ships within 7 days',
  within_15_days: 'Ships within 15 days',
  within_20_days: 'Ships within 20 days',
};

/**
 * Returns the customer-facing delivery message, or `null` when the delivery
 * line should be hidden (admin disabled it, or the custom message is empty).
 *
 * Legacy products without a `delivery` field fall back to "Ships within 24
 * hours", preserving the old hardcoded behaviour so existing products keep
 * displaying correctly.
 *
 * @param {{ delivery?: { enabled?: boolean, option?: string, description?: string, customDuration?: { value: number, unit: string } } }} product
 * @returns {string | null}
 */
export function getDeliveryDisplayText(product) {
  const delivery = product?.delivery;
  // Legacy products have no delivery fields — preserve the old hardcoded
  // "Ships within 24 hours" behaviour.
  if (!delivery) return 'Ships within 24 hours';
  // Admin disabled delivery information for this product — hide it entirely.
  if (!delivery.enabled) return null;

  if (delivery.option === 'custom') {
    // Prefer the admin-authored customer-facing message.
    if (delivery.description && String(delivery.description).trim()) {
      return String(delivery.description).trim();
    }
    // Fall back to deriving a message from the custom duration if none given.
    if (delivery.customDuration) {
      return `Ships within ${delivery.customDuration.value} ${delivery.customDuration.unit}`;
    }
    return null;
  }

  return PREDEFINED_DELIVERY_LABELS[delivery.option] ?? null;
}

/**
 * Returns the customer-facing printing/product description. Legacy products
 * (no `printing` field) infer it from the product name, matching the old
 * hardcoded behaviour.
 *
 * @param {{ name?: string, printing?: { type?: string, customText?: string } }} product
 * @returns {string}
 */
export function getPrintingDisplayText(product) {
  const printing = product?.printing;
  if (printing) {
    switch (printing.type) {
      case 'plain_pouches':
        return 'Plain pouches without custom printing';
      case 'custom_printed':
        return 'Custom-printed stand-up pouches';
      case 'other':
        return (printing.customText && String(printing.customText).trim()) || '';
      default:
        return '';
    }
  }

  // Legacy fallback: infer from the product name (old hardcoded logic).
  return /printed/i.test(product?.name ?? '')
    ? 'Custom-printed stand-up pouches'
    : 'Plain pouches without custom printing';
}
