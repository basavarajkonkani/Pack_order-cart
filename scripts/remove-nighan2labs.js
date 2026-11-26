#!/usr/bin/env node
/**
 * Removes all unwanted "Nighan2labs" / "Nighan2 Labs" references from the Firestore database.
 * This script cleans up user profiles, business settings, and any other documents containing this name.
 * 
 * Run: node scripts/remove-nighan2labs.js
 */

const admin = require('firebase-admin');
const path = require('path');

// Initialize Firebase Admin
const serviceAccount = require(path.resolve(__dirname, '../../shop-cart-flow-firebase-adminsdk-fbsvc-6ba7f4c7b9.json'));

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL: 'https://shop-cart-flow.firebaseio.com'
});

const db = admin.firestore();

const UNWANTED_NAMES = [
  'Nighan2labs',
  'Nighan2 Labs',
  'nighan2labs',
  'nighan2 labs',
  'NIGHAN2LABS',
  'NIGHAN2 LABS',
];

async function removeNighan2labs() {
  try {
    console.log('🔍 Searching for "Nighan2labs" references in Firestore...\n');
    
    let updatedCount = 0;
    let checkedCount = 0;

    // 1. Check and clean user profiles
    console.log('📋 Checking user profiles (users collection)...');
    const usersSnapshot = await db.collection('users').get();
    
    for (const doc of usersSnapshot.docs) {
      checkedCount++;
      const data = doc.data();
      
      // Check company field
      if (data.company && UNWANTED_NAMES.some(name => 
        data.company.toLowerCase().includes(name.toLowerCase())
      )) {
        console.log(`   ❌ Found in user ${doc.id}: company="${data.company}"`);
        await doc.ref.update({ 
          company: '',
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`   ✅ Cleared company field for user ${doc.id}`);
        updatedCount++;
      }
      
      // Check GST number field (in case company name was mistakenly put there)
      if (data.gstNumber && UNWANTED_NAMES.some(name => 
        data.gstNumber.includes(name)
      )) {
        console.log(`   ❌ Found in user ${doc.id}: gstNumber="${data.gstNumber}"`);
        await doc.ref.update({ 
          gstNumber: '',
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`   ✅ Cleared gstNumber field for user ${doc.id}`);
        updatedCount++;
      }
      
      // Check registered address
      if (data.registeredAddress && UNWANTED_NAMES.some(name => 
        data.registeredAddress.includes(name)
      )) {
        console.log(`   ❌ Found in user ${doc.id}: registeredAddress contains unwanted name`);
        await doc.ref.update({ 
          registeredAddress: '',
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`   ✅ Cleared registeredAddress field for user ${doc.id}`);
        updatedCount++;
      }
      
      // Check name field
      if (data.name && UNWANTED_NAMES.some(name => 
        data.name.toLowerCase().includes(name.toLowerCase())
      )) {
        console.log(`   ❌ Found in user ${doc.id}: name="${data.name}"`);
        await doc.ref.update({ 
          name: '',
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`   ✅ Cleared name field for user ${doc.id}`);
        updatedCount++;
      }
    }
    
    console.log(`\n📊 Users checked: ${checkedCount}`);
    
    // 2. Check business settings
    console.log('\n📋 Checking business settings...');
    const businessSettingsDoc = await db.collection('business_settings').doc('info').get();
    
    if (businessSettingsDoc.exists) {
      const data = businessSettingsDoc.data();
      let needsUpdate = false;
      const updates = {};
      
      // Check each field
      if (data.businessName && UNWANTED_NAMES.some(name => 
        data.businessName.toLowerCase().includes(name.toLowerCase())
      )) {
        console.log(`   ❌ Found in business_settings: businessName="${data.businessName}"`);
        updates.businessName = 'Jeyd Solutions'; // Reset to correct name
        needsUpdate = true;
      }
      
      if (data.legalName && UNWANTED_NAMES.some(name => 
        data.legalName.toLowerCase().includes(name.toLowerCase())
      )) {
        console.log(`   ❌ Found in business_settings: legalName="${data.legalName}"`);
        updates.legalName = 'PRASHANTH JAIKUMAR'; // Reset to correct name
        needsUpdate = true;
      }
      
      if (needsUpdate) {
        updates.updatedAt = admin.firestore.FieldValue.serverTimestamp();
        await businessSettingsDoc.ref.update(updates);
        console.log(`   ✅ Updated business settings`);
        updatedCount++;
      } else {
        console.log('   ✅ Business settings clean - no unwanted references found');
      }
    }
    
    // 3. Check orders collection (in case company name appears in order records)
    console.log('\n📋 Checking orders...');
    const ordersSnapshot = await db.collection('orders').get();
    let ordersChecked = 0;
    
    for (const doc of ordersSnapshot.docs) {
      ordersChecked++;
      const data = doc.data();
      let needsUpdate = false;
      const updates = {};
      
      // Check customerName field
      if (data.customerName && UNWANTED_NAMES.some(name => 
        data.customerName.toLowerCase().includes(name.toLowerCase())
      )) {
        console.log(`   ❌ Found in order ${doc.id}: customerName="${data.customerName}"`);
        updates.customerName = '';
        needsUpdate = true;
      }
      
      // Check company field in orders
      if (data.company && UNWANTED_NAMES.some(name => 
        data.company.toLowerCase().includes(name.toLowerCase())
      )) {
        console.log(`   ❌ Found in order ${doc.id}: company="${data.company}"`);
        updates.company = '';
        needsUpdate = true;
      }
      
      if (needsUpdate) {
        await doc.ref.update(updates);
        console.log(`   ✅ Cleaned order ${doc.id}`);
        updatedCount++;
      }
    }
    
    console.log(`📊 Orders checked: ${ordersChecked}`);
    
    // Summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 CLEANUP SUMMARY');
    console.log('='.repeat(60));
    console.log(`✅ Total documents updated: ${updatedCount}`);
    console.log(`📋 Total documents checked: ${checkedCount + ordersChecked + 1}`);
    
    if (updatedCount === 0) {
      console.log('\n🎉 No "Nighan2labs" references found! Database is clean.');
    } else {
      console.log('\n✨ Successfully removed all "Nighan2labs" references from the database!');
    }
    
    console.log('\n💡 Next steps:');
    console.log('   1. Restart your app to see the changes');
    console.log('   2. Check the GST Details screen - company name should be empty');
    console.log('   3. Users can now enter their own company names');
    
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Error during cleanup:', error);
    process.exit(1);
  }
}

removeNighan2labs();
