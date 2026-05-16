#!/usr/bin/env bash
# Wakeup APK build — runs EAS Build (cloud), produces a sideloadable APK
# for testing on a real Seeker phone.
#
# First-run setup (you only need this once per machine):
#   npx eas-cli@latest login        # log in with your Expo account
#   npx eas-cli@latest init         # writes extra.eas.projectId to app.json
#
# After that, just run:
#   bash scripts/build-apk.sh
#
# When the build finishes (~10-15 minutes), EAS shows a download URL for the
# APK. Drag it onto your Seeker phone (or download directly on the phone)
# and tap to install.

set -euo pipefail
cd "$(dirname "$0")/.."

echo "Building Wakeup APK via EAS (cloud)..."
echo "  profile: preview (release APK, sideloadable, ~50-80 MB)"
echo ""

# --no-wait returns immediately with a build URL so you can keep working.
# Drop it if you want the shell to block until the build finishes.
npx eas-cli@latest build \
  --platform android \
  --profile preview \
  --non-interactive \
  --no-wait

echo ""
echo "Build is queued. Watch progress at the URL above, or run:"
echo "  npx eas-cli@latest build:list --platform android --limit 1"
