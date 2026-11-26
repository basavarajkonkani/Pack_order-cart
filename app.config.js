/**
 * Dynamic Expo config.
 *
 * When APP_VARIANT=otpdebug this config overrides:
 *   - android.package          → com.pacmonk.app.otpdebug
 *   - android.googleServicesFile → ./google-services.otpdebug.json
 *   - name                     → Pacmonk OTP Debug
 *   - EXPO_PUBLIC_FIREBASE_APP_ID (env) is also set by the EAS otpdebug profile
 *
 * All other variants (undefined / production) fall through to the values in
 * app.json unchanged — production is completely unaffected.
 */

const IS_OTP_DEBUG = process.env.APP_VARIANT === 'otpdebug';

/** @type {import('expo/config').ExpoConfig} */
const config = {
  // Re-export everything from app.json, then selectively override.
  ...require('./app.json').expo,

  // Human-readable label so the debug APK is visually distinct on the device.
  name: IS_OTP_DEBUG ? 'Pacmonk OTP Debug' : 'Pacmonk',

  android: {
    ...require('./app.json').expo.android,

    // Override the package name for the debug build only.
    package: IS_OTP_DEBUG ? 'com.pacmonk.app.otpdebug' : 'com.pacmonk.app',

    // Point to the matching google-services file.
    // The otpdebug file must contain a client entry for com.pacmonk.app.otpdebug
    // with the mobilesdk_app_id obtained from Firebase Console.
    googleServicesFile: IS_OTP_DEBUG
      ? './google-services.otpdebug.json'
      : './google-services.json',
  },
};

module.exports = config;
