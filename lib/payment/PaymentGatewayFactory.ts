/**
 * Payment Gateway Factory
 * 
 * Creates and returns the appropriate payment gateway instance
 * based on configuration.
 */

import { IPaymentGateway, PaymentGatewayConfig } from './types';
import { ManualGateway } from './gateways/ManualGateway';
import { RazorpayGateway } from './gateways/RazorpayGateway';
import { StripeGateway } from './gateways/StripeGateway';

export class PaymentGatewayFactory {
  /**
   * Create payment gateway instance based on configuration
   */
  static createGateway(config: PaymentGatewayConfig): IPaymentGateway {
    switch (config.gateway) {
      case 'razorpay':
        return new RazorpayGateway(config);
      
      case 'stripe':
        return new StripeGateway(config);
      
      case 'payu':
        // TODO: Implement PayU gateway when needed
        throw new Error('PayU gateway not yet implemented. Add PayUGateway.ts');
      
      case 'paytm':
        // TODO: Implement Paytm gateway when needed
        throw new Error('Paytm gateway not yet implemented. Add PaytmGateway.ts');
      
      case 'phonepe':
        // TODO: Implement PhonePe gateway when needed
        throw new Error('PhonePe gateway not yet implemented. Add PhonePeGateway.ts');
      
      case 'cashfree':
        // TODO: Implement Cashfree gateway when needed
        throw new Error('Cashfree gateway not yet implemented. Add CashfreeGateway.ts');
      
      case 'instamojo':
        // TODO: Implement Instamojo gateway when needed
        throw new Error('Instamojo gateway not yet implemented. Add InstamojoGateway.ts');
      
      case 'manual':
      default:
        return new ManualGateway();
    }
  }

  /**
   * Validate gateway configuration
   */
  static validateConfig(config: PaymentGatewayConfig): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!config.gateway) {
      errors.push('Gateway type is required');
    }

    // Check for required credentials based on gateway type
    if (config.gateway !== 'manual') {
      if (!config.apiKey && config.gateway !== 'payu' && config.gateway !== 'paytm') {
        errors.push(`API key is required for ${config.gateway}`);
      }

      if (!config.apiSecret) {
        errors.push(`API secret is required for ${config.gateway}`);
      }

      if ((config.gateway === 'payu' || config.gateway === 'paytm') && !config.merchantId) {
        errors.push(`Merchant ID is required for ${config.gateway}`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }
}
