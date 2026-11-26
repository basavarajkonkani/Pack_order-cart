/**
 * Payment Hook
 * 
 * React hook for payment operations in the app
 */

import { useState, useCallback } from 'react';
import { paymentService, PaymentRequest, PaymentResponse, PaymentVerification } from '@/lib/payment';

export interface UsePaymentReturn {
  initiatePayment: (request: PaymentRequest) => Promise<PaymentResponse>;
  verifyPayment: (verification: PaymentVerification) => Promise<PaymentResponse>;
  getPaymentStatus: (orderId: string) => Promise<string>;
  loading: boolean;
  error: string | null;
}

export function usePayment(): UsePaymentReturn {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initiatePayment = useCallback(async (request: PaymentRequest): Promise<PaymentResponse> => {
    setLoading(true);
    setError(null);

    try {
      const response = await paymentService.createPayment(request);
      
      if (!response.success) {
        setError(response.error?.message || 'Payment initiation failed');
      }

      return response;
    } catch (err: any) {
      const errorMessage = err.message || 'Failed to initiate payment';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const verifyPayment = useCallback(async (verification: PaymentVerification): Promise<PaymentResponse> => {
    setLoading(true);
    setError(null);

    try {
      const response = await paymentService.verifyPayment(verification);
      
      if (!response.success) {
        setError(response.error?.message || 'Payment verification failed');
      }

      return response;
    } catch (err: any) {
      const errorMessage = err.message || 'Failed to verify payment';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const getPaymentStatus = useCallback(async (orderId: string): Promise<string> => {
    try {
      const status = await paymentService.getPaymentStatus(orderId);
      return status;
    } catch (err: any) {
      setError(err.message || 'Failed to get payment status');
      throw err;
    }
  }, []);

  return {
    initiatePayment,
    verifyPayment,
    getPaymentStatus,
    loading,
    error,
  };
}
