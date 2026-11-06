/**
 * Shared Firestore domain types.
 *
 * These mirror the schema written by the Buyer App (see Shop-Cart-Flow/lib
 * and Shop-Cart-Flow/context) so the Admin Portal reads/writes the exact
 * same collections and fields. Do not rename fields here without updating
 * the Buyer App too.
 */

// ---------------------------------------------------------------------------
// products/{productId}
// ---------------------------------------------------------------------------

export interface StockSize {
  code: string;
  label: string;
  weight: string;
  pricePerPiece: number;
}

export interface ProductColor {
  name: string;
  hexCode?: string; // Optional hex color code for display
  available: boolean;
}

// ---------------------------------------------------------------------------
// Per-product delivery + printing configuration (Admin Portal writes these;
// Buyer App reads them to render the "Delivery Information" section).
// Both are optional so legacy product docs keep working — the Buyer App
// falls back to the old hardcoded behaviour when they are absent.
// ---------------------------------------------------------------------------

export type DeliveryDurationUnit = 'minutes' | 'hours' | 'days';

export type DeliveryOption =
  | 'within_60_minutes'
  | 'within_24_hours'
  | 'within_7_days'
  | 'within_15_days'
  | 'within_20_days'
  | 'custom';

export interface CustomDeliveryDuration {
  value: number;
  unit: DeliveryDurationUnit;
}

export interface DeliveryInformation {
  /** Master toggle. When false the Buyer App hides the delivery line entirely. */
  enabled: boolean;
  option: DeliveryOption;
  /** Customer-facing delivery message, used especially for the "custom" option. */
  description?: string;
  /** Present only when option === 'custom'. */
  customDuration?: CustomDeliveryDuration;
}

export type PrintingType = 'plain_pouches' | 'custom_printed' | 'other';

export interface PrintingDescription {
  type: PrintingType;
  /** Custom description shown in the Buyer App when type === 'other'. */
  customText?: string;
}

export interface Product {
  id: string;
  name: string;
  desc: string;
  /** Storage download URL(s). Buyer App also ships bundled local fallback images by id. */
  imageUrl?: string;
  imageUrls?: string[];
  videoUrl?: string;
  size: 'Small' | 'Medium' | 'Large';
  micron: number;
  material: string;
  sealing: string;
  heatResistance: string;
  moq: number;
  inStock: boolean;
  sizes: StockSize[];
  /** Available color variants for this product */
  colors?: ProductColor[];
  /** Category id, references categories/{categoryId}. Optional for legacy docs. */
  categoryId?: string;
  /** Admin-controlled visibility toggle. Hidden products are excluded from the Buyer App catalog. */
  visible?: boolean;
  discountPercent?: number;
  sortOrder?: number;
  /** Admin-configured delivery information shown in the Buyer App. */
  delivery?: DeliveryInformation;
  /** Admin-configured printing/product description shown in the Buyer App. */
  printing?: PrintingDescription;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------------------------------------------------------------------------
// categories/{categoryId}
// ---------------------------------------------------------------------------

export interface Category {
  id: string;
  name: string;
  description?: string;
  imageUrl?: string;
  enabled: boolean;
  sortOrder?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------------------------------------------------------------------------
// orders/{orderId}
// ---------------------------------------------------------------------------

export type PouchType = 'plain' | 'printed' | 'kraft';
export type WindowOption = 'with' | 'without';
export type MaterialType = 'metalised' | 'non-metalised';
export type Capacity = '50g' | '100g' | '250g' | '500g' | '1kg';

export type OrderStatus =
  | 'confirmed'
  | 'approved'
  | 'production'
  | 'printing'
  | 'dispatched'
  | 'delivered';

export interface OrderItem {
  id: string;
  kind?: 'custom' | 'stock';
  quantity: number;
  price: number;
  pouchType?: PouchType;
  windowOption?: WindowOption;
  materialType?: MaterialType;
  capacity?: Capacity;
  pouchSize?: string;
  /** Artwork / reference file the buyer uploaded for printed pouches. */
  artworkUrl?: string;
  artworkName?: string;
  artworkSize?: number;
  productId?: string;
  productName?: string;
  productColor?: string; // Selected color for products with color variants
  sizeCode?: string;
  sizeLabel?: string;
  sizeWeight?: string;
  pricePerPiece?: number;
}

export interface Order {
  id: string;
  orderId: string;
  userId: string;
  /** Customer contact information captured at order time */
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  items: OrderItem[];
  total: number;
  subtotal?: number;
  gstPercentage?: number;
  gstAmount?: number;
  totalAmount?: number;
  gstin?: string;
  businessName?: string;
  address: string;
  gstNumber: string;
  paymentMethod: string;
  createdAt: string;
  status: OrderStatus;
  /** Admin-set courier tracking number, surfaced on the Buyer App order tracking screen. */
  trackingNumber?: string;
  courierName?: string;
  updatedAt?: unknown;
}

// ---------------------------------------------------------------------------
// users/{uid}
// ---------------------------------------------------------------------------

export interface Address {
  id: string;
  label: string;
  /** House / Flat / Building Number (required). */
  buildingNumber: string;
  /** Street Address 1 (required). */
  streetAddress1: string;
  /** Street Address 2 (optional). */
  streetAddress2?: string;
  /** Area / Locality (required). */
  area: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
  /** Legacy single-line street field for addresses saved before the structured form. */
  line1?: string;
}

export interface UserProfile {
  uid: string;
  name?: string;
  email?: string;
  phone?: string;
  company?: string;
  gstNumber?: string;
  registeredAddress?: string;
  addresses?: Address[];
  wishlist?: string[];
  role: 'customer' | 'admin';
  createdAt?: unknown;
}

// ---------------------------------------------------------------------------
// packagingRequests/{requestId} — Custom Packaging module (design assistance
// requests submitted from the Buyer App's Design Assistance screen).
// ---------------------------------------------------------------------------

export type PackagingRequestStatus = 'new' | 'in_review' | 'in_progress' | 'completed' | 'rejected';

export interface PackagingRequest {
  id: string;
  userId: string;
  customerName?: string;
  service: string;
  message?: string;
  artworkUrls?: string[];
  notes?: string;
  status: PackagingRequestStatus;
  createdAt: unknown;
  updatedAt?: unknown;
}

// ---------------------------------------------------------------------------
// notifications/{notificationId} — Admin-sent notifications/promotions.
// ---------------------------------------------------------------------------

export type NotificationType = 'order_update' | 'promotional' | 'general';

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  type: NotificationType;
  /** Empty/undefined targetUserId = broadcast to all customers. */
  targetUserId?: string;
  createdAt: unknown;
}

// ---------------------------------------------------------------------------
// settings/store — singleton doc for company/tax/shipping/payment settings.
// ---------------------------------------------------------------------------

export interface StoreSettings {
  companyName: string;
  companyEmail?: string;
  companyPhone?: string;
  companyAddress?: string;
  gstNumber?: string;
  taxPercent: number;
  shippingFlatRate: number;
  freeShippingThreshold?: number;
  paymentMethods: {
    upi: boolean;
    bankTransfer: boolean;
    creditTerms: boolean;
  };
  updatedAt?: unknown;
}

// ---------------------------------------------------------------------------
// business_settings/info — singleton doc for GST business details
// ---------------------------------------------------------------------------

export interface BusinessSettings {
  gstin: string;
  businessName: string;
  legalName: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstPercentage: number;
  updatedAt?: unknown;
}

// ---------------------------------------------------------------------------
// printedPouchPricing/current — singleton doc for Printed Customized Pouch
// pricing. Admin Portal writes it; Buyer App reads it in real-time.
// ---------------------------------------------------------------------------

export interface PrintedPouchCombinationPrices {
  noWindowNonMetal: number;
  noWindowMetal: number;
  windowNonMetal: number;
  windowMetal: number;
}

export interface PrintedPouchPricingDoc {
  /** Price per piece for each window × material combination */
  combinations: PrintedPouchCombinationPrices;
  capacityMultipliers: {
    '50g': number;
    '100g': number;
    '250g': number;
    '500g': number;
    '1kg': number;
  };
  minOrderQuantity: number;
  updatedAt?: unknown;
}
