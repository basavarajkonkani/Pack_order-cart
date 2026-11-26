/**
 * Payment Service
 * 
 * Main service for handling payment operations.
 * Provides a unified interface for payment processing regardless of gateway.
 */

import { getPaymentGatewayConfig } from './config';
import { PaymentGatewayFactory } from './PaymentGatewayFactory';
import { 
  IPaymentGateway, 
  PaymentRequest, 
  PaymentResponse, 
  PaymentVerification,
  RefundRequest,
  RefundResponse,
  PaymentStatus
} from './types';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { getDb } from '@/lib/firebase';

export class PaymentService {
  private gateway: IPaymentGateway | null = null;
  private initialized = false;

  /**
   * Initialize payment service with configured gateway
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    const config = await getPaymentGatewayConfig();
    
    if (!config.enabled) {
      throw new Error('Payment gateway is disabled');
    }

    // Validate configuration
    const validation = PaymentGatewayFactory.validateConfig(config);
    if (!validation.valid) {
      console.warn('Payment gateway configuration issues:', validation.errors);
      // Use manual gateway as fallback
      config.gateway = 'manual';
    }

    this.gateway = PaymentGatewayFactory.createGateway(config);
    this.initialized = true;
  }

  /**
   * Create and initialize a payment
   */
  async createPayment(request: PaymentRequest): Promise<PaymentResponse> {
    await this.initialize();

    if (!this.gateway) {
      throw new Error('Payment gateway not initialized');
    }

    // Save payment initiation to Firestore
    await this.savePaymentRecord(request.orderId, {
      paymentId: '',
      status: 'pending',
      amount: request.amount,
      currency: request.currency,
      customer: request.customer,
      createdAt: serverTimestamp(),
    });

    // Initialize payment with gateway
    const response = await this.gateway.initializePayment(request);

    // Update payment record with gateway response
    if (response.success && response.paymentId) {
      await this.updatePaymentRecord(request.orderId, {
        paymentId: response.paymentId,
        status: response.status,
        gatewayResponse: response.gatewayResponse,
        updatedAt: serverTimestamp(),
      });
    }

    return response;
  }

  /**
   * Verify payment after completion
   */
  async verifyPayment(verification: PaymentVerification): Promise<PaymentResponse> {
    await this.initialize();

    if (!this.gateway) {
      throw new Error('Payment gateway not initialized');
    }

    const response = await this.gateway.verifyPayment(verification);

    // Update payment status in Firestore
    await this.updatePaymentRecord(verification.orderId, {
      status: response.status,
      verifiedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Update order status based on payment status
    if (response.status === 'success') {
      await this.updateOrderPaymentStatus(verification.orderId, 'paid');
    } else if (response.status === 'failed') {
      await this.updateOrderPaymentStatus(verification.orderId, 'failed');
    }

    return response;
  }

  /**
   * Get payment status
   */
  async getPaymentStatus(orderId: string): Promise<PaymentStatus> {
    const paymentDoc = await getDoc(doc(getDb(), 'payments', orderId));
    
    if (!paymentDoc.exists()) {
      return 'pending';
    }

    return paymentDoc.data().status as PaymentStatus;
  }

  /**
   * Process refund
   */
  async processRefund(request: RefundRequest): Promise<RefundResponse> {
    await this.initialize();

    if (!this.gateway) {
      throw new Error('Payment gateway not initialized');
    }

    const response = await this.gateway.processRefund(request);

    // Save refund record
    if (response.success) {
      await this.saveRefundRecord(request.orderId, {
        refundId: response.refundId,
        paymentId: request.paymentId,
        amount: response.amount,
        reason: request.reason,
        status: response.status,
        createdAt: serverTimestamp(),
      });

      // Update order status
      await this.updateOrderPaymentStatus(request.orderId, 'refunded');
    }

    return response;
  }

  /**
   * Save payment record to Firestore
   */
  private async savePaymentRecord(orderId: string, data: any): Promise<void> {
    await setDoc(doc(getDb(), 'payments', orderId), data, { merge: true });
  }

  /**
   * Update payment record in Firestore
   */
  private async updatePaymentRecord(orderId: string, data: any): Promise<void> {
    await updateDoc(doc(getDb(), 'payments', orderId), data);
  }

  /**
   * Save refund record to Firestore
   */
  private async saveRefundRecord(orderId: string, data: any): Promise<void> {
    const refundId = data.refundId || `refund_${Date.now()}`;
    await setDoc(doc(getDb(), 'refunds', refundId), {
      orderId,
      ...data,
    });
  }

  /**
   * Update order payment status
   */
  private async updateOrderPaymentStatus(orderId: string, paymentStatus: string): Promise<void> {
    // Find order by orderId
    const orderDoc = await getDoc(doc(getDb(), 'orders', orderId));
    
    if (orderDoc.exists()) {
      await updateDoc(doc(getDb(), 'orders', orderId), {
        paymentStatus,
        updatedAt: serverTimestamp(),
      });
    }
  }
}

// Export singleton instance
export const paymentService = new PaymentService();
