# Payment Integration Example

This guide shows how to integrate the payment system into your checkout flow.

## 📱 Update Checkout Screen

Here's how to modify `/app/checkout.tsx` to use the payment system:

### Step 1: Add Payment Hook

```typescript
import { usePayment } from '@/hooks/usePayment';

export default function CheckoutScreen() {
  const { initiatePayment, verifyPayment, loading: paymentLoading, error: paymentError } = usePayment();
  
  // ... existing code
}
```

### Step 2: Modify handlePlaceOrder Function

Replace the current `handlePlaceOrder` function with this enhanced version:

```typescript
const handlePlaceOrder = async () => {
  if (!address || !name.trim()) return;
  setLoading(true);
  
  try {
    // Step 1: Create order in Firestore (existing logic)
    const order = await placeOrder(address, gstNumber, payment);
    
    // Step 2: Initialize payment if not using manual/credit method
    if (payment !== 'credit') {
      const paymentResponse = await initiatePayment({
        orderId: order.orderId,
        amount: totalAmount * 100, // Convert to paise
        currency: 'INR',
        customer: {
          name: name.trim(),
          phone: phone!,
          email: profile?.email,
        },
        description: `Order #${order.orderId}`,
        metadata: {
          orderId: order.id,
          gstNumber: gstNumber || '',
        },
      });

      if (!paymentResponse.success) {
        throw new Error(paymentResponse.error?.message || 'Payment initialization failed');
      }

      // Step 3: Handle payment based on gateway type
      if (payment === 'upi' || payment === 'bank') {
        // For manual payments (UPI/Bank), show payment instructions
        Alert.alert(
          'Payment Instructions',
          paymentResponse.gatewayResponse?.instructions || 'Complete payment and wait for confirmation',
          [
            {
              text: 'OK',
              onPress: () => {
                router.replace({ 
                  pathname: '/order-success', 
                  params: { orderId: order.orderId, orderKey: order.id } 
                });
              },
            },
          ]
        );
      } else {
        // For gateway payments (Razorpay, Stripe, etc.)
        // TODO: Show payment UI here
        // For Razorpay: Use Razorpay.open() with payment options
        // For Stripe: Navigate to Stripe payment sheet
        
        // After successful payment, verify it
        const verifyResponse = await verifyPayment({
          paymentId: paymentResponse.paymentId!,
          orderId: order.orderId,
          signature: 'signature_from_gateway', // Get from gateway callback
          status: 'success',
        });

        if (verifyResponse.success) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          router.replace({ 
            pathname: '/order-success', 
            params: { orderId: order.orderId, orderKey: order.id } 
          });
        }
      }
    } else {
      // Credit terms - no payment required
      router.replace({ 
        pathname: '/order-success', 
        params: { orderId: order.orderId, orderKey: order.id } 
      });
    }
  } catch (error: any) {
    Alert.alert('Error', error.message || 'Failed to place order');
  } finally {
    setLoading(false);
  }
};
```

## 💳 Gateway-Specific Integration

### Razorpay Integration

#### 1. Install Razorpay SDK

```bash
npm install react-native-razorpay
```

#### 2. Update checkout.tsx

```typescript
import RazorpayCheckout from 'react-native-razorpay';

const handleRazorpayPayment = async (paymentResponse: PaymentResponse) => {
  const options = {
    description: 'Order Payment',
    image: 'https://your-logo-url.com/logo.png',
    currency: 'INR',
    key: 'rzp_live_xxxxx', // Get from config
    amount: totalAmount * 100,
    name: 'Your Shop Name',
    order_id: paymentResponse.gatewayResponse?.orderId, // Order ID from Razorpay
    prefill: {
      email: profile?.email || '',
      contact: phone || '',
      name: name.trim(),
    },
    theme: { color: colors.primary },
  };

  try {
    const data = await RazorpayCheckout.open(options);
    
    // Payment successful
    const verifyResponse = await verifyPayment({
      paymentId: data.razorpay_payment_id,
      orderId: paymentResponse.orderId,
      signature: data.razorpay_signature,
      status: 'success',
    });

    if (verifyResponse.success) {
      router.replace({ pathname: '/order-success', params: { orderId: paymentResponse.orderId } });
    }
  } catch (error: any) {
    // Payment failed or cancelled
    console.error('Razorpay error:', error);
    Alert.alert('Payment Failed', error.description || 'Payment was cancelled');
  }
};
```

### Stripe Integration

#### 1. Install Stripe SDK

```bash
npm install @stripe/stripe-react-native
```

#### 2. Setup Stripe Provider

In `App.tsx` or your root component:

```typescript
import { StripeProvider } from '@stripe/stripe-react-native';

export default function App() {
  return (
    <StripeProvider publishableKey="pk_live_xxxxx">
      {/* Your app content */}
    </StripeProvider>
  );
}
```

#### 3. Update checkout.tsx

```typescript
import { useStripe } from '@stripe/stripe-react-native';

export default function CheckoutScreen() {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  
  const handleStripePayment = async (paymentResponse: PaymentResponse) => {
    // Initialize payment sheet
    const { error } = await initPaymentSheet({
      merchantDisplayName: 'Your Shop Name',
      paymentIntentClientSecret: paymentResponse.gatewayResponse?.clientSecret,
      customerEphemeralKeySecret: paymentResponse.gatewayResponse?.ephemeralKey,
      customerId: paymentResponse.gatewayResponse?.customerId,
    });

    if (error) {
      Alert.alert('Error', error.message);
      return;
    }

    // Present payment sheet
    const { error: paymentError } = await presentPaymentSheet();

    if (paymentError) {
      Alert.alert('Payment Failed', paymentError.message);
      return;
    }

    // Payment successful - verify it
    const verifyResponse = await verifyPayment({
      paymentId: paymentResponse.paymentId!,
      orderId: paymentResponse.orderId,
      status: 'success',
    });

    if (verifyResponse.success) {
      router.replace({ pathname: '/order-success', params: { orderId: paymentResponse.orderId } });
    }
  };
}
```

## 🎨 Payment UI Components

### Payment Status Indicator

```typescript
import { ActivityIndicator, View, Text } from 'react-native';
import { Feather } from '@expo/vector-icons';

interface PaymentStatusProps {
  status: 'pending' | 'processing' | 'success' | 'failed';
  message?: string;
}

export function PaymentStatus({ status, message }: PaymentStatusProps) {
  const getStatusConfig = () => {
    switch (status) {
      case 'processing':
        return { icon: 'loader', color: '#f59e0b', text: 'Processing payment...' };
      case 'success':
        return { icon: 'check-circle', color: '#10b981', text: 'Payment successful!' };
      case 'failed':
        return { icon: 'x-circle', color: '#ef4444', text: 'Payment failed' };
      default:
        return { icon: 'clock', color: '#6b7280', text: 'Payment pending' };
    }
  };

  const config = getStatusConfig();

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 }}>
      {status === 'processing' ? (
        <ActivityIndicator size="small" color={config.color} />
      ) : (
        <Feather name={config.icon as any} size={20} color={config.color} />
      )}
      <Text style={{ color: config.color, fontWeight: '600' }}>
        {message || config.text}
      </Text>
    </View>
  );
}
```

## 🔄 Payment Status Tracking

Create a screen to track payment status:

```typescript
// app/payment-status.tsx
import { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { usePayment } from '@/hooks/usePayment';
import { PaymentStatus } from '@/components/PaymentStatus';

export default function PaymentStatusScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { getPaymentStatus } = usePayment();
  const [status, setStatus] = useState<string>('pending');
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let interval: NodeJS.Timeout;

    const checkStatus = async () => {
      try {
        const currentStatus = await getPaymentStatus(orderId!);
        setStatus(currentStatus);

        if (currentStatus === 'success') {
          clearInterval(interval);
          setTimeout(() => {
            router.replace({ pathname: '/order-success', params: { orderId } });
          }, 1500);
        } else if (currentStatus === 'failed') {
          clearInterval(interval);
        }
      } catch (error) {
        console.error('Error checking payment status:', error);
      } finally {
        setChecking(false);
      }
    };

    checkStatus();
    interval = setInterval(checkStatus, 3000); // Check every 3 seconds

    return () => clearInterval(interval);
  }, [orderId]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
      {checking ? (
        <ActivityIndicator size="large" />
      ) : (
        <PaymentStatus status={status as any} />
      )}
    </View>
  );
}
```

## 🔐 Environment Variables

Create or update `.env` file:

```env
# Payment Gateway Configuration
PAYMENT_GATEWAY=razorpay
PAYMENT_TEST_MODE=true

# Razorpay
RAZORPAY_KEY_ID=rzp_test_xxxxx
RAZORPAY_KEY_SECRET=xxxxx

# Stripe
STRIPE_PUBLISHABLE_KEY=pk_test_xxxxx
STRIPE_SECRET_KEY=sk_test_xxxxx

# PayU
PAYU_MERCHANT_ID=xxxxx
PAYU_KEY=xxxxx
PAYU_SALT=xxxxx
```

## 📋 Testing Checklist

Before going live, test:

- [ ] Payment initialization with test credentials
- [ ] Successful payment flow
- [ ] Failed payment handling
- [ ] Payment cancellation
- [ ] Network error during payment
- [ ] Payment verification
- [ ] Order status updates
- [ ] Firestore payment records
- [ ] Multiple payment methods (UPI, Card, etc.)
- [ ] Refund flow

## 🚀 Going to Production

1. **Switch to production credentials**
   - Update API keys in config or environment variables
   - Set `testMode: false`

2. **Enable webhook handling**
   - Set up server endpoint for payment webhooks
   - Implement signature validation

3. **Add error logging**
   - Log payment errors to Firebase Analytics
   - Monitor failed payments

4. **Test with small amount**
   - Do a real transaction with ₹1 to verify production setup

5. **Monitor payments**
   - Set up alerts for failed payments
   - Track payment success rates

## 📊 Analytics

Track payment events:

```typescript
import { logEvent } from '@/lib/analytics'; // Your analytics setup

// Track payment initiation
logEvent('payment_initiated', {
  orderId: order.id,
  amount: totalAmount,
  method: payment,
});

// Track payment success
logEvent('payment_success', {
  orderId: order.id,
  paymentId: paymentResponse.paymentId,
});

// Track payment failure
logEvent('payment_failed', {
  orderId: order.id,
  error: paymentError.message,
});
```

## 🆘 Error Handling

Add comprehensive error handling:

```typescript
const handlePlaceOrder = async () => {
  try {
    // ... payment logic
  } catch (error: any) {
    let errorMessage = 'Something went wrong';
    
    if (error.message?.includes('network')) {
      errorMessage = 'Network error. Please check your connection.';
    } else if (error.message?.includes('timeout')) {
      errorMessage = 'Request timeout. Please try again.';
    } else if (error.code === 'insufficient_funds') {
      errorMessage = 'Insufficient funds in your account.';
    } else if (error.code === 'card_declined') {
      errorMessage = 'Card declined. Please try another card.';
    }
    
    Alert.alert('Payment Error', errorMessage, [
      { text: 'Retry', onPress: () => handlePlaceOrder() },
      { text: 'Cancel', style: 'cancel' },
    ]);
    
    // Log error
    logEvent('payment_error', { error: error.message });
  }
};
```

This integration guide should help you quickly integrate payments once your client provides the gateway details!
