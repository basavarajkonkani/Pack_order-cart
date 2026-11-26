import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCart } from '@/context/CartContext';
import { useAuth, formatAddress } from '@/context/AuthContext';
import { PrimaryButton } from '@/components/PrimaryButton';
import * as Haptics from 'expo-haptics';
import { fetchBusinessSettings } from '@/lib/businessSettings';

type PaymentMethod = 'upi' | 'bank' | 'credit';

// Razorpay payment page — opened when the buyer selects UPI and places the order.
const RAZORPAY_PAYMENT_LINK =
  process.env.EXPO_PUBLIC_RAZORPAY_PAYMENT_LINK || 'https://razorpay.me/@jeydsolutions8019';

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string; sub: string; icon: string }[] = [
  { value: 'upi', label: 'UPI / QR', sub: 'Pay via Razorpay UPI link', icon: 'smartphone' },
  { value: 'bank', label: 'Bank Transfer', sub: 'NEFT / RTGS / IMPS', icon: 'credit-card' },
  { value: 'credit', label: 'Credit Terms', sub: 'For existing customers', icon: 'file-text' },
];

export default function CheckoutScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { phone } = useLocalSearchParams<{ phone?: string }>();
  const { cart, cartTotal, placeOrder } = useCart();
  const { profile, defaultAddress, isGuest, loading: authLoading } = useAuth();
  const bottomPad = Platform.OS === 'web' ? 34 : insets.bottom;
  const topPad = Platform.OS === 'web' ? 67 : insets.top;

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [payment, setPayment] = useState<PaymentMethod>('upi');
  const [loading, setLoading] = useState(false);
  const [gstPercentage, setGstPercentage] = useState(18);

  // Load GST percentage from business settings
  useEffect(() => {
    fetchBusinessSettings().then(settings => {
      setGstPercentage(settings.gstPercentage);
    });
  }, []);

  // Checkout requires a verified mobile number.
  // A user is considered verified if:
  //   a) They are not a guest (web SDK user is non-anonymous), OR
  //   b) Their Firestore profile has a phone number saved (they verified in a previous session), OR
  //   c) The phone param was passed from verify-mobile in this navigation (just verified now).
  //
  // We do NOT redirect if the profile is still loading — profile?.phone is null
  // during loading even for verified users, which would incorrectly send them
  // back to verify-mobile on every navigation.
  //
  // We also do NOT redirect if profile?.phone is set, regardless of isGuest.
  // This covers the case where the web SDK session is still anonymous (bridge
  // timing) but the user already verified in a previous order — their phone is
  // on their Firestore profile and that is sufficient proof.
  useEffect(() => {
    if (authLoading) return;
    const hasVerifiedPhone = !!profile?.phone || !!phone;
    const isAuthenticated = !isGuest;
    if (!hasVerifiedPhone && !isAuthenticated) {
      router.replace('/verify-mobile');
    }
  }, [phone, isGuest, profile?.phone, authLoading]);

  // Use the phone from the URL param (set by verify-mobile) or fall back to
  // the verified phone saved on the user's Firestore profile.
  const effectivePhone = phone || profile?.phone || '';

  // Prefill name and GST details from saved profile if available.
  useEffect(() => {
    if (profile?.name) setName(profile.name);
    if (profile?.gstNumber) setGstNumber(profile.gstNumber);
  }, [profile?.name, profile?.gstNumber]);

  // Prefill the delivery address from the user's default saved address so the
  // complete structured address is shown at checkout. The field stays editable
  // so the buyer can still override it for this order.
  useEffect(() => {
    if (!address && defaultAddress) {
      setAddress(formatAddress(defaultAddress));
    }
  }, [defaultAddress]);

  const { addAddress, updateProfile } = useAuth();

  // Calculate GST breakdown
  const subtotal = cartTotal;
  const gstAmount = Math.round((subtotal * gstPercentage) / 100);
  const totalAmount = subtotal + gstAmount;

  const handlePlaceOrder = async () => {
    if (!address || !name.trim()) return;
    setLoading(true);
    if (Platform.OS !== 'web') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    try {
      // Persist buyer-entered details back to their profile so future checkouts
      // (and the Saved Addresses / GST Details screens) reflect real data.
      if (name.trim() && name !== profile?.name) {
        await updateProfile({ name: name.trim() });
      }
      if (!defaultAddress && address) {
        const [streetPart = '', rest = ''] = address.split('\n');
        const [cityState = '', pincode = ''] = rest.split('–').map((s) => s.trim());
        const [city = '', state = ''] = cityState.split(',').map((s) => s.trim());
        // Best-effort auto-save: the typed street line becomes Street Address 1.
        // The buyer can complete the remaining structured fields from Saved Addresses.
        await addAddress({
          label: 'Delivery',
          buildingNumber: '',
          streetAddress1: streetPart.trim(),
          streetAddress2: '',
          area: '',
          city,
          state,
          pincode,
        });
      }
      if (gstNumber && gstNumber !== profile?.gstNumber) {
        await updateProfile({ gstNumber });
      }

      const order = await placeOrder(address, gstNumber, payment);
      setLoading(false);
      router.replace({ pathname: '/order-success', params: { orderId: order.orderId, orderKey: order.id, paymentMethod: payment } });
    } catch (err: any) {
      console.error('[checkout] Failed to place order:', err);
      setLoading(false);
      if (Platform.OS !== 'web') {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
      alert('Failed to place order: ' + (err?.message || 'Please try again'));
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.card, paddingTop: topPad + 12, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.foreground }]}>Checkout</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        {/* Verified Mobile */}
        {effectivePhone && (
          <View style={[styles.verifiedRow, { backgroundColor: colors.success + '14', borderRadius: colors.radius }]}>
            <Feather name="check-circle" size={16} color={colors.success} />
            <Text style={[styles.verifiedText, { color: colors.success }]}>
              Mobile verified: +91 {effectivePhone}
            </Text>
          </View>
        )}

        {/* Customer Details */}
        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
          <View style={styles.sectionHeader}>
            <Feather name="user" size={16} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Customer Details</Text>
          </View>
          <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>Full Name</Text>
          <TextInput
            style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
            value={name}
            onChangeText={setName}
            placeholder="Enter your full name"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="words"
          />
        </View>

        {/* Delivery Address */}
        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
          <View style={styles.sectionHeader}>
            <Feather name="map-pin" size={16} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Delivery Address</Text>
            <TouchableOpacity
              activeOpacity={0.7}
              style={[styles.changeBtn, { backgroundColor: colors.secondary, borderRadius: 6 }]}
              onPress={() => router.push('/saved-addresses')}
            >
              <Text style={[styles.changeBtnText, { color: colors.primary }]}>Change</Text>
            </TouchableOpacity>
          </View>
          <TextInput
            style={[styles.addressInput, { color: colors.foreground, borderColor: colors.border }]}
            value={address}
            onChangeText={setAddress}
            multiline
            numberOfLines={3}
            placeholder="Enter delivery address"
            placeholderTextColor={colors.mutedForeground}
            textAlignVertical="top"
          />
          {!defaultAddress && (
            <Text style={[styles.addressHint, { color: colors.mutedForeground }]}>
              No saved address yet — this will be saved as your default going forward, or tap Change to add one.
            </Text>
          )}
        </View>

        {/* GST Details */}
        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
          <View style={styles.sectionHeader}>
            <Feather name="file-text" size={16} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>GST Details</Text>
          </View>
          <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>GST Number (Optional)</Text>
          <TextInput
            style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
            value={gstNumber}
            onChangeText={setGstNumber}
            placeholder="Enter GST number to claim ITC"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="characters"
          />
        </View>

        {/* Payment Method */}
        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
          <View style={styles.sectionHeader}>
            <Feather name="credit-card" size={16} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Payment Method</Text>
          </View>
          {PAYMENT_OPTIONS.map((opt) => {
            const active = payment === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                activeOpacity={0.82}
                style={[
                  styles.paymentOption,
                  {
                    backgroundColor: active ? colors.primary + '0D' : 'transparent',
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: 10,
                  },
                ]}
                onPress={() => {
                  if (Platform.OS !== 'web') Haptics.selectionAsync();
                  setPayment(opt.value);
                }}
              >
                <View style={[styles.paymentIcon, { backgroundColor: active ? colors.primary : colors.secondary }]}>
                  <Feather name={opt.icon as any} size={16} color={active ? '#fff' : colors.primary} />
                </View>
                <View style={styles.paymentText}>
                  <Text style={[styles.paymentLabel, { color: colors.foreground }]}>{opt.label}</Text>
                  <Text style={[styles.paymentSub, { color: colors.mutedForeground }]}>{opt.sub}</Text>
                </View>
                <View style={[styles.radio, { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary : 'transparent' }]}>
                  {active && <Feather name="check" size={11} color="#fff" />}
                </View>
              </TouchableOpacity>
            );
          })}

          {/* Razorpay UPI quick-pay banner — shown only when UPI is selected */}
          {payment === 'upi' && (
            <TouchableOpacity
              activeOpacity={0.8}
              style={[styles.razorpayBanner, { backgroundColor: colors.primary + '0D', borderColor: colors.primary + '40', borderRadius: 10 }]}
              onPress={() => Linking.openURL(RAZORPAY_PAYMENT_LINK)}
            >
              <Feather name="external-link" size={15} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.razorpayBannerTitle, { color: colors.primary }]}>Pay via Razorpay</Text>
                <Text style={[styles.razorpayBannerSub, { color: colors.mutedForeground }]}>
                  Tap to open the payment page and complete payment
                </Text>
              </View>
            </TouchableOpacity>
          )}
        </View>

        {/* Order Summary */}
        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
          <View style={styles.sectionHeader}>
            <Feather name="shopping-cart" size={16} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Order Summary</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
              {cart.length} item{cart.length !== 1 ? 's' : ''} (Subtotal)
            </Text>
            <Text style={[styles.summaryValue, { color: colors.foreground }]}>₹{subtotal.toLocaleString('en-IN')}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>GST ({gstPercentage}%)</Text>
            <Text style={[styles.summaryValue, { color: colors.foreground }]}>₹{gstAmount.toLocaleString('en-IN')}</Text>
          </View>
          <View style={[styles.hdivider, { backgroundColor: colors.border }]} />
          <View style={styles.summaryRow}>
            <Text style={[styles.totalLabel, { color: colors.foreground }]}>Grand Total</Text>
            <Text style={[styles.totalValue, { color: colors.primary }]}>₹{totalAmount.toLocaleString('en-IN')}</Text>
          </View>
          <View style={[styles.gstNote, { backgroundColor: colors.secondary, borderRadius: 6 }]}>
            <Feather name="info" size={12} color={colors.mutedForeground} />
            <Text style={[styles.gstNoteText, { color: colors.mutedForeground }]}>
              GST invoice will be generated for this order
            </Text>
          </View>
        </View>
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: colors.border, paddingBottom: bottomPad + 12 }]}>
        <PrimaryButton
          label="Place Order"
          onPress={handlePlaceOrder}
          loading={loading}
          disabled={!name.trim() || !address || cart.length === 0}
          variant="accent"
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  title: { flex: 1, fontSize: 18, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  scroll: { padding: 16, gap: 14, paddingBottom: 20 },
  verifiedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
  verifiedText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  section: { padding: 16, borderWidth: 1, gap: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { flex: 1, fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  changeBtn: { paddingHorizontal: 10, paddingVertical: 5 },
  changeBtnText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  addressInput: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 13, fontFamily: 'Inter_400Regular', minHeight: 72 },
  addressHint: { fontSize: 11, fontFamily: 'Inter_400Regular', lineHeight: 16 },
  inputLabel: { fontSize: 12, fontFamily: 'Inter_500Medium' },
  input: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 13, fontFamily: 'Inter_500Medium' },
  paymentOption: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1.5, marginBottom: 8 },
  paymentIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  paymentText: { flex: 1 },
  paymentLabel: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  paymentSub: { fontSize: 11, fontFamily: 'Inter_400Regular', marginTop: 1 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { fontSize: 13, fontFamily: 'Inter_400Regular' },
  summaryValue: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  hdivider: { height: 1 },
  totalLabel: { fontSize: 15, fontFamily: 'Inter_700Bold' },
  totalValue: { fontSize: 20, fontFamily: 'Inter_700Bold' },
  gstNote: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10, marginTop: 4 },
  gstNoteText: { fontSize: 11, fontFamily: 'Inter_400Regular' },
  footer: { padding: 16, borderTopWidth: 1 },
  razorpayBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderWidth: 1, marginTop: 2 },
  razorpayBannerTitle: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  razorpayBannerSub: { fontSize: 11, fontFamily: 'Inter_400Regular', marginTop: 2 },
});
