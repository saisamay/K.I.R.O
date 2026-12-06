# Kiro — Game Scroll & MOG

Kiro replaces an Instagram-style posts/reels layout with playable games. It begins at login. The main Game Scroll snaps one game at a time; tap **Play game**, then close it to resume the same scroll position. Profiles show games the creator developed, not posts or reels. **MOG** is short for **Make Your Own Game**, a prompt-to-play workspace for solo creators and groups.

[Assignment acceptance and open items](Documentation/acceptance.md) · [Android APK](APK/Kiro-preview.apk) · [Browser walkthrough](Demo/Kiro-browser-preview.mp4)

This is a working preview, not a signed-off submission. The APK is offline; connect the Android build to your Firebase development deployment for Firebase authentication and verified coins.

## First run

1. Open the preview and choose **Create account**. The bundled APK uses a device-only demo account; use a test password.
2. After sign-in, **Home** opens the vertical game feed. Swipe vertically, open a game, like or save it.
3. Go to **Profile → Create your first game**. Apply for creator access. In the offline preview only, approve the demo application.
4. Pick **Solo** or **Group**, describe a runner, play it, and refine with a second prompt. For example, “make a neon runner with double jumps,” then “make obstacles faster.”
5. Submit it. The profile gallery shows the game once a reviewer approves it. In the preview, **Approve in demo** simulates that review. In a connected Firebase deployment, only an admin can approve.
6. Use **My Games** to reopen or remove saved titles. Use **Discover** for search, categories, recommendations, and recent releases.

## Project layout

- [Android-App/](Android-App/) — Kotlin, Jetpack Compose, Android WebView, app screens and Gradle wrapper.
- [Games/](Games/) — 15 playable launch titles and their shared engine implementations.
- [Game-SDK/](Game-SDK/) — JS event bridge for game lifecycle and scoring.
- [Backend/](Backend/) — Firebase Auth, Cloud Functions, saved games, creator applications/review, verified Prism rewards and Firestore rules.
- [AI-Game-Builder/](AI-Game-Builder/) — bounded runner configuration, prompt parser and optional server-side Gemini adapter.
- [APK/](APK/) — Downloadable debug APK and build instructions.
- [Documentation/](Documentation/) — architecture, data model, SDK, and acceptance.
- [Demo-Video-Link.txt](Demo-Video-Link.txt) — demo recording location and replication command.

## Android

Install JDK 17 or 21 and Android SDK Platform 35 with Build Tools 35.0.0. Open **Android-App** in Android Studio, or set `ANDROID_HOME` to that SDK and run:

```sh
cd Android-App
./gradlew :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The offline APK requires Android API 24+ and an up-to-date Android System WebView. The APK is debug-signed, not a Play Store release. The preview uses isolated per-account browser storage and hashes demo passwords locally; this is not a production identity system. The standard APK does not connect to a Firebase server.

## Browser and Firebase

Run the bundled app on your computer without extra packages using Node.js 22+:

```sh
node server.cjs  # open http://127.0.0.1:8080
```

For real email/password sign-in, shared drafts, friends, chat, and review, use the Firebase emulators or deploy a separate Firebase development project:

```sh
cd Backend
npm --prefix functions ci
npm --prefix web ci
KIRO_EMULATOR=1 ./prepare-web.sh
firebase emulators:start --project demo-kiro --only auth,firestore,functions,hosting
# http://127.0.0.1:5000/scroll.html (new app)
# http://127.0.0.1:5000/club.html (friends, meetings, admin, verified challenge)
```

For a live development project, enable **Email/Password** in Firebase Authentication, create Firestore, register a web app, and export its public web app configuration as `FIREBASE_WEB_CONFIG` JSON. Run `./prepare-web.sh` without the emulator flag. Deploy Hosting, Functions and Firestore rules to that development project explicitly. Do not store admin service keys in Git. Give the designated reviewer the `admin:true` custom claim through the trusted Firebase Admin SDK, then have them sign in again before opening the Club review queue.

Once that Firebase environment is deployed, build the connected APK with your Hosting HTTPS origin:

```sh
cd Android-App
./gradlew :app:assembleDebug -PkiroClubUrl=https://your-dev-project.web.app
```

For optional Gemini generation, supply `GEMINI_API_KEY` and `GEMINI_MODEL` on the local development server or in the Functions runtime's secret configuration. Without a configured provider, the same engine interprets supported changes locally. Prompt generation produces a bounded JSON configuration and does not execute generated JavaScript.

## Game SDK and testing

See [how to integrate a game](Games/README.md) and [Game SDK](Documentation/game-sdk.md).

```sh
node --test tests/unit.cjs
npm install --no-save playwright
npx playwright install chromium
node tests/scroll.cjs
node tests/gameplay.cjs
```

See the [acceptance report](Documentation/acceptance.md) for actual test scope. The offline preview has local groups only, no cross-device collaboration. The connected implementation has shared revisions via Firebase; it is not a live co-editing cursor. DMs and meeting scheduling are in the Club, with no voice/video calls. In the connected build, only Prism Slide awards real coins, at three server-verified levels. Other titles have local scores, milestones and demo rewards, not verified coins. Live Firebase and Gemini deployment require your own project configuration.
