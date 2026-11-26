/**
 * Manual Payment Gateway
 * 
 * Handles manual payment methods like UPI, Bank Transfer, and Credit Terms
 * without an automated gateway. Orders are marked as pending and require
 * admin approval after payment verification.
 */

import { 
  IPaymentGateway, 
  PaymentRequest, 
  PaymentResponse, 
  PaymentVerification,
  RefundRequest,
  RefundResponse 
} from '../types';

export class ManualGateway implements IPaymentGateway {
  async initializePayment(request: PaymentRequest): Promise<PaymentResponse> {
    // For manual payments, we just create a pending payment record
    // The actual payment happens outside the app (UPI transfer, bank transfer, etc.)
    
    return {
      success: true,
      orderId: request.orderId,
      paymentId: `MANUAL_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      status: 'pending',
      gatewayResponse: {
        message: 'Payment initiated. Please complete the payment using your chosen method.',
        instructions: this.getPaymentInstructions(request),
      },
    };
  }

  async verifyPayment(verification: PaymentVerification): Promise<PaymentResponse> {
    // Manual verification - admin needs to confirm payment receipt
    return {
      success: true,
      orderId: verification.orderId,
      paymentId: verification.paymentId,
      status: 'pending', // Remains pending until admin confirms
    };
  }

  async getPaymentStatus(paymentId: string): Promise<PaymentResponse> {
    // Check Firestore for admin-updated payment status
    // This is a placeholder - implement actual Firestore query
    return {
      success: true,
      orderId: '',
      paymentId,
      status: 'pending',
    };
  }

  async processRefund(request: RefundRequest): Promise<RefundResponse> {
    // Manual refund - creates a refund request for admin to process
    return {
      success: true,
      refundId: `REFUND_${Date.now()}`,
      amount: request.amount,
      status: 'pending',
    };
  }

  private getPaymentInstructions(request: PaymentRequest): string {
    // TODO: Fetch actual payment details from business settings
    return `
Order ID: ${request.orderId}
Amount: ₹${(request.amount / 100).toFixed(2)}

Payment Methods:
1. UPI: Pay to VPA (will be configured)
2. Bank Transfer: 
   - Account Number: (will be configured)
   - IFSC: (will be configured)
   - Beneficiary: (will be configured)

Please include Order ID in payment reference.
    `.trim();
  }
}
