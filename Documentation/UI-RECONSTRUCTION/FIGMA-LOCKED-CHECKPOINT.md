# Locked Figma implementation checkpoint — login and signup

Base: dc7abc781ffe26a15923eb4e867d1d19cd1bbe3c
Approved frames: 5:17 (Login), 5:49 (Signup), 27:60 (Startup), 27:97 (Welcome back).
Design file: https://www.figma.com/design/22bAJn4w7hHSUf67xGRsdy/Untitled?node-id=0-1

Startup/welcome from dc7abc7: owner reported successful asset download, git diff check, auth-presentation and startup-recovery. Physical comparison pending.

This checkpoint changes the sign-in/sign-up form only: black canvas, 26px gutters at normal widths, 60px fields, 12px corners, 44px pill action, Figma text and footer, scoped blue press overlay, short-screen adaptation and reduced-motion-aware mode transitions. Existing Firebase submit, TOTP, email verification, recovery, account gating, offline test-name field and password visibility semantics are retained. Android system bars remain native; do not render mock status icons.

Design deviations/limitations: English (US) is a passive label (no unsupported language selector). Offline preview retains the safety notice and display-name field. Inter is requested but not bundled in the repository; system fallback is not exact typography. Native chrome and other authentication panes still need their own Figma reconciliation. Press overlay alpha and 220ms transition are engineering choices, not measured Figma motion properties. Existing validation/loading states are preserved. No deployment or APK build. Tests were edited to match intentional labels and geometry but have not been executed in the local Android/browser environment by this author.

Next: run auth-layout, auth-presentation, startup-recovery, android-shell, Firebase browser integration, then compare actual screenshots to Figma. Audit any remaining stale test selectors. Only after acceptance reconcile recovery, verification, profile completion and 2FA frames.

## Typography follow-up

Owner supplied settled 390 × 775 browser screenshots after the deterministic capture fix. Both show the approved #1459D4 button interior and black background, with closely matching layout. Inter 4.1 is now bundled from the official rsms/inter v4.1 distribution with the original SIL OFL license. The new font is fingerprinted with the deployed shell and preloaded locally; auth-layout verifies the actual loaded font. Figma's exact internal font revision is not known; physical Android comparison, font geometry, actual motion and other auth panes remain pending. No production or Figma edits. This follow-up's tests require local execution.

## Recovery, verification and profile checkpoint (prepared)
Frames 21:46, 21:74, 21:105. The local asset-preflight script applies the locked black canvas, header, 25px heading, 16px gutters, 60px inputs, 48px bottom actions, Inter and blue press states. Email delivery status and actual address remain dynamic, not fabricated. The back action on verification/profile uses the existing sign-out/change-account operation and cannot bypass account gates. The optional onboarding bio remains in the submission contract as an empty value and is editable from Profile. The real verification cooldown, reset neutral response, uniqueness checks and server bootstrap are preserved. TOTP remains unchanged until its dedicated checkpoint. Native system chrome and physical acceptance remain outstanding. This patch has not been executed locally by the author.

## Recovery, verification and profile checkpoint (applied)

Applied on top of published `b653a18`. Compared rendered browser fixtures at 390 × 775 to the corresponding Figma content frames (system bars remain native). Uses the original 24 × 24 Figma back asset, packaged locally and under the fingerprinted shell path. Fixed the inherited onboarding button order so Back remains left of the title; username syntax guidance appears on focus or error, and remains associated with the input. Verification shows the real target and delivery status, which can make the card taller than the static design. Short/keyboard-sized panes keep the action reachable.

Fixed stale startup test anchors after the access function gained a returning-session option; returning welcome must still wait for validated bootstrap. The verification gate, sign-out/change-account callback, resend behavior, reset neutral response and username validation remain intact. `KIRO_AUTH_CAPTURE_DIR` enables repeatable, synthetic-account browser screenshots in the auth presentation suite.

Verified: 112 Node checks, 17 database/schema checks, auth layout and presentation, startup recovery/orchestration, simulated Android shell, 15/15 browser official games accepting input and changing state, and offline signed debug APK compilation. Browser and offline APK compilation do not constitute Android WebView or live staging acceptance.

Next: reconcile with the current local worktree before applying this patch. Install and test on the accelerated Android emulator: recovery success/back, verification unsent/resend/check/sign-out, profile invalid/valid and Back, keyboard/small viewport. Then tackle the separate approved two-factor frames 15:67 and 17:2; preserve real QR, manual key, expiry, factor choice, one-time-code input and account gates. No push, staging deployment, billing or live write.

### Full-screen onboarding correction

The signed-out flow requests Android immersive mode through the trusted shell: startup, login, signup, recovery, email verification, TOTP and profile setup hide the Android status and navigation bars, not Kiro's in-screen Back button. A swipe from the edge temporarily reveals the system bars. Successful bootstrap restores both bars and leaves signed-in app navigation unchanged. Native main-frame errors and page changes restore bars; old hosted shells that do not send the new message keep standard chrome. WebView content retains safe-area and keyboard inset handling. The browser bridge regression checks immersive on sign-out and normal on sign-in; on the Android emulator verify gestures, keyboard, cutouts, sign-in, sign-out and both types of navigation bars.

## Authenticator checkpoint (applied)

Frames 15:67 (sign-in challenge) and 17:2 (enrollment QR) now use the locked black layout, original shield/help/chevron assets, shared Back, Inter, and full-screen Android behavior. The challenge uses one accessible numeric input with six visual slots and works with paste and Enter. The factor picker remains available when multiple authenticators are enrolled. The setup screen renders Firebase's per-account QR locally, with a collapsed manual key and a separate verification step. Expired sessions hide the key and QR and require restarting enrollment. Password reauthentication, optional enrollment, Firebase code verification, and account gates are unchanged. No example QR, system bars, or home indicator are drawn in the app.

The 390 × 775 browser screenshots use fixture accounts; these checks do not prove live Firebase TOTP or Android WebView behavior. Next acceptance is on the owner's physical Android device over USB, not the emulator: compare both screens with Figma, test keyboard/paste and Back, verify QR scanning and manual-key entry against a dedicated test account, verify enrollment and fresh sign-in, and confirm the system bars restore on reaching the signed-in app. Do not capture a private QR/key/code. No staging or production deployment was made.

## Physical Android checkpoint

Used a separate signed debug package on a Samsung running Android 16 (API 36); no Android emulator or production account was used. Native onboarding hid both system bars, the cutout-safe strip matched the black canvas, and Android's status/navigation bars returned on Home. Confirmed the native email keyboard and the two-factor numeric keyboard resized the WebView, and separately exercised invalid-code feedback, manual enrollment-key reveal, and Android Back with synthetic authenticator fixtures. The fixtures are not part of the published application.

All 15 built-in games accepted input and changed game state in offline phone testing, including focused retries after timing/selector differences. The restored Multiplication Master accessibility label was inconsistent with fresh rounds; the correction is covered in the DOM smoke suite. These results do not verify server-backed coins, Firebase email or TOTP, community generation/publishing, or calls. A matching, approved private staging build is required before releasing a connected APK. Keep two-handset voice, video and gameplay-during-call tests as the final device gate.
