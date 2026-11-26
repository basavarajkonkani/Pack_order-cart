#!/usr/bin/env node

/**
 * Verify Android Phone Auth Configuration
 *
 * Checks that everything required for Firebase's silent app verification
 * (Play Integrity) is in place so that the reCAPTCHA browser fallback is
 * NOT triggered on Android:
 *
 *   1. Debug keystore SHA-1 and SHA-256 are readable.
 *   2. google-services.json package name matches the build variant.
 *   3. The SHA-1 fingerprint is registered in the Firebase Console
 *      (queried via the Firebase CLI).
 *
 * Usage:
 *   node scripts/verify-android-auth.js            # checks production config
 *   node scripts/verify-android-auth.js otpdebug    # checks otpdebug config
 *
 * Prerequisites:
 *   - Firebase CLI authenticated: npx firebase login
 *   - keytool on PATH (comes with the JDK/Android Studio)
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const PROJECT_ID = 'shop-cart-flow';

const APP_IDS = {
  production: '1:1057639253945:android:93c80ebc7efc96baa29868',
  otpdebug: '1:1057639253945:android:56a398199e8230b4a29868',
};

const PACKAGE_NAMES = {
  production: 'com.pacmonk.app',
  otpdebug: 'com.pacmonk.app.otpdebug',
};

const GOOGLE_SERVICES_FILES = {
  production: 'google-services.json',
  otpdebug: 'google-services.otpdebug.json',
};

const c = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  dim: '\x1b[2m',
};

const variant = process.argv[2] === 'otpdebug' ? 'otpdebug' : 'production';
const appId = APP_IDS[variant];
const expectedPackage = PACKAGE_NAMES[variant];
const gsFilePath = path.join(PROJECT_ROOT, GOOGLE_SERVICES_FILES[variant]);

function ok(msg) { console.log(`${c.green}  ✓${c.reset} ${msg}`); }
function fail(msg) { console.log(`${c.red}  ✗${c.reset} ${msg}`); }
function warn(msg) { console.log(`${c.yellow}  ⚠${c.reset} ${msg}`); }
function info(msg) { console.log(`${c.blue}  ℹ${c.reset} ${msg}`); }
function heading(msg) { console.log(`\n${c.blue}${msg}${c.reset}`); }

let hasErrors = false;

function run(cmd, opts = {}) {
  try {
    return execSync(cmd, { encoding: 'utf8', cwd: PROJECT_ROOT, ...opts }).trim();
  } catch {
    return null;
  }
}

// ── 1. Debug keystore SHA fingerprints ──────────────────────────────────────
heading('1. Debug keystore SHA fingerprints');

const keystorePath = path.join(PROJECT_ROOT, 'android', 'app', 'debug.keystore');
if (!fs.existsSync(keystorePath)) {
  fail('debug.keystore not found at android/app/debug.keystore');
  hasErrors = true;
} else {
  ok('debug.keystore found');

  const keytoolOut = run(
    `keytool -list -v -keystore "${keystorePath}" -storepass android -alias androiddebugkey 2>/dev/null`
  );

  if (!keytoolOut) {
    fail('Could not read SHA fingerprints from debug.keystore (keytool missing or failed)');
    hasErrors = true;
  } else {
    const sha1Match = keytoolOut.match(/SHA1:\s*([0-9A-Fa-f:]+)/);
    const sha256Match = keytoolOut.match(/SHA256:\s*([0-9A-Fa-f:]+)/);

    if (sha1Match) {
      const sha1 = sha1Match[1].toUpperCase();
      ok(`SHA-1:   ${sha1}`);
      process.env._DEBUG_SHA1 = sha1.replace(/:/g, '').toLowerCase();
    } else {
      fail('SHA-1 not found in keytool output');
      hasErrors = true;
    }

    if (sha256Match) {
      const sha256 = sha256Match[1].toUpperCase();
      ok(`SHA-256: ${sha256}`);
      process.env._DEBUG_SHA256 = sha256.replace(/:/g, '').toLowerCase();
    } else {
      fail('SHA-256 not found in keytool output');
      hasErrors = true;
    }
  }
}

// ── 2. google-services.json ────────────────────────────────────────────────
heading('2. google-services.json');

if (!fs.existsSync(gsFilePath)) {
  fail(`${GOOGLE_SERVICES_FILES[variant]} not found`);
  hasErrors = true;
} else {
  ok(`${GOOGLE_SERVICES_FILES[variant]} found`);

  try {
    const gs = JSON.parse(fs.readFileSync(gsFilePath, 'utf8'));
    const client = gs.client?.find(
      (c) => c.client_info?.android_client_info?.package_name === expectedPackage
    );

    if (!client) {
      fail(`No client entry for package "${expectedPackage}" in ${GOOGLE_SERVICES_FILES[variant]}`);
      hasErrors = true;
    } else {
      ok(`Package name matches: ${expectedPackage}`);
      ok(`App ID: ${client.client_info?.mobilesdk_app_id}`);
    }

    // API key check
    if (gs.client?.[0]?.api_key?.[0]?.current_key) {
      ok('API key present');
    } else {
      fail('API key missing');
      hasErrors = true;
    }
  } catch {
    fail(`Could not parse ${GOOGLE_SERVICES_FILES[variant]}`);
    hasErrors = true;
  }
}

// ── 3. Firebase Console SHA registrations ──────────────────────────────────
heading('3. Firebase Console SHA registrations');

const shaListRaw = run(
  `npx firebase apps:android:sha:list ${appId} --project ${PROJECT_ID} 2>&1`
);

if (!shaListRaw || shaListRaw.includes('ERROR')) {
  fail('Could not query Firebase Console SHA registrations');
  warn('Make sure Firebase CLI is authenticated: npx firebase login');
  hasErrors = true;
} else {
  ok('Firebase Console reachable');

  const debugSha1 = process.env._DEBUG_SHA1;
  const debugSha256 = process.env._DEBUG_SHA256;

  // Strip ANSI escape codes so the hex hashes and SHA type labels are
  // parseable with a simple regex (the Firebase CLI table is color-coded).
  const cleaned = shaListRaw.replace(/\x1b\[[0-9;]*m/g, '');

  let foundSha1 = false;
  let foundSha256 = false;

  for (const line of cleaned.split('\n')) {
    const hashMatch = line.match(/([0-9a-f]{40,64})\s.*?(SHA_1|SHA_256)/i);
    if (!hashMatch) continue;

    const hash = hashMatch[1].toLowerCase();
    const type = hashMatch[2].toUpperCase();

    if (type === 'SHA_1' && hash === debugSha1) {
      ok('SHA-1 registered in Firebase Console ✓');
      foundSha1 = true;
    }
    if (type === 'SHA_256' && hash === debugSha256) {
      ok('SHA-256 registered in Firebase Console ✓');
      foundSha256 = true;
    }
  }

  if (!foundSha1) {
    fail('SHA-1 NOT registered in Firebase Console — reCAPTCHA WILL appear on Android');
    hasErrors = true;
    info('Register it with:');
    if (debugSha1) {
      const sha1Colons = debugSha1.match(/.{2}/g).join(':').toUpperCase();
      info(`  npx firebase apps:android:sha:create ${appId} "${sha1Colons}" --project ${PROJECT_ID}`);
    }
  }

  if (!foundSha256) {
    warn('SHA-256 not registered in Firebase Console (recommended but not required for Play Integrity)');
    if (debugSha256) {
      const sha256Colons = debugSha256.match(/.{2}/g).join(':').toUpperCase();
      info('Register it with:');
      info(`  npx firebase apps:android:sha:create ${appId} "${sha256Colons}" --project ${PROJECT_ID}`);
    }
  }
}

// ── 4. Summary ─────────────────────────────────────────────────────────────
heading('4. Summary');

if (!hasErrors) {
  console.log(`${c.green}  ✓ Android phone auth is properly configured.${c.reset}`);
  console.log(`${c.dim}  Play Integrity should work — reCAPTCHA should NOT appear.${c.reset}`);
  console.log(`${c.dim}  If reCAPTCHA still appears, verify the Play Integrity API is enabled:${c.reset}`);
  console.log(`${c.dim}  https://console.cloud.google.com/apis/library/playintegrity.googleapis.com?project=${PROJECT_ID}${c.reset}`);
} else {
  console.log(`${c.red}  ✗ Configuration issues found above. Fix them to avoid reCAPTCHA.${c.reset}`);
  console.log(`${c.dim}  After fixing, rebuild the app: eas build --profile ${variant} --platform android${c.reset}`);
}

console.log();
process.exit(hasErrors ? 1 : 0);
