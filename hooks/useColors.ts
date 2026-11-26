import { useColorScheme } from 'react-native';
import colors from '@/constants/colors';

/**
 * Returns the design tokens for the current color scheme.
 *
 * The returned object contains all color tokens for the active palette
 * plus scheme-independent values like `radius`.
 *
 * Falls back to the light palette when no dark key is defined in
 * constants/colors.ts (the scaffold ships light-only by default).
 * When a sibling web artifact's dark tokens are synced into a `dark`
 * key, this hook will automatically switch palettes based on the
 * device's appearance setting.
 *
 * On Android, useColorScheme() may return null during early initialization.
 * This hook defensively falls back to light palette.
 */
export function useColors() {
  const scheme = useColorScheme();
  
  // Defensive check: useColorScheme can return null on Android during initialization
  // or if system appearance is not available. Always fall back to light.
  const palette = (scheme === 'dark' && 'dark' in colors)
    ? (colors as unknown as Record<string, typeof colors.light>).dark
    : colors.light;
  
  // Additional defensive checks to ensure all required colors exist
  if (!palette || typeof palette !== 'object') {
    console.warn('[useColors] Invalid palette, falling back to light colors');
    return { ...colors.light, radius: colors.radius };
  }
  
  return { ...palette, radius: colors.radius };
}
