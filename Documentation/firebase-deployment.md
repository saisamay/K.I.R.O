# Kiro Firebase development release

**Current status:** Authentication, Firestore behavior, reward verification, and password reset have been tested with the Firebase emulators. The dedicated Spark development project has Web registration, Email/Password enabled, and a private default Firestore database in Mumbai (asia-south1). Hosting, Cloud Functions, and the Firebase-connected APK have not been deployed. Do not submit the offline APK as the Firebase build.

## Project owner prerequisite

1. Use a separate Firebase **development** project for Kiro, not a production or unrelated project. Sign in to Firebase Console or an authorized Firebase CLI session. Record the project ID.
2. Use the default Firestore database in Mumbai (asia-south1) with direct client access denied, and register a **Web** app in Project settings. Record its app ID. The current Android WebView loads the Firebase web app over Hosting.
3. Cloud Functions deployment requires Firebase's Blaze plan. This flow never links billing for you. Check the plan and cost controls with the project owner before deploying.
4. Do not send access tokens, service-account JSON, a billing card, or passwords in chat or commit them. The deploy script fetches the public Firebase Web SDK configuration via its authenticated CLI session and checks that it matches the selected project and app. For reviewer access, grant only the designated reviewer the Admin SDK custom claim `admin: true`.

## Deploy and build

From the repository root, after logging in on an authorized machine:

```sh
./Backend/deploy-dev.sh <project-id> <registered-web-app-id>
cd Android-App
./gradlew :app:assembleDebug -PkiroRequireFirebase=true -PkiroClubUrl=https://<project-id>.web.app
```

Both the Functions declaration and the Hosting rewrite use Mumbai (asia-south1) to colocate the API with Firestore. The deployment script enables Email/Password through Firebase's auth configuration and deploys Firestore rules, Functions and Hosting to the explicit project. It probes the app page and the Firestore-backed public catalog. The Android build refuses to silently produce an offline preview when Firebase is required. A deployed page or an APK build alone does not prove email delivery or Android playback.

## Sign-off on Android

Test install, signed-out first launch, new Firebase email registration, sign out, password login, reset email, playing and saving games, a verified Prism reward and its ledger. Test creator approval from a separate admin account and generated HTML/CSS/JS. Record the in-app workflow on the tested Android build, not the browser preview. Check Firebase Authentication shows the new test account; keep its password and reset link out of the recording. If an Android upgrade reports a signature mismatch, do not uninstall with data you need; the existing preview's local data does not migrate into Firebase.

Live Gemini setup is independent of live email login: Kiro works with a bounded local interpreter if no authorized AI provider has been configured. See the builder README and the assignment acceptance matrix for remaining differences.
