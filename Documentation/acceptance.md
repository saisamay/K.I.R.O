# Kiro assignment cross-check

Scope: the 11-page Android Application Development Task (Mini-Game Discovery & Creator Platform). Assignment requirements take precedence over optional social features.

| Brief | Delivered | Remaining or not verified |
| --- | --- | --- |
| Android, Kotlin, Compose and WebView | Android Studio source, Kotlin launcher, Compose navigation, WebView gameplay and screens, debug APK. | Main content and authentication forms are HTML rather than native Compose. Android install/launch is not yet verified. |
| Firebase Auth and profile | Email/password Firebase registration, login, password reset and profile tested with emulators in connected mode. | Downloadable APK is offline. Needs a configured development deployment and connected APK. |
| Home mini-game feed | Home opens directly to the vertical snap feed; game details, artwork, and inline Play, Save and Share. | Verify Android scrolling and share sheet on device. |
| 15–20 playable games and source | Fifteen games using shared HTML/CSS/JS engines. Browser checks reached all 12 finite wins and three runner score/collision states. | Shared game variants, stylized glyph/Canvas visuals, and not all titles have multiple levels. |
| Common Game SDK | Lifecycle, score, milestone/reward, permitted session and local progress support. | Cross-device gameplay progress is not implemented for all games. |
| Centralized validated rewards | Prism Slide has three server-verified levels (5, 8 and 12 coins), a transaction ledger and duplicate protection. | Other games do not give verified coins; offline demo coins are separate. |
| My Games | Dedicated saved library with reopen and remove. Firebase scopes connected saves by user. | Detailed play state and scores are device-local. |
| Discover | Search, genres, recommendations, recently published games and most played on this device. | No platform-wide trending. |
| Profile | Display name, coins, history, owned/saved games, activity, best scores, creator status and log out. | Expanded account settings and cross-device gameplay progress are incomplete. |
| Creator ecosystem | Applications, admin approval/rejection, gated online builder, drafts, review and publishing to profile/feed. | Local approval is explicitly demo-only. |
| AI game builder | Prompt/refine, playable runner preview, saved revisions, source compilation to actual HTML/CSS/JS, submission and optional Gemini adapter. The compiler uses a bounded runner design. | No live Gemini verification; prototype generates bounded runner source, not arbitrary genres or model-authored scripts. |
| APK, source and README | Android, games, shared SDK, backend, builder, docs, debug APK and demo link in GitHub. APK is built, signature-verified and labeled Kiro. | APK runtime still needs an Android device or emulator pass. |
| Required video | Browser walkthrough of registration/login, scrolling, two games, a demo reward, saved games, Discover, profile and creator workflows. | The required Android install-to-play recording is not complete and should demonstrate the connected build. |

## Submission sign-off

Use a separate Firebase development project and the connected build described in the README. On Android, record installation and launch, registration and login, scrolling Home, playing two games, completing a verified Prism level and opening coin history, saving and reopening a game through My Games, searching Discover, viewing the profile, applying for creator access, getting approval from a different admin account, and generating, previewing, refining and submitting a game. Use the exact APK that was runtime-tested. Do not include credentials in the recording.

Social and solo/group MOG are additions, not substitutes for the required checks. No voice/video calls are included.

## Checks run for this revision

- Android Gradle debug assembly and APK signature verification passed. The Android 14 emulator did not complete a usable boot in the test environment, so this is not an installation or runtime pass.
- Mobile browser checks passed for login, account isolation, all 15 game entries, play, saved games and Discover, and solo/group approval. A separate game suite reached end states for all 15.
- Firebase emulator calls passed account-scoped saves, approved-only creation, admin review and all three Prism levels. Wrong-account and repeated reward claims were rejected or returned zero. The connected browser also signed up, completed Prism from Discover, and showed its verified reward in Profile.

## Follow-up after the Android black-screen report

- The phone recording showed app title and bottom navigation responding, with the central screen blank. The new build uses a fixed flex layout for the WebView content, storage recovery, and explicit error/retry states. A simulated native bridge test passed navigation at phone size and a resized viewport, but that does not verify the fix on the reported phone.
- Firebase Auth emulator generated a reset link and the connected browser completed Prism and showed its verified reward. Live Firebase deployment awaits a signed-in account with permission to the dedicated project.
- MOG compiles the bounded game design to three separately runnable source files, exercised in a browser and with automated isolation and gameplay checks. Browser downloads and the CLI export are supported; the Android WebView shows selectable source.

## 0.2.2 follow-up

Android 14 screenshots from 0.2.1 confirmed that the modal backdrop painted but the player itself did not. 0.2.2 replaces the modal top layer with a page overlay, explicit runner readiness and retry. A recent-page stack restores scroll and Android Back closes a game before returning to the previous page. Browser regressions and all 15 game outcomes were checked. See the [security/capacity review](security-and-capacity.md) for backend safeguards and deployment blockers. The APK is offline and is not a substitute for the connected Android demo.
