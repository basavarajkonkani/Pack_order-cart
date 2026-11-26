#!/usr/bin/env node

/**
 * Helper script to link a phone number to an admin account
 * 
 * Usage:
 *   node scripts/link-admin-phone.js <admin-email> <phone-number>
 * 
 * Examples:
 *   node scripts/link-admin-phone.js admin@packmonk.com 9876543210
 *   node scripts/link-admin-phone.js admin@packmonk.com +919876543210
 * 
 * Requires:
 *   - Firebase Admin SDK credentials at ./shop-cart-flow-firebase-adminsdk-fbsvc-6ba7f4c7b9.json
 *   - Admin must already exist in Firebase Auth
 *   - Admin must already have role='admin' in Firestore users/{uid}
 */

const admin = require('firebase-admin');
const path = require('path');
const fs = require('fs');

// Load service account
const serviceAccountPath = path.join(__dirname, '../shop-cart-flow-firebase-adminsdk-fbsvc-6ba7f4c7b9.json');
if (!fs.existsSync(serviceAccountPath)) {
  console.error(`ERROR: Service account file not found at ${serviceAccountPath}`);
  console.error('This script requires the Firebase Admin SDK credentials JSON file.');
  process.exit(1);
}

const serviceAccount = require(serviceAccountPath);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  projectId: 'shop-cart-flow',
});

const db = admin.firestore();

/**
 * Normalize phone number to E.164 format
 * Accepts 10-digit Indian numbers or any E.164 format
 */
function normalizePhone(phone) {
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length === 10) {
    return `+91${cleaned}`;
  }
  return `+${cleaned}`;
}

/**
 * Link a phone number to an admin account
 */
async function linkAdminPhone(email, phone) {
  try {
    console.log(`[link-admin-phone] Starting phone linkage for ${email}...`);

    // Verify email is in correct format
    if (!email || !email.includes('@')) {
      throw new Error('Invalid email address format');
    }

    // Find user by email in Firebase Auth
    console.log(`[link-admin-phone] Looking up Firebase user by email: ${email}`);
    let userRecord;
    try {
      userRecord = await admin.auth().getUserByEmail(email);
    } catch (err) {
      if (err.code === 'auth/user-not-found') {
        throw new Error(`User not found in Firebase Auth: ${email}`);
      }
      throw err;
    }

    const uid = userRecord.uid;
    console.log(`[link-admin-phone] Found user: ${uid}`);

    // Verify user has admin role in Firestore
    console.log(`[link-admin-phone] Verifying admin role in Firestore...`);
    const userDoc = await db.collection('users').doc(uid).get();

    if (!userDoc.exists) {
      throw new Error(`User profile not found in Firestore: ${uid}`);
    }

    const userData = userDoc.data();
    if (userData.role !== 'admin') {
      throw new Error(`User does not have admin role. Current role: ${userData.role}`);
    }

    // Normalize phone number
    const normalizedPhone = normalizePhone(phone);
    console.log(`[link-admin-phone] Normalized phone: ${phone} → ${normalizedPhone}`);

    // Verify phone number format
    if (!/^\+\d{10,15}$/.test(normalizedPhone)) {
      throw new Error(`Invalid phone number format after normalization: ${normalizedPhone}`);
    }

    // Check if phone is already linked to another admin
    console.log(`[link-admin-phone] Checking if phone is already linked...`);
    const existingSnapshot = await db
      .collection('users')
      .where('phone', '==', normalizedPhone)
      .where('role', '==', 'admin')
      .limit(1)
      .get();

    if (!existingSnapshot.empty) {
      const existingUid = existingSnapshot.docs[0].id;
      if (existingUid !== uid) {
        console.warn(`WARNING: Phone ${normalizedPhone} is already linked to another admin (uid: ${existingUid})`);
        console.warn('Proceeding with overwrite...');
      }
    }

    // Link phone number to user
    console.log(`[link-admin-phone] Linking phone ${normalizedPhone} to user ${email} (uid: ${uid})`);
    await db.collection('users').doc(uid).update({
      phone: normalizedPhone,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    console.log(`✓ SUCCESS: Phone number ${normalizedPhone} linked to admin ${email}`);
    console.log(`  UID: ${uid}`);
    console.log(`  Email: ${userRecord.email}`);
    console.log(`\nThe admin can now use phone OTP for password recovery.`);

    return uid;
  } catch (error) {
    console.error(`✗ ERROR: ${error.message}`);
    process.exit(1);
  }
}

/**
 * List all admins and their phone numbers
 */
async function listAdmins() {
  try {
    console.log(`[link-admin-phone] Listing all admin accounts...`);

    const snapshot = await db.collection('users').where('role', '==', 'admin').get();

    if (snapshot.empty) {
      console.log('No admin accounts found.');
      return;
    }

    console.log(`\nFound ${snapshot.size} admin(s):\n`);
    console.log('Email'.padEnd(30) + 'Phone'.padEnd(20) + 'UID');
    console.log('-'.repeat(80));

    for (const doc of snapshot.docs) {
      const data = doc.data();
      const uid = doc.id;

      // Get email from Firebase Auth
      let email = '(unknown)';
      try {
        const auth = await admin.auth().getUser(uid);
        email = auth.email || '(no email)';
      } catch (err) {
        // Ignore errors, just use unknown
      }

      const phone = data.phone || '(not set)';
      console.log(email.padEnd(30) + phone.padEnd(20) + uid);
    }

    console.log('\n');
  } catch (error) {
    console.error(`Error listing admins: ${error.message}`);
    process.exit(1);
  }
}

// Parse command line arguments
const args = process.argv.slice(2);

if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
  console.log(`
Usage: node scripts/link-admin-phone.js [options]

Commands:
  link <email> <phone>    Link a phone number to an admin account
  list                    List all admin accounts and their phone numbers
  help                    Show this help message

Examples:
  node scripts/link-admin-phone.js link admin@packmonk.com 9876543210
  node scripts/link-admin-phone.js link admin@packmonk.com +919876543210
  node scripts/link-admin-phone.js list
  node scripts/link-admin-phone.js help

Phone Number Formats Accepted:
  - 10-digit: 9876543210 (auto-prepends +91 for India)
  - E.164: +919876543210
  - With separators: +91 98765 43210 (dashes/spaces removed)
  `);
  process.exit(0);
}

// Route commands
const command = args[0];

if (command === 'list') {
  listAdmins().then(() => process.exit(0));
} else if (command === 'link' || command === 'add') {
  const email = args[1];
  const phone = args[2];

  if (!email || !phone) {
    console.error('ERROR: Missing email or phone number');
    console.error('Usage: node scripts/link-admin-phone.js link <email> <phone>');
    process.exit(1);
  }

  linkAdminPhone(email, phone).then(() => process.exit(0));
} else if (command === 'help') {
  console.log(`
Help: Link Admin Phone Numbers

This script links a phone number to an admin account in Firestore.
Admins can then use phone OTP for password recovery.

Commands:
  list              - Show all admin accounts and their phone numbers
  link <email> <phone> - Link a phone to an admin
  help              - Show help

Requirements:
  - Admin must exist in Firebase Auth
  - Admin must have role='admin' in Firestore users/{uid}
  - Service account credentials must be available

Examples:
  node scripts/link-admin-phone.js list
  node scripts/link-admin-phone.js link admin@packmonk.com 9876543210
  `);
  process.exit(0);
} else {
  console.error(`Unknown command: ${command}`);
  console.error('Run: node scripts/link-admin-phone.js help');
  process.exit(1);
}
