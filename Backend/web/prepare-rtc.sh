#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
# Package's prebuilt UMD bundle; no remote runtime scripts or install lifecycle scripts.
npm pack livekit-client@2.26.3 --ignore-scripts --pack-destination "$TMP" >/dev/null
tar -xOf "$TMP/livekit-client-2.26.3.tgz" package/dist/livekit-client.umd.js > ../public/livekit-client.umd.js
test -s ../public/livekit-client.umd.js
