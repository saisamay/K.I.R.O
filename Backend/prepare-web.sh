#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p public
cp ../Android-App/app/src/main/assets/* ../Games/assets/* ../Game-SDK/assets/* ../AI-Game-Builder/assets/* public/
cp web/club.html public/
printf "%s\n" "window.AfterglowHosted = true;" > public/backend-mode.js
cp ../AI-Game-Builder/assets/config.js functions/config.cjs
sed "s|./assets/config.js|./config.cjs|" ../AI-Game-Builder/studio.cjs > functions/studio.cjs
if [[ "${AFTERGLOW_EMULATOR:-0}" = 1 ]]; then
  printf '%s\n' 'export const clientConfig={apiKey:"demo-key",projectId:"demo-afterglow",authDomain:"demo-afterglow.firebaseapp.com",appId:"1:000000000000:web:000000000000"};export const emulator=true;' > web/web-config.js
else
  node --input-type=module -e 'import fs from "node:fs";const c=JSON.parse(process.env.FIREBASE_WEB_CONFIG||"{}");if(!c.apiKey||!c.projectId||!c.appId)throw Error("Set FIREBASE_WEB_CONFIG to your Firebase web app JSON.");fs.writeFileSync("web/web-config.js","export const clientConfig="+JSON.stringify(c)+"; export const emulator=false;\n");'
fi
cd web
"${ESBUILD_BIN:-./node_modules/.bin/esbuild}" club.mjs --bundle --format=esm --outfile=../public/club.js

"${ESBUILD_BIN:-./node_modules/.bin/esbuild}" scroll-firebase.mjs --bundle --format=esm --outfile=../public/scroll-firebase.js
