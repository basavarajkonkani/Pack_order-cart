import React, { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { StartupErrorScreen } from '@/components/StartupErrorScreen';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { CartProvider } from '@/context/CartContext';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { useColors } from '@/hooks/useColors';
import {
  initializeErrorReporting,
  recordStartupError,
  hasStartupErrors,
} from '@/lib/startupErrorReporter';

SplashScreen.preventAutoHideAsync();

// Initialize global error reporting as early as possible
// This must be called before any other code that might throw
initializeErrorReporting();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes default
      gcTime: 30 * 60 * 1000, // 30 minutes cache retention
      retry: 2, // Retry failed requests twice
      refetchOnWindowFocus: false, // Don't refetch on app focus
    },
  },
});

function RootLayoutNav() {
  const colors = useColors();
  return (
    <Stack
      screenOptions={{
        headerBackTitle: 'Back',
        headerStyle: { backgroundColor: colors.card },
        headerTintColor: colors.primary,
        headerTitleStyle: { fontFamily: 'Inter_600SemiBold', color: colors.foreground },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="configure" options={{ headerShown: false }} />
      <Stack.Screen name="stock-product/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="verify-mobile" options={{ headerShown: false }} />
      <Stack.Screen name="checkout" options={{ headerShown: false }} />
      <Stack.Screen name="order-success" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="order-tracking" options={{ headerShown: false }} />
      <Stack.Screen name="saved-addresses" options={{ headerShown: false }} />
      <Stack.Screen name="gst-details" options={{ headerShown: false }} />
      <Stack.Screen name="wishlist" options={{ headerShown: false }} />
      <Stack.Screen name="design-assistance" options={{ headerShown: false }} />
      <Stack.Screen name="help-support" options={{ headerShown: false }} />
      <Stack.Screen name="privacy-policy" options={{ headerShown: false }} />
      <Stack.Screen name="terms-of-service" options={{ headerShown: false }} />
    </Stack>
  );
}

/**
 * Wrapper that ensures auth is initialized before rendering navigation.
 * This prevents race conditions where RootLayoutNav renders before
 * auth state is ready, causing crashes in release builds.
 * 
 * If auth initialization fails, show an error screen instead.
 */
function RootLayoutWithAuth() {
  const { loading, initError } = useAuth();

  // If auth initialization encountered an error, show the error screen
  if (initError) {
    return (
      <StartupErrorScreen
        title="Initialization Failed"
        subtitle={`Failed to initialize authentication: ${initError.message || 'Unknown error'}. Please restart the app.`}
        showDetails={__DEV__}
      />
    );
  }

  // Don't render the router/navigation until auth has completed initialization
  // (either succeeded or failed). This ensures onAuthStateChanged has fired
  // and loading is false.
  if (loading) {
    return null;
  }

  return <RootLayoutNav />;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    // Record any font loading errors
    if (fontError) {
      recordStartupError(
        fontError.message || 'Font loading failed',
        'error',
        'Font initialization',
        fontError.stack
      );
    }

    // Hide splash screen when fonts finish loading (or if there's an error)
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch((err) => {
        console.warn('[splash] hideAsync failed:', err);
        recordStartupError(
          err instanceof Error ? err.message : 'Unknown error',
          'error',
          'Splash screen hide',
          err instanceof Error ? err.stack : undefined
        );
      });
    }
  }, [fontsLoaded, fontError]);

  // If fonts failed to load, show error screen
  if (fontError) {
    return (
      <SafeAreaProvider>
        <ErrorBoundary>
          <StartupErrorScreen
            title="Font Loading Failed"
            subtitle="Failed to load app fonts. Please restart the app."
            showDetails={__DEV__}
          />
        </ErrorBoundary>
      </SafeAreaProvider>
    );
  }

  // Don't render anything until fonts are loaded
  if (!fontsLoaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardProvider>
              <AuthProvider>
                <CartProvider>
                  <RootLayoutWithAuth />
                </CartProvider>
              </AuthProvider>
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
