#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p public
DEST="$PWD/public"
copy_tree() {
  local source="$1"
  ( cd "$source" && find . -type f -exec cp --parents {} "$DEST" \; )
}
copy_tree ../Android-App/app/src/main/assets
copy_tree ../Games/assets
copy_tree ../Game-SDK/assets
copy_tree ../AI-Game-Builder/assets
cp web/club.html public/
printf "%s\n" "window.KiroHosted = true;" > public/backend-mode.js
cp ../AI-Game-Builder/assets/config.js functions/config.cjs
sed "s|./assets/config.js|./config.cjs|" ../AI-Game-Builder/studio.cjs > functions/studio.cjs
if [[ "${KIRO_EMULATOR:-0}" = 1 ]]; then
  sed -i 's@https://www.googleapis.com;@https://www.googleapis.com http://127.0.0.1:9099;@' public/scroll.html public/club.html
  printf '%s\n' 'export const clientConfig={apiKey:"demo-key",projectId:"demo-kiro",authDomain:"demo-kiro.firebaseapp.com",appId:"1:000000000000:web:000000000000"};export const emulator=true;' > web/web-config.js
else
  node web/public-config.cjs
fi
# Start the hosted Firebase module alongside the shell assets.
sed -i 's@</head>@<link rel="modulepreload" href="scroll-firebase.js"></head>@' public/scroll.html
cd web
"${ESBUILD_BIN:-./node_modules/.bin/esbuild}" club.mjs --bundle --minify --format=esm --outfile=../public/club.js

"${ESBUILD_BIN:-./node_modules/.bin/esbuild}" scroll-firebase.mjs --bundle --minify --format=esm --outfile=../public/scroll-firebase.js

node version-shell.cjs
