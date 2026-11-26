#!/bin/bash

# Setup script for Admin Portal Firebase configuration
# This script helps you:
# 1. Add authorized domains
# 2. Set admin claims for users
# 3. Verify the setup works

set -e

PROJECT_ID="shop-cart-flow"
SERVICE_ACCOUNT="/Users/basavarajgm/Downloads/shop-cart-flow-firebase-adminsdk-fbsvc-6ba7f4c7b9.json"

echo ""
echo "╔════════════════════════════════════════════════════════════════════════════╗"
echo "║                   Admin Portal Firebase Setup                              ║"
echo "╚════════════════════════════════════════════════════════════════════════════╝"
echo ""

# Step 1: Verify Firebase CLI
echo "Step 1: Checking Firebase CLI..."
if ! firebase projects:list > /dev/null 2>&1; then
  echo "❌ Firebase CLI not authenticated"
  echo "   Run: firebase login"
  exit 1
fi
echo "✓ Firebase CLI authenticated"
echo ""

# Step 2: Check service account
echo "Step 2: Checking service account key..."
if [ ! -f "$SERVICE_ACCOUNT" ]; then
  echo "❌ Service account not found at $SERVICE_ACCOUNT"
  echo "   Download it from Firebase Console → Project settings → Service accounts"
  exit 1
fi
echo "✓ Service account key found"
echo ""

# Step 3: Prompt for admin email
echo "Step 3: Set admin claim for user"
read -p "Enter admin email address: " ADMIN_EMAIL

if [ -z "$ADMIN_EMAIL" ]; then
  echo "❌ Email is required"
  exit 1
fi

echo ""
echo "Setting up admin for: $ADMIN_EMAIL"
echo ""

# Export the service account and set the admin claim
export GOOGLE_APPLICATION_CREDENTIALS="$SERVICE_ACCOUNT"
node scripts/set-admin-claim.js "$ADMIN_EMAIL" --check || true

echo ""
echo "✓ Ready to apply admin claim"
read -p "Proceed? (y/n) " -n 1 -r
echo ""
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  echo "Cancelled."
  exit 0
fi

echo ""
echo "Setting admin claim..."
node scripts/set-admin-claim.js "$ADMIN_EMAIL"

echo ""
echo "╔════════════════════════════════════════════════════════════════════════════╗"
echo "║                          ✓ Setup Complete!                                ║"
echo "╚════════════════════════════════════════════════════════════════════════════╝"
echo ""
echo "Next steps:"
echo ""
echo "1. Make sure authorized domains are added:"
echo "   https://console.firebase.google.com/project/$PROJECT_ID/authentication/settings"
echo ""
echo "2. Domains to add (if not already added):"
echo "   - localhost:5173"
echo "   - localhost:3000"
echo "   - 127.0.0.1:5173"
echo "   - shop-cart-flow-admin.web.app"
echo ""
echo "3. User '$ADMIN_EMAIL' must sign out and back in"
echo ""
echo "4. Hard refresh admin portal: Cmd+Shift+R on Mac"
echo ""
