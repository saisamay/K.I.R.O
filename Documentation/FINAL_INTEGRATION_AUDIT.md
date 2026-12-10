# Kiro integration audit

## Baseline

The redesign starts from `114240765bc1f96f4551049c158977479ef611de` on `feat/connected-game-preview`. The owner’s earlier checkout was at `250e2df`. The integration branch already included direct AI publication, canonical friend-only messages, game-card sharing, and a foreground LiveKit pilot.

Compose hosts a trusted WebView for the app. Android opens generated HTML in a separate, offline process. Vercel authenticates Firebase identities and uses server-side Firestore access. The database schema, index inventory, and integrity tests are in `Backend/database` and `Backend/firestore.indexes.json`. The workflows cover backend regression, schema checks and connected APK packaging. Repository acceptance criteria are in `Documentation/acceptance.md`.

At baseline, all 14 Node test files, 17 Python tests, 14 catalogue rules groups, and all 15 engine lifecycle checks passed. The owner’s previously accepted features are recorded separately from these automated checks.

## Confirmed gaps

- The call flow attempted SDK loading, token retrieval and signaling before requesting microphone capture. Failure at any earlier step skipped the Android permission callback. This ordering is confirmed in source. The owner’s exact device failure remains to be reproduced.
- The native shell and browser had separate tab layouts. Discover duplicated game entries across sections, and Home and Game Scroll were the same route.
- The avatar uploader always center-cropped. Chat used initials even when an avatar existed. Message feedback waited for the server and another read.
- Catalogue metadata provisions a play-count field. This branch has no authoritative counter writer, so Discover suppresses counts.
- The existing reward path verifies official math challenges on the server. General engine score and completion events update local progress. The redesign does not add client-score coin awards.

## Implemented and verified locally

- Shared palette, SVG controls, background/keyboard-aware Android container, floating tabs and distinct Home and Game Scroll routes.
- Discover category filtering and exact player lookup, saved-game access, real engine screenshots, profile editing, photo sheet and adjustable crop, and searchable settings. Discover game search covers loaded catalogue pages.
- Accepted-friend messages and requests, real stored avatars, optimistic text with idempotent retry, read-state projection, existing-game cards, and multi-friend sharing.
- Voice and video call lifecycle changes within the existing WebView LiveKit architecture, native speaker selection, explicit camera access, call history, and test coverage for media acquisition sequencing. Built-in gameplay keeps the existing trusted call session and opens chat without replacing the game engine.
- All 15 bundled engines remain available. Existing Firebase Auth and onboarding, username validation, friendship and following, direct MOG publishing and server-authoritative coin functions remain in use.

## Acceptance status

| Checkpoint | Status |
| --- | --- |
| 1. Audit and baseline | Completed. Local browser and existing staging baselines captured. |
| 2. Calls | Permission ordering and lifecycle corrections implemented and unit-tested. Two-device media acceptance pending. |
| 3. Gameplay and communication | Official game overlay implemented. Physical concurrent-play acceptance pending. Isolated generated game overlay pending. |
| 4. Shell and design system | Implemented and browser-verified, with a compiled Android shell. |
| 5. Discover, Profile and Settings | Browser-verified. Android camera and photo picker require device acceptance. |
| 6. Inbox, conversation and sharing | Browser-verified with fixtures and covered by backend regression. Live account acceptance pending. |
| 7. Derived designs | Home, Game Scroll, auth, studio, wallet and player use the shared design. Paid provider testing pending. |
| 8. Performance | Browser measurements recorded. Android performance and server latency under load pending. |
| 9. Regression and visual acceptance | Backend and browser evidence recorded. Physical-device acceptance pending. |
| 10. Staging and APK | Tracked separately in the final delivery report. |

Janus can be checked once using **Check AI connections** in AI Studio. This only checks the existing configured provider and does not spend user coins. A free metadata/provider check is distinct from a successful paid generation. No provider generation attempts were made during this redesign.

## Regression results

The final backend and web run passed 15 Node test files. Database and schema checks passed 17 Python tests. The catalogue passed 14 rule groups and 15 engine lifecycle checks. The browser suite started all 15 engines and verified the six requested layout widths, player lookup, profile editing and cropped upload, settings search, call signaling controls, game preservation under chat, idempotent message retry, and two-recipient game sharing. The simulated Android bridge check passed safe resizing, back navigation, scroll restoration, single navigation ownership, and local profile recovery. The native project compiled with JDK 17 and Android SDK 35. APK signature verification passed.

Two older scripts still fail. `tests/gameplay.cjs` times out on the hidden legacy arcade start button on both revisions. `tests/scroll.cjs` expects an embedded runner in the v2 catalogue and timed out on baseline. It now first fails on the old assumption that login opens Game Scroll. The redesigned Home and Game Scroll are checked by the updated browser suites. No results are represented as physical device acceptance.

## Owner regression sequence

1. Install a staging APK from the same signing release as the installed app. Sign in with a staging account and verify email or onboarding when prompted. Check that the existing username, relationships, avatar, saved games and coin ledger still appear.
2. Open Home and Game Scroll separately. Save a game from Discover, find it in Saved games, and open it from both places. Play a verified math challenge and check the Wallet entry after submitting.
3. Edit the profile, select a photo, reposition and zoom the crop, and save. Check it on the profile, navigation pill and the second account’s Chats view. Confirm the camera request is only shown on Take photo.
4. Share one published game with both accepted test friends. Open the game card on a recipient’s device and confirm it launches the same catalogue game.
5. Open AI Studio and use **Check AI connections** once. Record Janus’ result. In a test account with sufficient test coins, generate and refine one game, preview it, and publish an eligible version. Check the ledger for the matching deduction or refund.
6. Follow the [two-device communication checklist](COMMUNICATION_ACCEPTANCE.md). Capture the permission and remote-media screens, and record Android startup and interaction timing with device model and network.
