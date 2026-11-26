#!/usr/bin/env node

/**
 * List all admin users in the project
 * 
 * Usage:
 *   export GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json
 *   node scripts/list-admins.js
 */

const admin = require('firebase-admin');
const fs = require('fs');

function assertCredentials() {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error(
      'Missing GOOGLE_APPLICATION_CREDENTIALS environment variable.\n' +
        '\nUsage:\n' +
        '  export GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json\n' +
        '  node scripts/list-admins.js'
    );
    process.exit(1);
  }
}

async function main() {
  assertCredentials();

  admin.initializeApp({ credential: admin.credential.applicationDefault() });

  console.log('\n╔════════════════════════════════════════════════════════════════════════════╗');
  console.log('║                         Admin Users Report                                   ║');
  console.log('╚════════════════════════════════════════════════════════════════════════════╝\n');

  try {
    const db = admin.firestore();
    
    // Get all users with admin role/claim
    console.log('Fetching admin users from Firestore...\n');
    
    const snapshot = await db.collection('users').where('role', '==', 'admin').get();
    
    if (snapshot.empty) {
      console.log('⚠️  No admin users found in users collection');
    } else {
      console.log(`Found ${snapshot.size} admin user(s):\n`);
      
      let index = 1;
      snapshot.forEach((doc) => {
        const data = doc.data();
        console.log(`${index}. UID: ${doc.id}`);
        if (data.email) console.log(`   Email: ${data.email}`);
        if (data.displayName) console.log(`   Name: ${data.displayName}`);
        if (data.role) console.log(`   Role: ${data.role}`);
        console.log('');
        index++;
      });
    }

    // Also check auth claims
    console.log('Checking Firebase Auth claims...\n');
    
    try {
      const listUsersResult = await admin.auth().listUsers(100);
      
      const adminsWithClaim = [];
      listUsersResult.users.forEach((user) => {
        if (user.customClaims && user.customClaims.admin === true) {
          adminsWithClaim.push({
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
          });
        }
      });

      if (adminsWithClaim.length === 0) {
        console.log('⚠️  No users with admin custom claim found');
      } else {
        console.log(`Found ${adminsWithClaim.length} user(s) with admin claim:\n`);
        
        adminsWithClaim.forEach((user, index) => {
          console.log(`${index + 1}. Email: ${user.email || 'N/A'}`);
          console.log(`   UID: ${user.uid}`);
          console.log(`   Display Name: ${user.displayName || 'N/A'}`);
          console.log('');
        });
      }
    } catch (err) {
      console.log(`Could not list Firebase Auth users: ${err.message}`);
    }

    console.log('╔════════════════════════════════════════════════════════════════════════════╗');
    console.log('║                            Commands                                         ║');
    console.log('╚════════════════════════════════════════════════════════════════════════════╝\n');
    console.log('Grant admin access to a user:');
    console.log('  node scripts/set-admin-claim.js user@example.com\n');
    console.log('Revoke admin access from a user:');
    console.log('  node scripts/set-admin-claim.js user@example.com --revoke\n');
    console.log('Check admin status of a user:');
    console.log('  node scripts/set-admin-claim.js user@example.com --check\n');

    process.exit(0);
  } catch (err) {
    console.error('Error:', err.message || err);
    process.exit(1);
  }
}

main();
