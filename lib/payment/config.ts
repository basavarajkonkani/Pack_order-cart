/**
 * Payment Gateway Configuration
 * 
 * Configure payment gateway settings here.
 * In production, fetch these from Firebase Remote Config or Firestore.
 */

import { PaymentGatewayConfig, PaymentGatewayType } from './types';

/**
 * Get payment gateway configuration
 * TODO: Move to Firebase Remote Config or Firestore for dynamic updates
 */
export async function getPaymentGatewayConfig(): Promise<PaymentGatewayConfig> {
  // Default configuration - replace with your gateway once client provides details
  const defaultConfig: PaymentGatewayConfig = {
    gateway: 'manual', // Change to 'razorpay', 'stripe', etc. when ready
    enabled: true,
    testMode: true, // Set to false in production
    supportedMethods: ['upi', 'bank_transfer', 'credit'],
    settings: {},
  };

  // TODO: Fetch from Firestore or Remote Config
  // const doc = await getDoc(doc(db, 'settings', 'payment'));
  // if (doc.exists()) {
  //   return doc.data() as PaymentGatewayConfig;
  // }

  return defaultConfig;
}

/**
 * Gateway-specific configurations
 * Add your gateway credentials here once client provides them
 */
export const GATEWAY_CONFIGS: Record<PaymentGatewayType, Partial<PaymentGatewayConfig>> = {
  manual: {
    supportedMethods: ['upi', 'bank_transfer', 'credit'],
  },
  
  razorpay: {
    // TODO: Add Razorpay credentials when client provides
    // apiKey: process.env.RAZORPAY_KEY_ID,
    // apiSecret: process.env.RAZORPAY_KEY_SECRET,
    supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
    settings: {
      theme: {
        color: '#3b82f6',
      },
    },
  },

  stripe: {
    // TODO: Add Stripe credentials when client provides
    // apiKey: process.env.STRIPE_PUBLISHABLE_KEY,
    // apiSecret: process.env.STRIPE_SECRET_KEY,
    supportedMethods: ['card', 'upi'],
  },

  payu: {
    // TODO: Add PayU credentials when client provides
    // merchantId: process.env.PAYU_MERCHANT_ID,
    // apiKey: process.env.PAYU_KEY,
    // apiSecret: process.env.PAYU_SALT,
    supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
  },

  paytm: {
    // TODO: Add Paytm credentials when client provides
    // merchantId: process.env.PAYTM_MERCHANT_ID,
    // apiKey: process.env.PAYTM_MERCHANT_KEY,
    supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
  },

  phonepe: {
    // TODO: Add PhonePe credentials when client provides
    // merchantId: process.env.PHONEPE_MERCHANT_ID,
    // apiKey: process.env.PHONEPE_SALT_KEY,
    supportedMethods: ['upi'],
  },

  cashfree: {
    // TODO: Add Cashfree credentials when client provides
    // apiKey: process.env.CASHFREE_APP_ID,
    // apiSecret: process.env.CASHFREE_SECRET_KEY,
    supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
  },

  instamojo: {
    // TODO: Add Instamojo credentials when client provides
    // apiKey: process.env.INSTAMOJO_API_KEY,
    // apiSecret: process.env.INSTAMOJO_AUTH_TOKEN,
    supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
  },
};

/**
 * Payment gateway endpoints
 */
export const GATEWAY_ENDPOINTS = {
  razorpay: {
    production: 'https://api.razorpay.com/v1',
    test: 'https://api.razorpay.com/v1',
  },
  stripe: {
    production: 'https://api.stripe.com/v1',
    test: 'https://api.stripe.com/v1',
  },
  payu: {
    production: 'https://secure.payu.in',
    test: 'https://test.payu.in',
  },
  paytm: {
    production: 'https://securegw.paytm.in',
    test: 'https://securegw-stage.paytm.in',
  },
  phonepe: {
    production: 'https://api.phonepe.com/apis/hermes',
    test: 'https://api-preprod.phonepe.com/apis/pg-sandbox',
  },
  cashfree: {
    production: 'https://api.cashfree.com/pg',
    test: 'https://sandbox.cashfree.com/pg',
  },
  instamojo: {
    production: 'https://api.instamojo.com/v2',
    test: 'https://test.instamojo.com/v2',
  },
};
