# KIRO UI reconstruction — authentication checkpoint

Date: 2026-12-12
Branch: `feat/connected-game-preview`
Checkpoint base: `d0cc2a84c4486fc2fb221e839cc36d40140f4e92`
Scope: authentication presentation only. No push, deployment, backend, Firebase rules, rewards, game-engine or production-config change.

## 1. What this checkpoint completes

All signed-out and account-gate surfaces now use the measured Instagram authentication language already applied to login and sign-up:

| Surface | State covered | Presentation result |
|---|---|---|
| Startup / splash | Cold restore, timeout, retry | Full-bleed `#152127` canvas, measured text and hint colors, local spinner, secondary retry action; sized from `--auth-viewport`, never the WebView layout viewport. |
| Login | Default, validation, busy, network error | Measured 16 dp gutters, 60 dp fields, 12 dp gaps, 44 dp actions, floating labels, inline error card, `aria-busy` on submit. |
| Sign up | Hosted and offline display-name variants | Same shell; hosted mode omits the device-local display-name field, offline preview keeps it; top back control and bottom secondary action. |
| Password recovery | Prefilled address, empty validation, send, success, failure | Dedicated recovery pane on the shared shell. The existing `auth.reset` call and neutral “if an account exists” message are unchanged; the pane only collects the address first. |
| Email verification | Instructions, sending, sent, pending check, not verified, send failure, throttling | Former violet card migrated to canvas/field/action tokens; success, pending-spinner and error tones added; resend cooldown preserved. |
| TOTP challenge | Factor select, six-digit code, invalid code | Measured select and code fields, primary/verify and text/cancel hierarchy, inline error tone and `aria-invalid` on rejection. |
| TOTP enrollment | Optional prompt, password confirmation, QR, manual key, expiry, verify, regenerate, skip | QR constrained to the viewport, manual key wraps and is selectable, expiry notice switches to danger tone, QR and key cleared after use. |
| Profile completion | Required fields, hints, inline validation | Floating-label fields on the shared shell, preserved usernames rules, error/hint association and keyboard-safe scrolling. |
| Loading / validation / network | Restore, connection gate, form errors | Shared status and error components, no raw Firebase codes added to the UI, 44 dp actions, scrollable short-screen layouts. |
| Keyboard-open | 320–411 dp widths, 420–600 dp heights | Panes scroll to the primary action; fields use `scroll-margin-block`; no horizontal overflow. |

### Behaviour preserved

- Firebase authentication, verification enforcement, TOTP enrollment/challenge, session restore, sign-out, account uniqueness and reset semantics are unchanged.
- All existing commits and the player-sizing fix remain intact.
- Only presentation markup/CSS and small DOM hooks (`aria-busy`, `aria-invalid`, status tones, recovery pane) were added.

### Reference limitation

No signed-out Instagram captures exist for Kiro-specific verification, TOTP, profile completion or startup states. These were not invented as Instagram screens: they reuse the closest measured authentication shell (canvas, field, border, text, hint, action, outline, 16 dp gutters, 60 dp fields, 12 dp gaps, 44 dp actions) and the measured login/verification patterns. This limitation is intentional and should remain documented rather than filled with unmeasured decoration.

## 2. Files changed

| File | Change |
|---|---|
| `Android-App/app/src/main/assets/kiro-ui.css` | Shared auth shell, panes, fields, feedback tones, button hierarchy, startup and motion-reduction rules. |
| `Android-App/app/src/main/assets/scroll.html` | Signup display-name field, back control, live-region error semantics. |
| `Android-App/app/src/main/assets/scroll.js` | Recovery pane, shared gate fields/feedback, TOTP invalid states, expiry notice, profile fields on the shared field component. |
| `Android-App/app/src/main/assets/email-verification.css` | Violet legacy card replaced with measured tokens and status states. |
| `Android-App/app/src/main/assets/email-verification.js` | Pending/success/error status tones and busy attributes; behavior unchanged. |
| `Android-App/app/src/main/assets/auth-gate.css` | Legacy TOTP gate migrated to the shared pane, select, QR and manual-key rules. |
| `tests/auth-presentation.cjs` | New focused palette, recovery, verification, TOTP, overflow, keyboard, hierarchy, startup and color-sync coverage. |
| `tests/email-verification-ui.cjs` | Test element now supports the new `data-state` status field. |
| `tests/firebase-prism-browser.cjs` | Follows the recovery pane before asserting the Firebase reset code is issued. |
| `Documentation/UI-RECONSTRUCTION/PROGRESS.md` | This checkpoint record. |
| `Documentation/UI-RECONSTRUCTION/RECOVERY.md` | Starting handover, now tracked; contains repository/design facts only. |

## 3. Measured values used

- Canvas `#152127`, field `#172025`, border `#4B4D4F`, text `#F3F4F5`, hint `#A1A4A8`, action `#0064E0`, outline `#4599FE`, danger `#FF9AAB`.
- 16 dp side gutters; 60 dp field/select height; 16 dp field radius; 12 dp stack gap; 44 dp minimum actions; pill actions; 28 px pane headings.
- A34 reference: 411.43 × 891.43 dp, 1.15 font scale; responsive checks also cover 320, 360, 390, 411 × 845, 411 × 891 and keyboard heights 420/600.
- Startup uses `--auth-viewport` from `visualViewport.height`, not `100dvh`.

## 4. Verification evidence

Environment: Node 24, Chrome, `PLAYWRIGHT_MODULE=/home/samay/.kiro-test-tools/node_modules/playwright`, `CHROMIUM_PATH=/usr/bin/google-chrome`.

| Command | Result |
|---|---|
| `node --test Backend/functions/*.test.cjs Backend/web/*.test.cjs tests/{unit,runner-source,player-layout,game-catalog-v2-rules,game-catalog-v2-dom-smoke,email-verification-ui,totp-qr}.cjs` | **111 / 111 pass** |
| `node tests/auth-layout.cjs` | **PASS** — measured login geometry, signup, password visibility, short-screen reachability |
| `node tests/auth-presentation.cjs` | **PASS** — palette, recovery, verification, TOTP geometry, overflow, keyboard safety, button hierarchy, startup, Android color sync |
| `python3 scripts/ui-reference/android-colors.py --check` | **PASS** — no CSS/Android color drift |
| `node tests/startup-recovery.cjs` | **PASS** — optional CSP failures, required-script retry, reload and restore timeout |
| `KIRO_SAMPLES=1 node tests/startup-browser.cjs` | **PASS** — cold/warm/password/onboarding request orchestration |
| `node tests/android-shell.cjs` | **PASS** — simulated Compose bridge, resizing, restore and corrupt-profile recovery |
| `node tests/redesign-browser.cjs` | **PASS** — 15 lazy engines, nine widths, profile/settings, calls, chat, sharing |
| `VERCEL_GIT_COMMIT_SHA=$(git rev-parse HEAD) node tests/deployed-player-browser.cjs` | **PASS** — 15/15 games from Discover, Saved games and shared links |
| `node tests/verified-math-browser.cjs` | **PASS** — verified challenge retry |
| Firebase emulators + `KIRO_EMULATOR=1 bash Backend/prepare-web.sh` + `CHECK_CLUB_UI=1 bash tests/firebase-tcp.sh` | **PASS** — Auth, profile, DM/group, Stories, review/publication, saved-game isolation, verified math, quota, Prism, signup/verification/restore/sign-out/login, Firebase password-reset code |

### Rendered evidence

Safe fixture screenshots (synthetic `owner@example.test`, no account data) were captured in:

`~/.local/share/kiro-reference/2026-12-12/auth-checkpoint/`

- `login-411x845.png`, `login-360x800.png`
- `signup-filled-411x845.png`, `signup-keyboard-411x420.png`
- `recovery-411x845.png`
- `verification-411x845.png`
- `totp-challenge-411x845.png`
- `totp-enroll-411x845.png`, `totp-qr-411x845.png`, `totp-qr-320x800.png`
- `startup-411x845.png`

Automated geometry and palette assertions do not constitute physical visual acceptance. The Android/WebView recapture on a device remains an owner step.

## 5. Remaining work / next checkpoint

1. Physical Android/WebView recapture of the verification, recovery, TOTP and startup states for visual acceptance.
2. Add any newly measured Instagram-specific states if direct references become available; keep Kiro-specific panes on the shared measured shell.
3. Continue with unrelated Home/Discover/Profile/player/MOG work only in a later checkpoint.

No push, deployment or final connected APK rebuild was performed in this checkpoint.
