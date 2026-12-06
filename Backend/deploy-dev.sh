#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ $# -ne 2 || ! "$1" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ || "$1" == demo-* || ! "$2" =~ ^1:[0-9]+:web:[a-fA-F0-9]+$ ]]; then
  echo 'Usage: ./deploy-dev.sh <dedicated Kiro Firebase dev project ID> <registered Web app ID>' >&2
  exit 2
fi
project="$1"
app="$2"
cli="${FIREBASE_CLI:-firebase}"
command -v "$cli" >/dev/null
raw="$("$cli" apps:sdkconfig WEB "$app" --project "$project" --json --non-interactive)"
export FIREBASE_WEB_CONFIG
FIREBASE_WEB_CONFIG="$(node -e '
  const result=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
  const c=result.result?.sdkConfig;
  if(!c||c.projectId!==process.argv[1]||c.appId!==process.argv[2]||!c.apiKey||!c.authDomain) throw Error("Web configuration does not match the requested development project.");
  console.log(JSON.stringify(c));
' "$project" "$app" <<<"$raw")"
npm --prefix functions ci
npm --prefix web ci
KIRO_EMULATOR=0 ./prepare-web.sh
"$cli" deploy --only auth,firestore:rules,functions,hosting --project "$project" --non-interactive
origin="https://$project.web.app"
curl --fail --silent --show-error --retry 3 "$origin/api/online/public-catalog" |
  node -e 'if(!Array.isArray(JSON.parse(require("node:fs").readFileSync(0,"utf8")).games))process.exit(1)'
curl --fail --silent --show-error "$origin/scroll.html" | grep -F 'Kiro</title>' >/dev/null
printf 'Verified Hosting and Firestore-backed Functions at %s\n' "$origin"
printf 'Next: cd ../Android-App && ./gradlew :app:assembleDebug -PkiroRequireFirebase=true -PkiroClubUrl=%s\n' "$origin"
