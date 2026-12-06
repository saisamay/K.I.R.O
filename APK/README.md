# Android preview APK

[Download Kiro Game Scroll preview](Kiro-preview.apk). It is a debug-signed, offline preview, not a Play Store build.

If Android refuses to update the previous preview, uninstall the old preview first. The signing keys differ and uninstalling will remove the old preview's local data. Fresh installs are unaffected. The package ID remains unchanged, so updates signed by the same key can retain local data.

Build your own from [Android-App](../Android-App) with `./gradlew :app:assembleDebug`. Output: `Android-App/app/build/outputs/apk/debug/app-debug.apk`.

Version 0.2.1 updates the Android screen layout and recovery. This APK still uses device-only accounts and is for display retesting, not Firebase authentication.

SHA-256: b56f3cbdb2b55a3c28874bf4ed3c9c44a8840a441cc4bec681ae5436ab146467
