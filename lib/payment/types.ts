/**
 * Payment Gateway Types
 * 
 * This file defines types for payment gateway integration.
 * Supports multiple payment providers through a unified interface.
 */

export type PaymentGatewayType = 
  | 'razorpay'
  | 'stripe'
  | 'payu'
  | 'paytm'
  | 'phonepe'
  | 'cashfree'
  | 'instamojo'
  | 'manual'; // For UPI/Bank transfer without gateway

export type PaymentStatus = 
  | 'pending'
  | 'processing'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export type PaymentMethod = 
  | 'upi'
  | 'card'
  | 'netbanking'
  | 'wallet'
  | 'credit'
  | 'bank_transfer';

export interface PaymentGatewayConfig {
  gateway: PaymentGatewayType;
  enabled: boolean;
  // Gateway credentials (to be filled from Firebase config or env)
  apiKey?: string;
  apiSecret?: string;
  merchantId?: string;
  // Test mode configuration
  testMode: boolean;
  // Supported payment methods for this gateway
  supportedMethods: PaymentMethod[];
  // Gateway specific settings
  settings?: Record<string, any>;
}

export interface PaymentRequest {
  orderId: string;
  amount: number; // In paise/cents
  currency: string;
  customer: {
    name: string;
    email?: string;
    phone: string;
  };
  description?: string;
  metadata?: Record<string, any>;
}

export interface PaymentResponse {
  success: boolean;
  paymentId?: string;
  orderId: string;
  status: PaymentStatus;
  gatewayResponse?: any;
  error?: {
    code: string;
    message: string;
  };
}

export interface PaymentVerification {
  paymentId: string;
  orderId: string;
  signature?: string;
  status: PaymentStatus;
}

export interface RefundRequest {
  paymentId: string;
  orderId: string;
  amount?: number; // If not provided, full refund
  reason?: string;
}

export interface RefundResponse {
  success: boolean;
  refundId?: string;
  amount?: number;
  status: string;
  error?: {
    code: string;
    message: string;
  };
}

/**
 * Payment Gateway Interface
 * All payment gateways must implement this interface
 */
export interface IPaymentGateway {
  /**
   * Initialize payment with gateway
   */
  initializePayment(request: PaymentRequest): Promise<PaymentResponse>;

  /**
   * Verify payment after completion
   */
  verifyPayment(verification: PaymentVerification): Promise<PaymentResponse>;

  /**
   * Get payment status
   */
  getPaymentStatus(paymentId: string): Promise<PaymentResponse>;

  /**
   * Process refund
   */
  processRefund(request: RefundRequest): Promise<RefundResponse>;

  /**
   * Validate webhook signature (for server-side)
   */
  validateWebhook?(payload: any, signature: string): boolean;
}
