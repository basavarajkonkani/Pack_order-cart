import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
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
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useAuth, Address, formatAddressLine1, formatAddressLine2 } from '@/context/AuthContext';
import PickerDropdown from '@/components/PickerDropdown';
import { states, citiesByState } from '@/constants/citiesByState';

export default function SavedAddressesScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === 'web' ? 67 : insets.top;
  const bottomPad = Platform.OS === 'web' ? 34 : insets.bottom;

  const { profile, addAddress, updateAddress, deleteAddress: removeAddress, setDefaultAddress } = useAuth();
  const addresses = profile?.addresses ?? [];

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Address | null>(null);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftBuilding, setDraftBuilding] = useState('');
  const [draftStreet1, setDraftStreet1] = useState('');
  const [draftStreet2, setDraftStreet2] = useState('');
  const [draftArea, setDraftArea] = useState('');
  const [draftCity, setDraftCity] = useState('');
  const [draftState, setDraftState] = useState('');
  const [draftPin, setDraftPin] = useState('');
  const [errors, setErrors] = useState<{
    buildingNumber?: string;
    streetAddress1?: string;
    area?: string;
    city?: string;
    state?: string;
    pincode?: string;
    general?: string;
  }>({});
  const [saving, setSaving] = useState(false);

  const openAdd = () => {
    setEditing(null);
    setDraftLabel(''); setDraftBuilding(''); setDraftStreet1(''); setDraftStreet2(''); setDraftArea('');
    setDraftCity(''); setDraftState(''); setDraftPin('');
    setErrors({});
    setModal(true);
  };

  const openEdit = (addr: Address) => {
    setEditing(addr);
    setDraftLabel(addr.label ?? '');
    // Prefer structured fields; fall back to legacy line1 for old records.
    setDraftBuilding(addr.buildingNumber ?? '');
    setDraftStreet1(addr.streetAddress1 || (addr.line1 ?? ''));
    setDraftStreet2(addr.streetAddress2 ?? '');
    setDraftArea(addr.area ?? '');
    setDraftCity(addr.city ?? '');
    setDraftState(addr.state ?? '');
    setDraftPin(addr.pincode ?? '');
    setErrors({});
    setModal(true);
  };

  const validateForm = (): boolean => {
    const newErrors: typeof errors = {};

    // House / Flat / Building Number
    if (!draftBuilding.trim()) {
      newErrors.buildingNumber = 'Building / house / flat number is required';
    }

    // Street Address 1
    if (!draftStreet1.trim()) {
      newErrors.streetAddress1 = 'Street address is required';
    }

    // Area / Locality
    if (!draftArea.trim()) {
      newErrors.area = 'Area / locality is required';
    }

    // State validation
    if (!draftState.trim()) {
      newErrors.state = 'State is required';
    }

    // City validation
    if (!draftCity.trim()) {
      newErrors.city = 'City is required';
    } else if (draftState && !citiesByState[draftState]?.includes(draftCity)) {
      newErrors.city = 'City must be selected from the list';
    }

    // Pincode validation
    if (!draftPin.trim()) {
      newErrors.pincode = 'Pincode is required';
    } else if (!/^\d{6}$/.test(draftPin)) {
      newErrors.pincode = 'Pincode must be exactly 6 digits';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const saveAddress = async () => {
    console.log('[saved-addresses] Validating form...');

    if (!validateForm()) {
      console.log('[saved-addresses] Form validation failed');
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    console.log('[saved-addresses] Validation passed, starting save...');
    setSaving(true);
    setErrors({});

    try {
      const draft = {
        label: draftLabel.trim() || 'Address',
        buildingNumber: draftBuilding.trim(),
        streetAddress1: draftStreet1.trim(),
        // Street Address 2 is optional — store empty string when not provided
        // (Firestore rejects undefined, and the formatter filters empties).
        streetAddress2: draftStreet2.trim(),
        area: draftArea.trim(),
        city: draftCity.trim(),
        state: draftState.trim(),
        pincode: draftPin.trim(),
      };

      console.log('[saved-addresses] Saving address:', draft);

      if (editing) {
        console.log('[saved-addresses] Updating existing address:', editing.id);
        await updateAddress(editing.id, draft);
        console.log('[saved-addresses] ✅ Address updated successfully');
      } else {
        console.log('[saved-addresses] Adding new address');
        await addAddress(draft);
        console.log('[saved-addresses] ✅ Address added successfully');
      }

      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Small delay to ensure state updates before closing
      await new Promise(resolve => setTimeout(resolve, 300));
      setModal(false);
      setDraftLabel('');
      setDraftBuilding('');
      setDraftStreet1('');
      setDraftStreet2('');
      setDraftArea('');
      setDraftCity('');
      setDraftState('');
      setDraftPin('');
    } catch (err: any) {
      console.error('[saved-addresses] Failed to save address:', err);
      console.error('[saved-addresses] Error code:', err?.code);
      console.error('[saved-addresses] Error message:', err?.message);
      
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      
      let userMessage = 'Failed to save address. Please try again.';
      if (err?.code === 'permission-denied') {
        userMessage = 'Permission denied. Make sure you\'re signed in.';
      } else if (err?.message?.includes('User not authenticated')) {
        userMessage = 'You must be signed in to save addresses.';
      }
      
      setErrors({ general: userMessage } as any);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id: string) => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    removeAddress(id);
  };

  const setDefault = (id: string) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    setDefaultAddress(id);
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.card, paddingTop: topPad + 12, borderBottomColor: colors.border }]}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.foreground }]}>Saved Addresses</Text>
        <TouchableOpacity activeOpacity={0.75} onPress={openAdd} style={[styles.addBtn, { backgroundColor: colors.secondary, borderRadius: 8 }]}>
          <Feather name="plus" size={18} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad + 24 }]}>
        {addresses.length === 0 && (
          <View style={styles.empty}>
            <Feather name="map-pin" size={48} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No saved addresses</Text>
            <Text style={[styles.emptyDesc, { color: colors.mutedForeground }]}>Tap + to add a delivery address</Text>
          </View>
        )}
        {addresses.map((addr) => (
          <View key={addr.id} style={[styles.card, { backgroundColor: colors.card, borderColor: addr.isDefault ? colors.primary : colors.border, borderRadius: colors.radius }]}>
            <View style={styles.cardHeader}>
              <View style={[styles.labelBadge, { backgroundColor: colors.secondary }]}>
                <Feather name="map-pin" size={13} color={colors.primary} />
                <Text style={[styles.labelText, { color: colors.primary }]}>{addr.label}</Text>
              </View>
              {addr.isDefault && (
                <View style={[styles.defaultBadge, { backgroundColor: colors.primary + '20' }]}>
                  <Text style={[styles.defaultText, { color: colors.primary }]}>Default</Text>
                </View>
              )}
              <View style={{ flex: 1 }} />
              <TouchableOpacity activeOpacity={0.7} onPress={() => openEdit(addr)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Feather name="edit-2" size={16} color={colors.mutedForeground} />
              </TouchableOpacity>
              <TouchableOpacity activeOpacity={0.7} onPress={() => handleDelete(addr.id)} style={{ marginLeft: 14 }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Feather name="trash-2" size={16} color={colors.destructive} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.addrLine, { color: colors.foreground }]}>{formatAddressLine1(addr)}</Text>
            <Text style={[styles.addrLine, { color: colors.mutedForeground }]}>{formatAddressLine2(addr)}</Text>
            {!addr.isDefault && (
              <TouchableOpacity activeOpacity={0.78} style={[styles.setDefaultBtn, { borderColor: colors.border, borderRadius: 8 }]} onPress={() => setDefault(addr.id)}>
                <Text style={[styles.setDefaultText, { color: colors.primary }]}>Set as Default</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
      </ScrollView>

      <Modal visible={modal} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setModal(false)}>
        <KeyboardAvoidingView style={[styles.modalRoot, { backgroundColor: colors.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border, backgroundColor: colors.card, paddingTop: insets.top + 16 }]}>
            <TouchableOpacity activeOpacity={0.7} onPress={() => setModal(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={[styles.modalCancel, { color: colors.mutedForeground }]}>Cancel</Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>{editing ? 'Edit Address' : 'Add Address'}</Text>
            <View style={{ width: 50 }} />
          </View>
          <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
            {errors.general && (
              <View style={[styles.errorBox, { backgroundColor: colors.destructive + '15', borderColor: colors.destructive }]}>
                <Feather name="alert-circle" size={16} color={colors.destructive} />
                <Text style={[styles.errorBoxText, { color: colors.destructive }]}>{errors.general}</Text>
              </View>
            )}
            
            {/* Label — friendly name for the address */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Label (Office / Warehouse)</Text>
              <TextInput
                style={[styles.fieldInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }]}
                value={draftLabel}
                onChangeText={setDraftLabel}
                placeholder="e.g., Office or Warehouse"
                placeholderTextColor={colors.mutedForeground}
              />
            </View>

            {/* 1. House / Flat / Building Number */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                House / Flat / Building Number <Text style={{ color: colors.destructive }}>*</Text>
              </Text>
              <TextInput
                style={[styles.fieldInput, {
                  color: colors.foreground,
                  borderColor: errors.buildingNumber ? colors.destructive : colors.border,
                  backgroundColor: colors.card,
                  borderWidth: errors.buildingNumber ? 1.5 : 1,
                }]}
                value={draftBuilding}
                onChangeText={setDraftBuilding}
                placeholder="e.g., 12, Flat 201, B Wing"
                placeholderTextColor={colors.mutedForeground}
              />
              {errors.buildingNumber && (
                <Text style={[styles.errorText, { color: colors.destructive }]}>{errors.buildingNumber}</Text>
              )}
            </View>

            {/* 2. Street Address 1 */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                Street Address 1 <Text style={{ color: colors.destructive }}>*</Text>
              </Text>
              <TextInput
                style={[styles.fieldInput, {
                  color: colors.foreground,
                  borderColor: errors.streetAddress1 ? colors.destructive : colors.border,
                  backgroundColor: colors.card,
                  borderWidth: errors.streetAddress1 ? 1.5 : 1,
                }]}
                value={draftStreet1}
                onChangeText={setDraftStreet1}
                placeholder="e.g., MG Road, 1st Cross"
                placeholderTextColor={colors.mutedForeground}
              />
              {errors.streetAddress1 && (
                <Text style={[styles.errorText, { color: colors.destructive }]}>{errors.streetAddress1}</Text>
              )}
            </View>

            {/* 3. Street Address 2 (optional) */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                Street Address 2 <Text style={{ color: colors.mutedForeground }}>(optional)</Text>
              </Text>
              <TextInput
                style={[styles.fieldInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }]}
                value={draftStreet2}
                onChangeText={setDraftStreet2}
                placeholder="e.g., Near Metro Station, Landmark"
                placeholderTextColor={colors.mutedForeground}
              />
            </View>

            {/* 4. Area / Locality */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                Area / Locality <Text style={{ color: colors.destructive }}>*</Text>
              </Text>
              <TextInput
                style={[styles.fieldInput, {
                  color: colors.foreground,
                  borderColor: errors.area ? colors.destructive : colors.border,
                  backgroundColor: colors.card,
                  borderWidth: errors.area ? 1.5 : 1,
                }]}
                value={draftArea}
                onChangeText={setDraftArea}
                placeholder="e.g., Indiranagar"
                placeholderTextColor={colors.mutedForeground}
              />
              {errors.area && (
                <Text style={[styles.errorText, { color: colors.destructive }]}>{errors.area}</Text>
              )}
            </View>
            
            <PickerDropdown
              label="State"
              value={draftState}
              options={states}
              onSelect={(selected) => {
                setDraftState(selected);
                setDraftCity(''); // Reset city when state changes
              }}
              error={errors.state}
            />
            
            <PickerDropdown
              label="City"
              value={draftCity}
              options={draftState ? citiesByState[draftState] || [] : []}
              onSelect={setDraftCity}
              placeholder={draftState ? 'Select a city' : 'Please select a state first'}
              error={errors.city}
            />
            
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Pincode</Text>
              <TextInput 
                style={[
                  styles.fieldInput, 
                  { 
                    color: colors.foreground, 
                    borderColor: errors.pincode ? colors.destructive : colors.border, 
                    backgroundColor: colors.card,
                    borderWidth: errors.pincode ? 1.5 : 1,
                  }
                ]} 
                value={draftPin} 
                onChangeText={setDraftPin} 
                placeholder="e.g., 560001" 
                placeholderTextColor={colors.mutedForeground}
                keyboardType="number-pad"
                maxLength={6}
              />
              {errors.pincode && (
                <Text style={[styles.errorText, { color: colors.destructive }]}>
                  {errors.pincode}
                </Text>
              )}
            </View>
          </ScrollView>
          <View style={[styles.modalFooter, { borderTopColor: colors.border, backgroundColor: colors.card, paddingBottom: insets.bottom + 12 }]}>
            <TouchableOpacity 
              activeOpacity={0.75} 
              onPress={saveAddress}
              disabled={saving}
              style={[styles.saveBtn, { backgroundColor: saving ? colors.mutedForeground : colors.primary }]}
            >
              <Text style={[styles.saveBtnText, { color: colors.card }]}>
                {saving ? 'Saving...' : 'Save Address'}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1, gap: 12 },
  title: { flex: 1, fontSize: 18, fontFamily: 'Inter_700Bold' },
  addBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 16, gap: 14 },
  empty: { alignItems: 'center', paddingVertical: 80, gap: 12 },
  emptyTitle: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  emptyDesc: { fontSize: 14, fontFamily: 'Inter_400Regular' },
  card: { padding: 16, borderWidth: 1.5, gap: 8 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  labelBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  labelText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  defaultBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  defaultText: { fontSize: 11, fontFamily: 'Inter_600SemiBold' },
  addrLine: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 20 },
  setDefaultBtn: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1 },
  setDefaultText: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  modalRoot: { flex: 1 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 16, borderBottomWidth: 1 },
  modalTitle: { fontSize: 17, fontFamily: 'Inter_700Bold', flex: 1, textAlign: 'center' },
  modalCancel: { fontSize: 16, fontFamily: 'Inter_400Regular' },
  modalSave: { fontSize: 16, fontFamily: 'Inter_600SemiBold' },
  modalFooter: { borderTopWidth: 1, paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  saveBtn: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  saveBtnText: { fontSize: 16, fontFamily: 'Inter_600SemiBold' },
  modalScroll: { padding: 20, gap: 20 },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  fieldInput: { borderWidth: 1, borderRadius: 10, padding: 14, fontSize: 15, fontFamily: 'Inter_400Regular' },
  errorText: { fontSize: 12, fontFamily: 'Inter_500Medium', marginTop: 4 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 8, borderWidth: 1, marginBottom: 8 },
  errorBoxText: { flex: 1, fontSize: 13, fontFamily: 'Inter_500Medium' },
});
