# K.I.R.O. engineering handover

## A. Repository takeover

- Authorized root `/home/samay/KIRO-Games`, origin `https://github.com/saisamay/K.I.R.O.git`, branch `feat/connected-game-preview`.
- Starting `HEAD` and fetched upstream `146ee8427a6f7d6a3e708c44f8a107a0bda4b661` (0 ahead, 0 behind). Prior history includes the accepted startup work and persistent math session fix `b255a97`.
- Recovered two unstaged CSS edits in `kiro-ui.css` and `scroll.css`, plus untracked `tests/deployed-player-browser.cjs`, `tests/player-layout.cjs`, and `tests/verified-math-browser.cjs`. The edits stretch the existing player using fixed insets. The tests cover deployed asset shape, CSS, and a mocked reward claim. Original work is preserved in `/home/samay/kiro-takeover-tjYKUi/{tracked,untracked}.patch`. No staged changes or other active OpenCode process were found.
- No attached Android device. Android SDK lists `Medium_Phone_API_36.1` and `Pixel_9a`. KVM is available. A headless, read-only `Medium_Phone_API_36.1` boot was started.

| Priority | Area | Starting evidence | Acceptance or next dependency |
| --- | --- | --- | --- |
| 1 | Built-in games | v2 console plus shared lazy loader. Owner reports device failure. Browser launch history and recovered CSS proof cover surfaces only. | Production-shaped browser scenarios for all 15, sanitize phase diagnostics, then establish Android emulator and owner evidence. |
| 2 | Verified rewards | Firestore nested-array correction committed. Reward entry depends on successful practice console load. | Emulator challenge, claim, repeat, wallet and ledger checks with account isolation. |
| 3 | Unified player | Trusted in-page official player, separate isolated community Activity. | Shared controls and lifecycle where supported, keep untrusted code isolated. |
| 4 | MOG and thumbnails | Existing AI and publication logic, public catalogue uses placeholder covers. | Diagnose provider and quotas, retain existing isolation. |
| 7 | Connected APK | Build configuration expects authorized staging. | Test and assemble locally, pin source SHA and hand off for owner deployment. |

## Resume

1. Run the recovered Chromium checks against a fresh `KIRO_EMULATOR=1 bash Backend/prepare-web.sh` build.
2. Harden trusted launch with a bounded resource loader, explicit player visibility, and redacted diagnostics.
3. Build one gameplay scenario table for all 15 and verify local Android WebView if the AVD boots.
4. Exercise verified math end-to-end using Firebase `demo-kiro`, then unify community player lifecycle.
5. Run release regressions and build the connected candidate using the staging URL supplied in the execution brief.

Browser commands use `PLAYWRIGHT_MODULE=/home/samay/.kiro-test-tools/node_modules/playwright`. Historical `tests/gameplay.cjs` and `tests/scroll.cjs` select retired UI paths, per `FINAL_INTEGRATION_AUDIT.md`. Confirm the current status before release. All hosted write tests must point at `demo-kiro`.

## B. Built-in gameplay restoration

The source already used a non-modal `dialog[open]`, and the recovered CSS stretched it using fixed insets. The recovered one-title browser check passed before additional hardening. The owner’s first failing phone operation is still unknown. The evidence ranks launch initialization outside error handling and unbounded lazy loading ahead of mixed-build asset risk. Non-modal dialog layout remains a compatibility risk. The trusted player now uses a regular fixed section, locks background interaction, restores focus and leaves launch failures recoverable. Vercel’s immutable build path includes all 15 engines, their rule dependencies and the console. The launch log records allowlisted phase names, elapsed time, dimensions and sanitized failure descriptions. Enable it under **Profile → Settings → Gameplay diagnostics**. The in-player **Diagnostics** action exposes the text. Debug APKs also use the `KiroPlayer` logcat tag.

The new input harness reproduced a distinct Match Three touch defect. Two quick pointer taps used the same suppression guard as the synthesized click and the second tap was ignored. The guard now applies only to the synthesized click. The regression uses two consecutive touchscreen actions and verifies score gain and a single move consumed.

## D. Game acceptance checkpoint

**BROWSER (not WebView)** using freshly built Vercel-shaped assets and mock auth transport. Every row passed launch, real input, expected state change, and teardown with no stale progress write.

| Title | Input and checked state |
| --- | --- |
| Sudoku | Entered a correct digit and changed exactly one square |
| Tic Tac Toe | Placed one mark in local mode |
| Chess | Moved e2 to e4 and verified move history |
| Hidden Objects | Tapped a seeded object and verified the find |
| Multiplication Master | Answered a practice question and earned score |
| Tower Stack | Dropped a block and verified tower height and score |
| 2048 | Sent a direction and checked the move, score and spawned tile |
| Block Puzzle | Picked and placed a piece |
| Water Sort | Poured and compared both tubes with the rules result |
| Word Connect | Built and submitted a target word |
| Match Three | Swapped adjacent gems and checked score and move count |
| Snake | Turned upward and verified head position |
| Bubble Shooter | Fired a shot and verified shot count |
| Connect Four | Dropped one disc into the bottom row |
| Color Flow | Traced and verified a matching endpoint path |

The harness also tests blocked console download and Retry. Browser startup recovery, redesign, and simulated Compose-shell navigation passed. The calling browser script initially needed the pinned RTC bundle. The Android offline build compiled and installed. Android System UI reported an ANR during automation, so device-side interaction remains pending. Record physical status as **FIX DELIVERED, UNVERIFIED ON DEVICE**.

## E. Verified Multiplication Master

The reward entry previously appeared only after practice assets and the console loaded. The trusted player now exposes separate practice and reward modes, and Wallet opens the reward mode directly. The reward flow retains answers while switching views within the signed-in session and submits the same challenge ID and answer list after a transient failure. Server timing governs proof validity. Authoritative wallet balance and reward ledger still come from the existing Firestore transaction.

- **Firebase emulator (demo-kiro)** passed persisted flat operands, challenge restoration and difficulty, early rejection, another account’s rejection, wrong answers, concurrent duplicate claims, one wallet delta and one ledger entry. Unit tests also cover expiry and the daily cap.
- **BROWSER (not WebView), mock API** passed reward entry after an intentionally failed practice script, restoration at question four after closing, and exact retry following a 503.
- **Android WebView emulator**, API 36.1/WebView 134, offline APK, recovered from the System UI interruption and passed Sudoku start, board rendering, Pause, Resume, Android Back, the on-screen diagnostics action and the fixed `KiroPlayer` logcat path. This was the bundled runtime with an offline account.
- The connected reward claim on the owner’s account remains unverified.

## B. Shared player and fullscreen

Player contract v1 exposes capabilities for official engines, verified modes, legacy embedded runners and isolated HTML. The trusted shell owns the entry, title, catalogue social actions, launch state, Retry, Back and focus return. Official engines retain the v2 console controls and results. Android’s isolated runtime adds a trusted title bar and Restart, accounts for system bars, cutouts and keyboard, and reports the result against the original launch identifier. Existing APKs can use the prior native callback. Generated HTML still runs in its own process and opaque-origin WebView with network, account bridge and storage denied. Legacy community HTML can restart but has no shared pause, result or reward API.

**BROWSER (not WebView)** passed all 15 through Game Scroll and opened all 15 from Discover, Saved games, and shared links. Home was exercised with Sudoku. Community launch failure, retry and Back were tested using a mocked native bridge. The local LiveKit server run exchanged audio and decoded video between two browser clients.

**ANDROID WEBVIEW (emulator)** passed the bundled isolation fixture with a score increment, landscape rotation and retained score, restart reset, Android Back, and checks for blocked network, storage and account bridge. A deployed community publication and its physical-device rotation are pending.

## E. MOG generation and thumbnail checkpoint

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
