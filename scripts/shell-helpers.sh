# Add these functions to your ~/.zshrc or ~/.bashrc for easier access

# Admin Portal Setup Helpers

# Set service account key path
export SCF_SERVICE_ACCOUNT="/Users/basavarajgm/Downloads/shop-cart-flow-firebase-adminsdk-fbsvc-6ba7f4c7b9.json"
export SCF_ROOT="/Users/basavarajgm/Downloads/Shop-Cart-Flow"

# Quick setup for admin email
scf-admin-setup() {
  if [ -z "$1" ]; then
    echo "Usage: scf-admin-setup <email>"
    return 1
  fi
  cd "$SCF_ROOT" || return
  export GOOGLE_APPLICATION_CREDENTIALS="$SCF_SERVICE_ACCOUNT"
  node scripts/set-admin-claim.js "$1"
}

# Check admin status
scf-admin-check() {
  if [ -z "$1" ]; then
    echo "Usage: scf-admin-check <email>"
    return 1
  fi
  cd "$SCF_ROOT" || return
  export GOOGLE_APPLICATION_CREDENTIALS="$SCF_SERVICE_ACCOUNT"
  node scripts/set-admin-claim.js "$1" --check
}

# List all admins
scf-admin-list() {
  cd "$SCF_ROOT" || return
  export GOOGLE_APPLICATION_CREDENTIALS="$SCF_SERVICE_ACCOUNT"
  node scripts/list-admins.js
}

# Verify setup
scf-verify() {
  cd "$SCF_ROOT" || return
  node scripts/verify-setup.js
}

# Remove admin access
scf-admin-remove() {
  if [ -z "$1" ]; then
    echo "Usage: scf-admin-remove <email>"
    return 1
  fi
  cd "$SCF_ROOT" || return
  export GOOGLE_APPLICATION_CREDENTIALS="$SCF_SERVICE_ACCOUNT"
  node scripts/set-admin-claim.js "$1" --revoke
}

# Start admin portal
scf-admin-dev() {
  cd "$SCF_ROOT/admin-portal" || return
  npm run dev
}

# Deploy functions
scf-deploy-functions() {
  cd "$SCF_ROOT" || return
  firebase deploy --only functions
}

# Deploy everything
scf-deploy-all() {
  cd "$SCF_ROOT" || return
  firebase deploy
}

# Quick reference
scf-help() {
  cat << 'EOF'

╔══════════════════════════════════════════════════════════════════════════╗
║            Shop Cart Flow - Admin Portal Commands                        ║
╚══════════════════════════════════════════════════════════════════════════╝

Setup & Admin Access:
  scf-admin-setup <email>     Set admin for email address
  scf-admin-check <email>     Check if email has admin access
  scf-admin-list              List all admin users
  scf-admin-remove <email>    Remove admin access from email

Development:
  scf-admin-dev               Start admin portal (dev server)
  scf-verify                  Verify setup and configuration

Deployment:
  scf-deploy-functions        Deploy cloud functions
  scf-deploy-all              Deploy everything (functions + hosting)

Example:
  $ scf-admin-setup your-email@example.com
  $ scf-admin-dev
  $ scf-verify

EOF
}

# Print help on first run
if [ -z "$_SCF_HELPERS_LOADED" ]; then
  export _SCF_HELPERS_LOADED=1
  echo "✓ Shop Cart Flow helpers loaded. Run 'scf-help' for commands."
fi
