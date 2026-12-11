# K.I.R.O. engineering handover

## A. Repository takeover

1. Working directory and Git root were both `/home/samay/KIRO-Games` for the authorized checkout.
2. Fetch and push remote `origin` points to `https://github.com/saisamay/K.I.R.O.git`.
3. Active branch was `feat/connected-game-preview`.
4. Starting `HEAD` was `146ee8427a6f7d6a3e708c44f8a107a0bda4b661`.
5. `git fetch origin` succeeded. Upstream matched HEAD (0 ahead, 0 behind).
6. The latest 15 commits ran from `146ee84` to `1582919`. The accepted startup work and math persistence fix `b255a97` are in that range.
7. Unstaged layout edits were in `kiro-ui.css` and `scroll.css`. Nothing was staged.
8. Untracked OpenCode tests were `tests/deployed-player-browser.cjs`, `tests/player-layout.cjs`, and `tests/verified-math-browser.cjs`.
9. The original changes are preserved in `/home/samay/kiro-takeover-tjYKUi/{tracked,untracked}.patch`. No concurrent OpenCode process was observed.
10. No physical Android device was attached. Two AVDs were available. The verified emulator was `Medium_Phone_API_36.1` with WebView `134.0.6998.135`.

| Priority | Area | Starting evidence | Acceptance or next dependency |
| --- | --- | --- | --- |
| 1 | Built-in games | v2 console plus shared lazy loader. Owner reports device failure. Browser launch history and recovered CSS proof cover surfaces only. | Production-shaped browser scenarios for all 15, sanitize phase diagnostics, then establish Android emulator and owner evidence. |
| 2 | Verified rewards | Firestore nested-array correction committed. Reward entry depends on successful practice console load. | Emulator challenge, claim, repeat, wallet and ledger checks with account isolation. |
| 3 | Unified player | Trusted in-page official player, separate isolated community Activity. | Shared controls and lifecycle where supported, keep untrusted code isolated. |
| 4 | MOG and thumbnails | Existing AI and publication logic, public catalogue uses placeholder covers. | Diagnose provider and quotas, retain existing isolation. |
| 7 | Connected APK | Build configuration expects authorized staging. | Test and assemble locally, pin source SHA and hand off for owner deployment. |

## Resume

1. Compare the connected APK SHA-256 with section H and push the pinned candidate commit.
2. Confirm the staging build marker and readiness, then run the six-step phone acceptance.
3. Use the copied launch trace to reproduce the first failure, if any, against a matching Android WebView version.
4. With an owner-operated test account, exercise one real MOG build, one refinement and one publication where the feature flags and free quota allow. Record the provider/model, receipt and result. Stop on quota or unavailable provider.
5. Return to thumbnail capture only after the owner has chosen and authorized the storage infrastructure.

## B. Built-in gameplay restoration

The source already used a non-modal `dialog[open]`, and the recovered CSS stretched it using fixed insets. The recovered one-title browser check passed before additional hardening. The owner’s first failing phone operation is still unknown. Relevant paths are `scroll.js:593` (bounded loader), `scroll.js:1760` (diagnostics), `scroll.js:1876` (launch), and `Backend/web/version-shell.cjs` (build asset coherence). The evidence ranks launch initialization outside error handling and unbounded lazy loading ahead of mixed-build asset risk. Non-modal dialog layout remains a compatibility risk. The trusted player now uses a regular fixed section, locks background interaction, restores focus and leaves launch failures recoverable. Vercel’s immutable build path includes all 15 engines, their rule dependencies and the console. The launch log records allowlisted phase names, time since the preceding phase, dimensions and sanitized failure descriptions. Enable it under **Profile → Settings → Gameplay diagnostics**. The in-player **Diagnostics** action exposes the text. Debug APKs also use the `KiroPlayer` logcat tag.

The new input harness reproduced a distinct Match Three touch defect. Two quick pointer taps used the same suppression guard as the synthesized click and the second tap was ignored. The guard now applies only to the synthesized click (`Games/assets/engines/match-three/engine.js:84` and pointer handling at line 224). The regression uses two consecutive touchscreen actions and verifies score gain and a single move consumed.

## D. Game acceptance checkpoint

**BROWSER (not WebView)** using freshly built Vercel-shaped assets and mock auth transport. Every row passed launch, real input, expected state change, and teardown with no stale progress write.

| Title | Launches | Accepts input | Correct state change | Input and checked state |
| --- | --- | --- | --- | --- |
| Sudoku | Pass | Pass | Pass | Entered a correct digit and changed exactly one square |
| Tic Tac Toe | Pass | Pass | Pass | Placed one mark in local mode |
| Chess | Pass | Pass | Pass | Moved e2 to e4 and verified move history |
| Hidden Objects | Pass | Pass | Pass | Tapped a seeded object and verified the find |
| Multiplication Master | Pass | Pass | Pass | Answered a practice question and earned score |
| Tower Stack | Pass | Pass | Pass | Dropped a block and verified tower height and score |
| 2048 | Pass | Pass | Pass | Sent a direction and checked the move, score and spawned tile |
| Block Puzzle | Pass | Pass | Pass | Picked and placed a piece |
| Water Sort | Pass | Pass | Pass | Poured and compared both tubes with the rules result |
| Word Connect | Pass | Pass | Pass | Built and submitted a target word |
| Match Three | Pass | Pass | Pass | Swapped adjacent gems and checked score and move count |
| Snake | Pass | Pass | Pass | Turned upward and verified head position |
| Bubble Shooter | Pass | Pass | Pass | Fired a shot and verified shot count |
| Connect Four | Pass | Pass | Pass | Dropped one disc into the bottom row |
| Color Flow | Pass | Pass | Pass | Traced and verified a matching endpoint path |

The harness also tests blocked console download and Retry, pause/resume, restart, Continue offered after reopening, and Tic Tac Toe completion. Other game-specific completion paths were not reverified uniformly. Browser startup recovery, redesign, and simulated Compose-shell navigation passed. The calling browser script initially needed the pinned RTC bundle. The Android offline build compiled and installed. The Android System UI ANR cleared, then actual Android WebView smoke checks passed as described below. Physical status is **FIX DELIVERED, UNVERIFIED ON DEVICE**.

## E. Verified Multiplication Master

The reward entry previously appeared only after practice assets and the console loaded. The trusted player now exposes separate practice and reward modes, and Wallet opens the reward mode directly. The reward flow retains answers while switching views within the signed-in session and submits the same challenge ID and answer list after a transient failure. Server timing governs proof validity. Authoritative wallet balance and reward ledger still come from the existing Firestore transaction.

- **Firebase emulator (demo-kiro)** passed persisted flat operands, challenge restoration and difficulty, early rejection, another account’s rejection, wrong answers, concurrent duplicate claims, one wallet delta and one ledger entry. Unit tests also cover expiry and the daily cap.
- **BROWSER (not WebView), mock API** passed reward entry after an intentionally failed practice script, restoration at question four after closing, and exact retry following a 503.
- **Android WebView emulator**, API 36.1/WebView 134, offline APK, recovered from the System UI interruption and passed Sudoku start, board rendering, Pause, Resume, Android Back, the on-screen diagnostics action and the fixed `KiroPlayer` logcat path. This was the bundled runtime with an offline account.
- The connected reward claim on the owner’s account remains unverified.

## Shared player and fullscreen

Player contract v1 exposes capabilities for official engines, verified modes, legacy embedded runners and isolated HTML. The trusted shell owns the entry, title, catalogue social actions, launch state, Retry, Back and focus return. Official engines retain the v2 console controls and results. Android’s isolated runtime adds a trusted title bar and Restart, accounts for system bars, cutouts and keyboard, and reports the result against the original launch identifier. Existing APKs can use the prior native callback. Generated HTML still runs in its own process and opaque-origin WebView with network, account bridge and storage denied. Legacy community HTML can restart but has no shared pause, result or reward API.

**BROWSER (not WebView)** passed all 15 through Game Scroll and opened all 15 from Discover, Saved games, and shared links. Home was exercised with Sudoku. Community launch failure, retry and Back were tested using a mocked native bridge. The local LiveKit server run exchanged audio and decoded video between two browser clients.

**ANDROID WEBVIEW (emulator)** passed the bundled isolation fixture with a score increment, landscape rotation and retained score, restart reset, Android Back, and checks for blocked network, storage and account bridge. A deployed community publication and its physical-device rotation are pending.

## MOG generation and thumbnails

MOG private creation still depends on an active account, the existing feature switch and provider quota. Creator approval is independent. Existing evidence records upstream HTTP 503 for Gemini 3.8 Flash and a successful direct provider response from Gemini 3.5 Flash-Lite, outside the app’s reward/persistence flow. This session had no authorized local provider credentials and made zero real provider requests. The previous phone failure’s upstream status remains unknown. See [MOG integration history](mog-economy-v1.md).

New generated versions must contain parseable inline game JavaScript and no declared remote dependencies before the reservation can settle. The parser never executes generated code. Existing versions can still open in the isolated player. **MOCK** provider tests confirmed that malformed, external-script and non-executable output produced distinct failure receipts, one refund and no balance change on retry. Existing mock tests also cover immutable refinement, publish, transient failover and reservation recovery. App-level real generation, refinement and publishing remain pending an owner-run test.

### Thumbnail plan

The local dry run emits one job per active community publication, bound to its existing publication ID, version and source hash. With Pillow installed, it can decode and validate candidate still WebP files at 480×270 and at most 80 KiB. It writes only a report to stdout.

```bash
python3 Backend/database/plan_thumbnails.py /path/to/catalogue-export.json
python3 Backend/database/plan_thumbnails.py /path/to/catalogue-export.json --captures /path/to/capture-root
python3 Backend/database/thumbnail_validation_smoke.py
```

The export is a JSON array of catalogue rows with `gameId`, `source`, `status`, `activeVersionId`, `publicationId`, and `sourceHash`, plus optional `thumbnail` metadata. The proposed metadata records object path, version, source hash, image SHA-256, dimensions, MIME type and bytes.

The capture worker should load the immutable publication in an isolated, network-denied browser with no account session and a hard runtime limit. Capture a representative frame after input or leave the thumbnail pending if the game cannot start. Compress and validate before upload. Use the immutable object key generated by the dry run. A transaction must compare the game’s current version and source hash before attaching metadata. Render only matching metadata through the shared cover component across Home, Discover, Game Scroll and profiles. Backfill by reviewing the dry-run manifest first.

The owner would need to link a Cloud Billing account to `kiro-db28d`, upgrade it to Blaze, provision a Firebase Storage bucket and authorize a limited worker service identity for the thumbnail prefix. Set budget alerts and object lifecycle rules before enabling writes. Firebase requires Blaze even when usage falls in a no-cost allowance. No bucket, billing, uploader or Firestore rules changes were made. [Firebase Storage billing requirements](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)

The full Firebase browser check exposed a stale Wallet balance and an outdated Wallet action that still opened practice first. Wallet now opens the verified mode directly and displays the authoritative balance and daily reward total returned by the claim. The refreshed emulator signup test verified email ownership, onboarding, session reload, a real math claim against the local backend, the wallet delta, the coin history entry, profile persistence, sign-out, and login. The adjacent Club check completed archived Prism without changing the wallet, then verified a Firebase password reset email in the emulator inbox.

The pre-existing Downloads patches were also inventoried. The startup follow-up and separate CSS patch both reverse-check against this tree, which confirms their hunks are already represented. The original recovery directory and prior APKs were preserved.

## C. Application acceptance matrix

Browser results in this matrix are **BROWSER (not WebView)**. Emulator integrations use Firebase Auth and Firestore under `demo-kiro`. Historical device acceptance refers to the owner’s `146ee84` test. The new APK needs its own physical acceptance.

| Requirement | Status and evidence | Remaining |
| --- | --- | --- |
| Android, Kotlin, Compose and WebView | Implemented. Connected Gradle build and debug signature verified. Offline Android emulator rendered official and isolated games. | Connected install-to-play on the owner’s phone. Main UI remains WebView inside the Compose host. |
| Signup, email verification, login, password reset and returning sessions | Implemented and verified with Firebase emulator browser flows. Owner accepted physical signup, login, startup and session restoration on `146ee84`. | Repeat on the connected candidate. |
| Username and email uniqueness, account isolation | Implemented. Emulator integration covers account/profile constraints, isolation, and stale verification claims. | Production sign-off. |
| TOTP enrollment, existing-user setup and challenge | Implemented. QR unit and simulated auth flow passed. | Real authenticator enrollment and repeat login on the candidate. |
| Auth token revocation and access control | Implemented. Server code verifies signed identity, claims and revocation using Firebase Admin. Unit, emulator authorization and stale-claim checks passed. | Production revocation smoke with the owner’s account. |
| Profile view/edit, owned games, activity and saves | Implemented. Emulator profile edit persistence, owned-game isolation and saved records passed. Browser covered edit, activity and saved-game opens. | Cross-device gameplay progress remains device-local. |
| Profile photos | Implemented. Browser crop/upload workflow passed with fixtures. | Native camera, permissions, persistence on a second device. |
| Home, Discover, Game Scroll, recommendations, search, genres and saved entry | Implemented. Home launch smoke and Game Scroll/Discover/Saved/share opens passed. Search covers loaded pages and server catalogue pagination checks passed. | Physical layout and performance. Platform-wide trending is missing. |
| 15 official games and common SDK | Implemented. Game-level verification in section D. Unit rule and lifecycle suites passed. | All-engine physical smoke and uniform per-game completion coverage. |
| Community catalogue and game playback | Implemented. Browser checked trusted-shell routing with a mocked bridge. Android emulator fixture opened, accepted input, restarted and returned. | Deployed publication interaction on physical Android. Arbitrary source upload is separate from existing creator workflows. |
| Friend requests, acceptance and directory discovery | Implemented. Firebase emulator acceptance and account-isolation checks passed. | Two physical accounts, live usability. |
| Following and followers | Implemented. Follow repositories, page bounds and privacy unit tests passed. | Live two-account smoke. |
| Direct messaging, retry, game shares and in-game chat | Implemented. Emulator DM access and browser delivery/retry/share checks passed. In-game chat preserved active official gameplay. | Physical handoff and delivery across two devices. |
| Groups, shared drafts, meetings and Stories | Implemented. Emulator verified membership/access boundaries, draft changes, RSVP and Story posting. | Full live UI acceptance. Real-time simultaneous source co-editing is outside the documented release scope. |
| Audio, video, call lifecycle and permissions | Implemented. Two local Chromium clients exchanged LiveKit audio and decoded video, exercised permission denial/retry, mute, camera off and teardown. | Native audio routing and two physical devices for this candidate. |
| Creator applications, admin review and ownership | Implemented. Emulator verified apply/review, draft publication, collaboration and ownership. | Real publication only with the owner’s test account. |
| MOG generation/refinement, version history and preview | Implemented but partially verified. Mock provider runs checked new/private ownership, versions, recovery and settlement. Isolated preview runtime verified with a fixture. | Live app generation, refinement and publication with authorized provider/quotas. |
| Community gameplay covers | Blocked by storage authorization. Local dry run and image validation passed. Official covers use bundled captures. | Provision authorized storage and an isolated capture worker, then backfill. |
| Kiro Coins, signup/daily, verified rewards, referral and MOG credits | Implemented. Local transaction checks cover caps, idempotency, charge/refund and referral qualification. Firebase browser and API emulator covered authoritative math balance, ledger and archived Prism. | Owner’s live reward smoke and real MOG spending/refund. Payments are deferred. |
| Source, README, debug APK and assignment video | Source, README and debug APK delivered. | Final connected install-to-play video is missing. Cosmetic redesign is deferred. |

## F. Performance review

The same mocked startup script used five samples per flow on the baseline `146ee84` and candidate `b14208a`, sequentially on this machine. The baseline ran from a temporary Git archive of the tracked assets. The interactive Home measures are median/p90 milliseconds.

| BROWSER (not WebView), mocked | Baseline | Candidate | Requests |
| --- | --- | --- | --- |
| Cold returning session | 209 / 496 | 121 / 220 | One bootstrap, Home refresh, wallet summary and call poll on both |
| Warm returning session | 206 / 303 | 97 / 124 | One bootstrap and call poll on both |
| Password UI | 29 / 39 | 30 / 33 | Same fixture request sequence |

These runs test orchestration with simulated auth and network results. Small samples and concurrent system load limit latency comparisons. They provide no physical or Firebase login latency claim. Lazy engine requests moved under the shell fingerprint and remained on-demand. No comparable before-and-after Android memory or frame benchmark was collected.

## G. Security and database integrity

Auth stays on the trusted path with token verification and revocation handling. The isolated WebView keeps its existing separate process, opaque-origin document, blocked networking, and no access to the account bridge or storage. Online balance and ledgers remain server-controlled. Firestore transactions enforce math challenge ownership, timing, daily cap and retry idempotency. Emulator tests use loopback-only configuration and explicit project guards. Existing access rules, IAM, production schema, indexes and billing were left in place.

The 17 Firestore/schema tests and 111 Node tests passed. The read-only review found cursor paging and capped catalogue hydration, source version checks, unique reservation records and ledger idempotency. No production migration or load test was run. Legacy `tests/scroll.cjs` and `tests/gameplay.cjs` still target superseded layouts per the prior audit. The current tests above cover the corresponding core gameplay and navigation.

## H. Connected Android release candidate

- Candidate source commit `b14208a7643ca6882c620f0f0a4de244731f2b0a`, built from a clean tree on `feat/connected-game-preview`. The later handover commit contains documentation only.
- APK `/home/samay/Downloads/Kiro-Functional-Candidate.apk`, 7,331,481 bytes.
- APK SHA-256 `1e67c61da9a7d59ea5a122d25ad1c8c20d887aebb87ee519bbd9781c0226829c`.
- ZIP integrity and APK Signature Scheme v2 verified. Local Android Debug certificate SHA-256 `8a65f1fcde8d35cff62ff7768939bc5a17a28935ccd6867ca14a558bebd1ef01`. Package `com.afterglow.arcade`, target API 35, min API 24.
- Generated BuildConfig and APK DEX contain the exact authorized staging origin. The APK was scanned for loopback Firebase emulator endpoints and the demo project marker. Earlier APKs remain in Downloads.
- Read-only staging checks returned HTTP 200 for the existing shell, health-live, health-ready, Sudoku engine and console script, with expected JavaScript content types and `nosniff`. The new build marker returned 404 on the pre-candidate deployment. There were no remote changes.

### Reproduce from the repository root

```bash
export PLAYWRIGHT_MODULE=/home/samay/.kiro-test-tools/node_modules/playwright
node --test Backend/functions/*.test.cjs Backend/web/*.test.cjs tests/{unit,runner-source,player-layout,game-catalog-v2-rules,game-catalog-v2-dom-smoke,email-verification-ui,totp-qr}.cjs
python3 -m unittest discover -s Backend/database -p 'test_*.py' -v
python3 Backend/database/thumbnail_validation_smoke.py
VERCEL_GIT_COMMIT_SHA=$(git rev-parse HEAD) node tests/deployed-player-browser.cjs
node tests/verified-math-browser.cjs
node tests/android-shell.cjs
node tests/startup-recovery.cjs
KIRO_SAMPLES=5 node tests/startup-browser.cjs
node tests/redesign-browser.cjs
# Run a local LiveKit dev server on 127.0.0.1:7880 first.
bash Backend/web/prepare-rtc.sh
node tests/calling-browser.cjs
```

For the Firebase integration, in a separate terminal start local Auth and Firestore, then run the guarded test harness:

```bash
/home/samay/.kiro-test-tools/node_modules/.bin/firebase emulators:start --project demo-kiro --only auth,firestore --config Backend/firebase.json
KIRO_EMULATOR=1 bash Backend/prepare-web.sh
CHECK_CLUB_UI=1 bash tests/firebase-tcp.sh
```

Build the connected APK from the candidate SHA:

```bash
cd /home/samay/KIRO-Games/Android-App
ANDROID_HOME=/home/samay/Android/Sdk bash ./gradlew --no-daemon :app:assembleDebug \
  -PkiroRequireFirebase=true \
  -PkiroClubUrl=https://kiro-app-staging-git-feat-connected-g-802604-saisamaysilla-7057.vercel.app
```

### Six-step owner acceptance

1. From the authorized checkout, push the exact APK source commit. When Vercel finishes, verify the marker against the same SHA. If the marker’s commit is null, confirm the branch deployment Git SHA in Vercel and enable exposure of the Git system environment variable for future build markers.

   ```bash
   git -C /home/samay/KIRO-Games push origin b14208a7643ca6882c620f0f0a4de244731f2b0a:refs/heads/feat/connected-game-preview
   curl -fsS https://kiro-app-staging-git-feat-connected-g-802604-saisamaysilla-7057.vercel.app/kiro-build.json | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["commit"] == "b14208a7643ca6882c620f0f0a4de244731f2b0a", d; print(d)'
   ```
2. Check APK SHA-256, install the connected candidate, and sign in to your staging test account. Record the phone model, Android version and its WebView version.
3. Enable **Profile → Settings → Gameplay diagnostics**. Open Sudoku from Home and make a valid move. Pause, resume and Back. Repeat from Game Scroll and Discover, and reopen a saved game.
4. In the test account, open **Profile → Settings → Wallet and referrals → Play & earn**. Record the balance, select Easy, answer all ten correctly, then check for one coin in the wallet and one Multiplication Master ledger entry. A repeat verification for the same completed challenge should never issue another credit.
5. Open a published community game, play, restart, rotate and use Android Back. If you also approve an owner-run provider test, use your staging test account in AI Studio, check the configured provider and coin quote, submit “Create a simple Snakes and Ladders game with a roll button,” and inspect the receipt for one charge or a refund. Preview, refine and publish only an eligible version you intend to make public. Record the provider/model and exact sanitized error if generation stops.
6. If a game stalls, open **Diagnostics → Copy diagnostics** in the player, or return to **Settings → Gameplay diagnostics**. Send the lines for the attempt from `player-open` through the last phase, plus what you tapped. Android logcat uses `adb logcat -s KiroPlayer:I` if available. Keep account details and source out of the report.

## I. Remaining work and release status

- Verified locally: gameplay input and state changes across all 15, shared player entry and cleanup, real Firebase emulator math and archived Prism, APK assembly, asset origin and signature.
- **FIX DELIVERED, UNVERIFIED ON DEVICE.** The physical failure’s first operation remains unknown. The offline Android emulator evidence does not confirm the connected staging candidate.
- External dependencies: staged source commit, owner device and test account, authorized provider credentials and free quota, and approved thumbnail storage.
- Missing or deferred: physical assignment recording, community gameplay screenshot rollout, global trending, cross-device gameplay progress, and cosmetic redesign.
