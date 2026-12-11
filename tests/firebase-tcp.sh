#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export GCLOUD_PROJECT=demo-kiro GOOGLE_CLOUD_PROJECT=demo-kiro FIREBASE_CONFIG='{"projectId":"demo-kiro"}'
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8081 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
node tests/firebase-seed.cjs
node tests/firebase-tcp.cjs &
pid=$!; trap 'kill "$pid" 2>/dev/null || true' EXIT
for ((i=0;i<20;i++)); do if curl -fsS http://127.0.0.1:5000/club.html >/dev/null 2>&1; then break; fi; sleep .3; done
node tests/firebase.cjs
if [ "${CHECK_CLUB_UI:-0}" = 1 ]; then node tests/firebase-browser.cjs; node tests/firebase-prism-browser.cjs; fi
