import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { Feather } from '@expo/vector-icons';
import { reloadAppAsync } from 'expo';
import {
  getStartupErrors,
  formatStartupErrorsForDisplay,
  clearStartupErrors,
} from '@/lib/startupErrorReporter';

export type StartupErrorScreenProps = {
  /**
   * If provided, this message is shown above the error details.
   * Use for high-level context (e.g., "App failed to initialize").
   */
  title?: string;

  /**
   * If provided, this message is shown below the title.
   * Use for recovery instructions (e.g., "Try restarting the app").
   */
  subtitle?: string;

  /**
   * Called when user taps "Try Again" button.
   * If not provided, defaults to reloading the app.
   */
  onRetry?: () => Promise<void>;

  /**
   * If true, shows a "View Details" button to inspect error log (dev only).
   */
  showDetails?: boolean;
};

export function StartupErrorScreen({
  title = 'App Initialization Failed',
  subtitle = 'An error occurred while starting the app. Please try restarting.',
  onRetry,
  showDetails = __DEV__,
}: StartupErrorScreenProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [isLoading, setIsLoading] = useState(false);
  const [isDetailsVisible, setIsDetailsVisible] = useState(false);
  const startupErrors = getStartupErrors();

  const handleRetry = async () => {
    try {
      setIsLoading(true);

      if (onRetry) {
        await onRetry();
      } else {
        // Default: reload the app
        await reloadAppAsync();
      }
    } catch (err) {
      console.error('[StartupErrorScreen] Retry failed:', err);
      // Let user tap again
    } finally {
      setIsLoading(false);
    }
  };

  const monoFont = Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Feather
            name="alert-triangle"
            size={48}
            color={colors.destructive}
          />
        </View>

        <Text style={[styles.title, { color: colors.foreground }]}>
          {title}
        </Text>

        <Text
          style={[
            styles.subtitle,
            { color: colors.mutedForeground },
          ]}
        >
          {subtitle}
        </Text>

        {startupErrors.length > 0 && showDetails && (
          <View
            style={[
              styles.errorSummary,
              { backgroundColor: colors.destructive, opacity: 0.1 },
            ]}
          >
            <Text
              style={[
                styles.errorCount,
                { color: colors.destructive },
              ]}
            >
              {startupErrors.length} error{startupErrors.length === 1 ? '' : 's'} recorded
            </Text>
          </View>
        )}

        <Pressable
          onPress={handleRetry}
          disabled={isLoading}
          style={({ pressed }) => [
            styles.button,
            {
              backgroundColor: isLoading ? colors.mutedForeground : colors.primary,
              opacity: pressed && !isLoading ? 0.9 : 1,
              transform: [{ scale: pressed && !isLoading ? 0.98 : 1 }],
            },
          ]}
        >
          <Text
            style={[
              styles.buttonText,
              { color: colors.primaryForeground },
            ]}
          >
            {isLoading ? 'Retrying...' : 'Try Again'}
          </Text>
        </Pressable>

        {showDetails && startupErrors.length > 0 && (
          <Pressable
            onPress={() => setIsDetailsVisible(true)}
            style={({ pressed }) => [
              styles.detailsButton,
              {
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <Text
              style={[
                styles.detailsButtonText,
                { color: colors.primary },
              ]}
            >
              View Details
            </Text>
          </Pressable>
        )}
      </View>

      {/* Details Modal (Dev Only) */}
      {showDetails && (
        <Modal
          visible={isDetailsVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setIsDetailsVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.modalContainer,
                { backgroundColor: colors.background },
              ]}
            >
              <View
                style={[
                  styles.modalHeader,
                  { borderBottomColor: colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.modalTitle,
                    { color: colors.foreground },
                  ]}
                >
                  Startup Error Details
                </Text>
                <Pressable
                  onPress={() => setIsDetailsVisible(false)}
                  style={({ pressed }) => [
                    styles.closeButton,
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  <Feather name="x" size={24} color={colors.foreground} />
                </Pressable>
              </View>

              <ScrollView
                style={styles.modalScrollView}
                contentContainerStyle={[
                  styles.modalScrollContent,
                  { paddingBottom: insets.bottom + 16 },
                ]}
                showsVerticalScrollIndicator
              >
                <View
                  style={[
                    styles.errorContainer,
                    { backgroundColor: colors.card },
                  ]}
                >
                  <Text
                    style={[
                      styles.errorText,
                      {
                        color: colors.foreground,
                        fontFamily: monoFont,
                      },
                    ]}
                    selectable
                  >
                    {formatStartupErrorsForDisplay()}
                  </Text>
                </View>

                <Pressable
                  onPress={() => {
                    clearStartupErrors();
                    setIsDetailsVisible(false);
                  }}
                  style={({ pressed }) => [
                    styles.clearButton,
                    {
                      backgroundColor: colors.card,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.clearButtonText,
                      { color: colors.mutedForeground },
                    ]}
                  >
                    Clear Error Log
                  </Text>
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    width: '100%',
    maxWidth: 600,
  },
  iconContainer: {
    marginBottom: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 40,
  },
  subtitle: {
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 8,
  },
  errorSummary: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    marginVertical: 8,
  },
  errorCount: {
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
  },
  button: {
    paddingVertical: 16,
    borderRadius: 8,
    paddingHorizontal: 24,
    minWidth: 200,
    marginTop: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  buttonText: {
    fontWeight: '600',
    textAlign: 'center',
    fontSize: 16,
  },
  detailsButton: {
    marginTop: 12,
    padding: 8,
  },
  detailsButtonText: {
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    width: '100%',
    height: '90%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '600',
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScrollView: {
    flex: 1,
  },
  modalScrollContent: {
    padding: 16,
    gap: 16,
  },
  errorContainer: {
    width: '100%',
    borderRadius: 8,
    overflow: 'hidden',
    padding: 16,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 18,
    width: '100%',
  },
  clearButton: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    marginBottom: 8,
  },
  clearButtonText: {
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
  },
});
