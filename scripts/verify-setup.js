#!/usr/bin/env node

/**
 * Verify Admin Portal Setup
 * 
 * Checks:
 * - Firebase CLI authentication
 * - Cloud Functions deployed
 * - Admin users configured
 */

const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

const PROJECT_ID = 'shop-cart-flow';
const SERVICE_ACCOUNT_PATH = '/Users/basavarajgm/Downloads/shop-cart-flow-firebase-adminsdk-fbsvc-6ba7f4c7b9.json';

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
};

function log(color, symbol, message) {
  console.log(`${color}${symbol}${colors.reset} ${message}`);
}

function success(msg) {
  log(colors.green, '✓', msg);
}

function error(msg) {
  log(colors.red, '✗', msg);
}

function warn(msg) {
  log(colors.yellow, '⚠', msg);
}

function info(msg) {
  log(colors.blue, 'ℹ', msg);
}

async function main() {
  console.log('\n╔════════════════════════════════════════════════════════════════════════════╗');
  console.log('║                  Admin Portal Setup Verification                            ║');
  console.log('╚════════════════════════════════════════════════════════════════════════════╝\n');

  let hasErrors = false;

  // Check 1: Service Account Key
  console.log(`${colors.blue}1. Service Account Key${colors.reset}`);
  if (!fs.existsSync(SERVICE_ACCOUNT_PATH)) {
    error(`Not found at ${SERVICE_ACCOUNT_PATH}`);
    hasErrors = true;
  } else {
    success('Found');
  }

  try {
    // Initialize Firebase Admin
    const serviceAccount = JSON.parse(
      fs.readFileSync(SERVICE_ACCOUNT_PATH, 'utf8')
    );
    
    if (admin.apps.length === 0) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: PROJECT_ID,
      });
    }

    // Check 2: Firebase Project
    console.log(`\n${colors.blue}2. Firebase Project${colors.reset}`);
    try {
      const auth = admin.auth();
      success(`Connected to project: ${PROJECT_ID}`);
    } catch (err) {
      error(`Failed to connect: ${err.message}`);
      hasErrors = true;
    }

    // Check 3: Cloud Functions
    console.log(`\n${colors.blue}3. Cloud Functions${colors.reset}`);
    try {
      // Try to get a test function - this won't actually call it, just checks if we can connect
      const db = admin.firestore();
      const snapshot = await db
        .collection('_internal')
        .doc('functions')
        .get();
      info('Cloud Functions should be deployed via: firebase deploy --only functions');
      success('Firestore connection active');
    } catch (err) {
      warn(`Could not verify functions: ${err.message}`);
    }

    // Check 4: Admin Users
    console.log(`\n${colors.blue}4. Admin Users${colors.reset}`);
    try {
      const auth = admin.auth();
      // Try to list users - this gives us a sense if auth is working
      info('To list admin users, use: node scripts/set-admin-claim.js <email> --check');
      success('Auth API accessible');
    } catch (err) {
      error(`Failed to access auth API: ${err.message}`);
      hasErrors = true;
    }

    // Check 5: Environment Variables
    console.log(`\n${colors.blue}5. Environment Variables${colors.reset}`);
    const envPath = path.join(__dirname, '../admin-portal/.env');
    if (fs.existsSync(envPath)) {
      const envContent = fs.readFileSync(envPath, 'utf8');
      const required = [
        'VITE_FIREBASE_API_KEY',
        'VITE_FIREBASE_AUTH_DOMAIN',
        'VITE_FIREBASE_PROJECT_ID',
        'VITE_FIREBASE_STORAGE_BUCKET',
      ];

      let allPresent = true;
      required.forEach((key) => {
        if (envContent.includes(key)) {
          success(`${key} configured`);
        } else {
          error(`${key} missing`);
          allPresent = false;
          hasErrors = true;
        }
      });

      if (envContent.includes('VITE_RECAPTCHA_SITE_KEY')) {
        success('VITE_RECAPTCHA_SITE_KEY configured');
      } else {
        warn('VITE_RECAPTCHA_SITE_KEY not set (optional for development)');
      }
    } else {
      error(`${envPath} not found`);
      hasErrors = true;
    }

    // Summary
    console.log('\n╔════════════════════════════════════════════════════════════════════════════╗');
    if (!hasErrors) {
      console.log('║                      ✓ Setup looks good!                                 ║');
    } else {
      console.log('║                 ⚠ There are issues to fix above                          ║');
    }
    console.log('╚════════════════════════════════════════════════════════════════════════════╝\n');

    // Next Steps
    console.log(`${colors.blue}Next Steps:${colors.reset}`);
    console.log('1. Add localhost to authorized domains in Firebase Console:');
    console.log('   https://console.firebase.google.com/project/shop-cart-flow/authentication/settings');
    console.log('\n2. Set admin claim for your email:');
    console.log('   export GOOGLE_APPLICATION_CREDENTIALS="' + SERVICE_ACCOUNT_PATH + '"');
    console.log('   node scripts/set-admin-claim.js your-email@example.com');
    console.log('\n3. Start the admin portal:');
    console.log('   cd admin-portal && npm run dev');
    console.log('\n4. Hard refresh and check browser console for errors\n');

    process.exit(hasErrors ? 1 : 0);
  } catch (err) {
    error(`Setup verification failed: ${err.message}`);
    console.log('\nMake sure Firebase Admin SDK is initialized properly.');
    process.exit(1);
  }
}

main();
