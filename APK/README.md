# Android preview APK

[Download Kiro Game Scroll preview](Kiro-preview.apk). It is a debug-signed, offline preview, not a Play Store build.

If Android refuses to update the previous preview, uninstall the old preview first. The signing keys differ and uninstalling will remove the old preview's local data. Fresh installs are unaffected. The package ID remains unchanged, so updates signed by the same key can retain local data.

Build your own from [Android-App](../Android-App) with `./gradlew :app:assembleDebug`. Output: `Android-App/app/build/outputs/apk/debug/app-debug.apk`.

SHA-256: b1293dbdcc3d4ceeeb50435117fcd6608786376ba4cbc79286003fa402890aac
