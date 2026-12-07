# Android preview APK

[Download Kiro Game Scroll preview](Kiro-preview.apk). It is a debug-signed, offline preview, not a Play Store build.

If Android refuses to update the previous preview, uninstall the old preview first. The signing keys differ and uninstalling will remove the old preview's local data. Fresh installs are unaffected. The package ID remains unchanged, so updates signed by the same key can retain local data.

Build your own from [Android-App](../Android-App) with `./gradlew :app:assembleDebug`. Output: `Android-App/app/build/outputs/apk/debug/app-debug.apk`.

Version 0.2.2 replaces the broken Android game window and adds Back navigation with position restoration. It still uses device-only accounts; not a connected or final submission build.

SHA-256: 30fbdcf649fa54fc8958eef1e2f4691d5938260a464b2d2c6ce9fb8d0135485b
