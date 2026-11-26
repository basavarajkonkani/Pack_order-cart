import React, { useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  TextInput,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';

interface PickerDropdownProps {
  label: string;
  value: string;
  options: string[];
  onSelect: (value: string) => void;
  placeholder?: string;
  error?: string;
}

export default function PickerDropdown({
  label,
  value,
  options,
  onSelect,
  placeholder = 'Select an option',
  error,
}: PickerDropdownProps) {
  const colors = useColors();
  const [visible, setVisible] = useState(false);
  const [searchText, setSearchText] = useState('');

  const filteredOptions = options.filter((opt) =>
    opt.toLowerCase().includes(searchText.toLowerCase())
  );

  const handleSelect = (selected: string) => {
    onSelect(selected);
    setSearchText('');
    setVisible(false);
  };

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.mutedForeground }]}>{label}</Text>
      <TouchableOpacity
        style={[
          styles.button,
          {
            backgroundColor: colors.card,
            borderColor: error ? colors.destructive : colors.border,
            borderWidth: error ? 1.5 : 1,
          },
        ]}
        onPress={() => setVisible(true)}
      >
        <Text style={[styles.buttonText, { color: value ? colors.foreground : colors.mutedForeground }]}>
          {value || placeholder}
        </Text>
        <Feather
          name="chevron-down"
          size={18}
          color={colors.mutedForeground}
          style={styles.icon}
        />
      </TouchableOpacity>
      {error && <Text style={[styles.errorText, { color: colors.destructive }]}>{error}</Text>}

      <Modal visible={visible} animationType="fade" transparent onRequestClose={() => setVisible(false)}>
        <TouchableOpacity
          style={[styles.backdrop, { backgroundColor: 'rgba(0, 0, 0, 0.5)' }]}
          activeOpacity={1}
          onPress={() => setVisible(false)}
        >
          <View
            style={[
              styles.modal,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
            onStartShouldSetResponder={() => true}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>Select {label}</Text>
              <TouchableOpacity
                onPress={() => setVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Feather name="x" size={20} color={colors.foreground} />
              </TouchableOpacity>
            </View>

            <TextInput
              style={[
                styles.searchInput,
                {
                  color: colors.foreground,
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                },
              ]}
              placeholder={`Search ${label.toLowerCase()}...`}
              placeholderTextColor={colors.mutedForeground}
              value={searchText}
              onChangeText={setSearchText}
            />

            <ScrollView style={styles.optionsList} showsVerticalScrollIndicator={false}>
              {filteredOptions.length === 0 ? (
                <View style={styles.noResults}>
                  <Text style={[styles.noResultsText, { color: colors.mutedForeground }]}>
                    No results found
                  </Text>
                </View>
              ) : (
                filteredOptions.map((option) => (
                  <TouchableOpacity
                    key={option}
                    style={[
                      styles.option,
                      {
                        backgroundColor: value === option ? colors.secondary : 'transparent',
                        borderBottomColor: colors.border,
                      },
                    ]}
                    onPress={() => handleSelect(option)}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        {
                          color: value === option ? colors.primary : colors.foreground,
                          fontFamily: value === option ? 'Inter_600SemiBold' : 'Inter_400Regular',
                        },
                      ]}
                    >
                      {option}
                    </Text>
                    {value === option && (
                      <Feather name="check" size={18} color={colors.primary} />
                    )}
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  label: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  button: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  buttonText: { fontSize: 15, fontFamily: 'Inter_400Regular', flex: 1 },
  icon: { marginLeft: 8 },
  errorText: { fontSize: 12, fontFamily: 'Inter_500Medium', marginTop: 4 },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  modal: {
    width: '85%',
    maxHeight: '70%',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 16, fontFamily: 'Inter_600SemiBold', flex: 1 },
  searchInput: {
    margin: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 8,
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
  },
  optionsList: { maxHeight: 300 },
  option: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  optionText: { fontSize: 14, flex: 1 },
  noResults: { padding: 20, alignItems: 'center' },
  noResultsText: { fontSize: 14, fontFamily: 'Inter_400Regular' },
});
