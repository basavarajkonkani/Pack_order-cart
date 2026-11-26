# Payment Gateway Integration Guide

This directory contains a flexible payment gateway integration system that supports multiple payment providers.

## 🏗️ Architecture Overview

The payment system is designed with a **plugin architecture** that makes it easy to integrate any payment gateway:

```
PaymentService (High-level API)
    ↓
PaymentGatewayFactory (Creates gateway instances)
    ↓
IPaymentGateway Interface (Standard interface)
    ↓
Specific Gateway Implementation (Razorpay, Stripe, PayU, etc.)
```

## 📁 File Structure

```
lib/payment/
├── types.ts                      # TypeScript types and interfaces
├── config.ts                     # Payment gateway configuration
├── PaymentService.ts             # Main payment service
├── PaymentGatewayFactory.ts      # Factory to create gateway instances
├── index.ts                      # Module exports
├── gateways/
│   ├── ManualGateway.ts         # Manual payment (UPI/Bank transfer)
│   ├── RazorpayGateway.ts       # Razorpay integration
│   ├── StripeGateway.ts         # Stripe integration
│   └── [YourGateway].ts         # Add more gateways here
└── README.md                     # This file
```

## 🚀 Quick Start

### 1. Configure Your Payment Gateway

Once your client provides the payment gateway details, update `/lib/payment/config.ts`:

```typescript
export const GATEWAY_CONFIGS: Record<PaymentGatewayType, Partial<PaymentGatewayConfig>> = {
  razorpay: {
    apiKey: 'rzp_live_xxxxx',  // or process.env.RAZORPAY_KEY_ID
    apiSecret: 'your_secret',
    supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
  },
  // ... other gateways
};
```

### 2. Update Gateway Type

In `config.ts`, change the default gateway:

```typescript
const defaultConfig: PaymentGatewayConfig = {
  gateway: 'razorpay',  // Change from 'manual' to your gateway
  enabled: true,
  testMode: false,  // Set to false for production
  // ...
};
```

### 3. Install Gateway SDK (if needed)

For Razorpay:
```bash
npm install razorpay
```

For Stripe:
```bash
npm install stripe @stripe/stripe-react-native
```

### 4. Uncomment Implementation Code

Each gateway file (e.g., `RazorpayGateway.ts`) has TODO comments. Uncomment and complete the implementation once you have credentials.

## 🔌 Supported Gateways

### Ready to Use:
- ✅ **Manual** - Manual payment tracking (UPI/Bank transfer without gateway)
- 🚧 **Razorpay** - Implementation structure ready, needs credentials
- 🚧 **Stripe** - Implementation structure ready, needs credentials

### Easy to Add:
- PayU
- Paytm
- PhonePe
- Cashfree
- Instamojo

## 📝 How to Add a New Gateway

### Step 1: Create Gateway File

Create `/lib/payment/gateways/YourGateway.ts`:

```typescript
import { IPaymentGateway, PaymentRequest, PaymentResponse, /* ... */ } from '../types';

export class YourGateway implements IPaymentGateway {
  private config: PaymentGatewayConfig;

  constructor(config: PaymentGatewayConfig) {
    this.config = config;
  }

  async initializePayment(request: PaymentRequest): Promise<PaymentResponse> {
    // Initialize payment with your gateway
  }

  async verifyPayment(verification: PaymentVerification): Promise<PaymentResponse> {
    // Verify payment completion
  }

  async getPaymentStatus(paymentId: string): Promise<PaymentResponse> {
    // Check payment status
  }

  async processRefund(request: RefundRequest): Promise<RefundResponse> {
    // Process refund
  }

  validateWebhook?(payload: any, signature: string): boolean {
    // Validate webhook signature
  }
}
```

### Step 2: Register in Factory

Add to `PaymentGatewayFactory.ts`:

```typescript
case 'your-gateway':
  return new YourGateway(config);
```

### Step 3: Add Configuration

Add to `config.ts`:

```typescript
'your-gateway': {
  apiKey: process.env.YOUR_GATEWAY_KEY,
  apiSecret: process.env.YOUR_GATEWAY_SECRET,
  supportedMethods: ['upi', 'card'],
},
```

## 💳 Usage in App

### In React Components

```typescript
import { usePayment } from '@/hooks/usePayment';

function CheckoutScreen() {
  const { initiatePayment, verifyPayment, loading, error } = usePayment();

  const handlePayment = async () => {
    // Step 1: Initialize payment
    const response = await initiatePayment({
      orderId: 'ORDER123',
      amount: 50000, // ₹500.00 (in paise)
      currency: 'INR',
      customer: {
        name: 'Customer Name',
        phone: '+919876543210',
        email: 'customer@example.com',
      },
    });

    if (response.success) {
      // Step 2: Show payment UI (gateway specific)
      // After payment completion, verify it
      const verifyResponse = await verifyPayment({
        paymentId: response.paymentId!,
        orderId: 'ORDER123',
        signature: 'signature_from_gateway',
        status: 'success',
      });

      if (verifyResponse.success) {
        // Payment successful!
        router.push('/order-success');
      }
    }
  };

  return (
    <TouchableOpacity onPress={handlePayment} disabled={loading}>
      <Text>{loading ? 'Processing...' : 'Pay Now'}</Text>
    </TouchableOpacity>
  );
}
```

### Direct Service Usage

```typescript
import { paymentService } from '@/lib/payment';

const response = await paymentService.createPayment({
  orderId: 'ORDER123',
  amount: 50000,
  currency: 'INR',
  customer: { name: 'John Doe', phone: '+919876543210' },
});
```

## 🔐 Security Best Practices

1. **Never expose secrets in client code**
   - Store credentials in `.env` file
   - Use environment variables
   - For production, use Firebase Remote Config or secure backend

2. **Always verify payments on server-side**
   - Client-side verification is not enough
   - Validate webhook signatures
   - Cross-check payment status with gateway

3. **Use HTTPS for all payment communication**

4. **Implement proper error handling**
   - Don't expose sensitive error details to users
   - Log errors securely for debugging

## 🧪 Testing

### Test Mode

Set `testMode: true` in config to use test credentials:

```typescript
const defaultConfig: PaymentGatewayConfig = {
  testMode: true,  // Uses test API endpoints
  // ...
};
```

### Test Cards (Razorpay)

```
Card Number: 4111 1111 1111 1111
CVV: Any 3 digits
Expiry: Any future date
```

### Test UPI (Razorpay)

```
UPI ID: success@razorpay
```

## 🗂️ Firestore Structure

### Payments Collection

```
payments/{orderId}
  - paymentId: string
  - status: 'pending' | 'processing' | 'success' | 'failed'
  - amount: number
  - currency: string
  - customer: { name, phone, email }
  - gatewayResponse: object
  - createdAt: timestamp
  - updatedAt: timestamp
  - verifiedAt: timestamp
```

### Refunds Collection

```
refunds/{refundId}
  - orderId: string
  - paymentId: string
  - refundId: string
  - amount: number
  - reason: string
  - status: string
  - createdAt: timestamp
```

## 🔄 Payment Flow

```mermaid
User → App: Click "Place Order"
App → PaymentService: createPayment()
PaymentService → Gateway: initializePayment()
Gateway → Gateway API: Create payment order
Gateway API → Gateway: Order created
Gateway → PaymentService: Payment response
PaymentService → Firestore: Save payment record
PaymentService → App: Payment initialized
App → User: Show payment UI
User → Gateway: Complete payment
Gateway → App: Payment callback
App → PaymentService: verifyPayment()
PaymentService → Gateway: verifyPayment()
Gateway → Gateway API: Verify payment
Gateway API → Gateway: Verification result
Gateway → PaymentService: Verified
PaymentService → Firestore: Update payment status
PaymentService → Firestore: Update order status
PaymentService → App: Verification complete
App → User: Show success screen
```

## 📚 Gateway-Specific Documentation

### Razorpay
- Docs: https://razorpay.com/docs/
- SDK: https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/build-integration/
- Test credentials: https://razorpay.com/docs/payments/payments/test-card-details/

### Stripe
- Docs: https://stripe.com/docs
- React Native SDK: https://stripe.dev/stripe-react-native/
- Test cards: https://stripe.com/docs/testing

### PayU
- Docs: https://devguide.payu.in/
- Integration: https://devguide.payu.in/low-code-web-sdk/

### PhonePe
- Docs: https://developer.phonepe.com/v1/docs
- PG Standard: https://developer.phonepe.com/v1/docs/pg-standard-integration

## ❓ FAQ

**Q: Which payment gateway should I use?**
A: Wait for your client's decision. This architecture supports all major Indian payment gateways.

**Q: Can I use multiple gateways?**
A: Yes! You can configure which gateway to use per transaction or have different gateways for different scenarios.

**Q: How do I handle webhooks?**
A: Implement webhook handlers on your backend server. Each gateway has a `validateWebhook()` method.

**Q: What about PCI compliance?**
A: Payment gateways handle PCI compliance. Never store card details directly.

**Q: How to handle failed payments?**
A: The system tracks payment status in Firestore. Failed payments are logged and can be retried.

## 🚨 Troubleshooting

### Issue: "Gateway not initialized"
**Solution:** Ensure you've called `await paymentService.initialize()` or use the hook which handles it.

### Issue: "Invalid credentials"
**Solution:** Check your API keys in `config.ts` and verify they're correct for the environment (test/live).

### Issue: "Payment verification failed"
**Solution:** Ensure you're passing the correct signature from the gateway callback.

## 📞 Support

Once your client provides gateway details:
1. Update credentials in `config.ts`
2. Install required SDK packages
3. Uncomment implementation in gateway file
4. Test with test credentials first
5. Deploy with production credentials

For questions, check the gateway's official documentation or contact their support.
