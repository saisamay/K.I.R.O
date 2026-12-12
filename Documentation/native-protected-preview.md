# Full Android shell against a protected preview

This opt-in debug build keeps the normal Android app shell and separate isolated game player. It is installed alongside public Kiro and the legacy Email QA shell, with application ID `com.afterglow.arcade.staging.games` and label **Kiro Games QA**.

```sh
cd Android-App
./gradlew :app:assembleDebug -PkiroRequireFirebase=true -PkiroProtectedPreview=true \
  -PkiroClubUrl=https://your-exact-kiro-preview.vercel.app
```

If the configured preview requires sign-in, **Connect to staging** opens a native paste field. Use the current private share link for exactly that origin. Do not pass it in a Gradle property or Android intent. The shell loads the validated link in the existing WebView, lets Vercel establish its access session, and checks the clean Kiro page before clearing history, revealing the WebView and enabling its native bridge. Kiro does not save the pasted link or send it to an alternate origin. The temporary WebView navigation is discarded after success or failure. This infrastructure access is separate from Kiro email verification and login.

An expired or wrong access link has a retry path. If browsing the project instead of running on Android, use the existing preview browser flow; creative content still uses its separate isolated Android process, not the signed-in WebView. Neither staging access nor the public browser flow changes that restriction.

To exercise the pure link policy with a local Kotlin compiler:
```sh
cd ..
kotlinc Android-App/app/src/main/java/com/afterglow/arcade/StagingAccessLink.kt \
  tests/StagingAccessLinkTest.kt -include-runtime -d /tmp/kiro-stage-link-test.jar
java -jar /tmp/kiro-stage-link-test.jar
```

For physical acceptance, use only the trusted test APK on the agreed Android device. Check first-run access, wrong-origin rejection, successful access, relaunch using the existing preview session, normal Kiro login, one built-in and one creator title, Close/Back from both, and photo-picker cancellation/selection on account UI. Do not record the access link or claim physical verification from a build or a browser fixture.
