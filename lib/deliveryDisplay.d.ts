import type { StockProduct } from '@/constants/stockProducts';

/**
 * Returns the customer-facing delivery message, or `null` when the delivery
 * line should be hidden (admin disabled it, or the custom message is empty).
 * Legacy products without a `delivery` field fall back to "Ships within 24 hours".
 */
export function getDeliveryDisplayText(product: StockProduct): string | null;

/**
 * Returns the customer-facing printing/product description. Legacy products
 * (no `printing` field) infer it from the product name.
 */
export function getPrintingDisplayText(product: StockProduct): string;
