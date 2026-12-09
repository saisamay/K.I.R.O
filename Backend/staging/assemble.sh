#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
[ -n "${FIREBASE_WEB_CONFIG:-}" ] && [ -n "${KIRO_FIREBASE_PROJECT:-}" ]
node -e 'const c=JSON.parse(process.env.FIREBASE_WEB_CONFIG);if(c.projectId!==process.env.KIRO_FIREBASE_PROJECT)throw Error("Wrong Firebase staging project");'
out="$(mktemp -d "${TMPDIR:-/tmp}/kiro-stage.XXXXXXXX")"
mkdir -p "$out/"{api,server,public}
cp "$here"/{package.json,package-lock.json,vercel.json} "$out/"
KIRO_EMULATOR=0 "$here/../prepare-web.sh" >&2
cp -R "$here/../public/." "$out/public/"
for leaf in config handler health pagination request studio verify vercel-stage user-repository diagnostics follow-repository directory creator-applications friendships profiles catalog-repository; do cp "$here/../functions/$leaf.cjs" "$out/server/"; done
printf '%s\n' "module.exports=require('../server/vercel-stage.cjs').stagingHandler;" >"$out/api/kiro.js"
printf '%s\n' "$out"
