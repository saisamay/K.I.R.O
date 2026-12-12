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
