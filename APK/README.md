# Android preview APK

[Download Afterglow Game Scroll preview](Afterglow-Game-Scroll-preview.apk). It is a debug-signed, offline preview, not a Play Store build.

If Android refuses to update the previous preview, uninstall the old preview first. The signing keys differ and uninstalling will remove the old preview's local data. If you have never installed Afterglow, this does not apply.

Build your own from [Android-App](../Android-App) with `./gradlew :app:assembleDebug`. Output: `Android-App/app/build/outputs/apk/debug/app-debug.apk`.

SHA-256: `6e4f80bd2db53f75c046b49107527bc03580d04ca29c95e3a46c97d6be64ab86`
