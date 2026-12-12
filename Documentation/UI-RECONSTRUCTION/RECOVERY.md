# KIRO UI reconstruction — recovery handover

> **Update 2026-12-12 (auth checkpoint):** This handover describes the state at `d0cc2a8`, before the authentication presentation pass. Verification, recovery, TOTP, profile completion and startup now use the shared measured auth shell, and `tests/auth-presentation.cjs` adds focused coverage. See `Documentation/UI-RECONSTRUCTION/PROGRESS.md` for the current checkpoint. The historical notes and Git snapshot below are retained unchanged.

Date: 2026-12-12
Scope: recovery and progress assessment only. No reset, revert, cleanup, push or deploy was performed.

## 1. Current Git state

| Item | Value |
|---|---|
| Repository | `/home/samay/KIRO-Games` |
| Branch | `feat/connected-game-preview` |
| HEAD | `d0cc2a84c4486fc2fb221e839cc36d40140f4e92` — `feat(ui): align profile, Discover and Game Scroll with Android reference geometry` |
| HEAD timestamp | 2026-12-12 06:27:21 +0530 |
| Last physically accepted baseline | `b14208a7643ca6882c620f0f0a4de244731f2b0a` |
| Upstream | `origin/feat/connected-game-preview` = `b14208a` |
| Commits ahead of upstream | 11 |
| Staged changes | none |
| Unstaged changes | none |
| Untracked files | none |
| Stashes | none |

The tree is clean. Every reconstruction change is committed; no interrupted working-tree edit was found. The local history contains:

- `2f61643` — functional release-candidate handover (one local documentation commit beyond upstream).
- `93fef33` … `d0cc2a8` — ten UI-reconstruction commits.

Earlier accepted work remains in the ancestry and is intact, including `91410e9` (official-game launch hardening and 15-game verification), `72b25c0` (verified math reward retry), `b255a97` and `146ee84` (economy and emulator fixtures). The WebView player sizing fix is still present as `#game-dialog:not([hidden]) { position:fixed; inset:0; height:auto; … }` in both `kiro-ui.css` and `scroll.css`.

No push or deployment was performed. Rollback, if ever needed, is a normal review decision at `b14208a`; it was not executed.

## 2. Completed work

### 2.1 Evidence and tooling

- Reconstruction baseline and rollback evidence pinned in `Documentation/ui-reconstruction/README.md`.
- Measured Samsung A34 Instagram regions and a partial reference inventory recorded there.
- Added `scripts/ui-reference/sample.py` to mask/measure explicit PNG rectangles and emit source bounds, dp size, modal RGB, hex and coverage.
- Added `scripts/ui-reference/android-colors.py` to generate Android chrome colors from CSS primitives, with a `--check` drift guard.

### 2.2 Shell and surfaces

| Surface | Completed change |
|---|---|
| Home | 56 dp header using `#0C1014`, measured create/activity slot sizes, story tray and creator row spacing; ranked games presented as a vertical creator feed with accessible Play action; Stories reachable on demand; Saved games retained. |
| Navigation | Five icon-only destinations with accessible names: Home, Search/Discover, central Plus (existing Studio), gamepad (Game Scroll), avatar/Profile. Measured 24 dp icon box, 30 dp avatar, `#191C1F` bar, `#25292E` selected fill. Full-width bar and order remain owner-directed adaptations. |
| Discover | Search field `#25292E`, 44 dp height, 12 dp leading inset, 56 dp header row; three-column game grid with measured ~6 px / 2.286 dp gap; Kiro filters retained. |
| Settings | Separate `#2B3036` field fill and flat rows with 49.52 dp minimum; rows grow for description and larger text. |
| Share picker | Three-column recipient grid, `#191C1F` panel, `#2B3036` search fill, measured cell/search geometry, accessible names, pressed state and selection ring; send semantics unchanged. |
| Profile / Game Scroll / calls | Profile header, tabs and avatar geometry; boxed Game Scroll actions replaced with a 44 dp rail; call surfaces recolored from the measured shell palette. |
| Auth chrome | Login form restyled to measured canvas/field/action colors, 16 dp side gutters, 60 dp fields, 12 dp gaps, 44 dp actions and a centered brand block. Show/hide password added. Short-screen mode added. |
| Native chrome | MainActivity background, error surface, native tab bar and system bars now read generated `kiro_*` color resources. |

### 2.3 Measured values applied

- Samsung A34: 1080 × 2340 px, 420 dpi, 411.43 × 891.43 dp, font scale 1.15, content top y = 75 px.
- Header 56 dp; story tray and creator row recorded; header `#0C1014`.
- Navigation slots x = 63/253/444/635/826/1017 px at y = 2165–2291; 24 dp icon box; 30.1 dp avatar.
- Search field x = 32–954, y = 88–203; 356 × 476 px tiles with 6 px gaps.
- Settings rows 130 px = 49.52 dp; field `#2B3036`; title `#F8F9F9`.
- Share cells 360 × 361 px; 116 px search row; panel `#191C1F`.
- Login canvas `#152127`, field `#172025`, border `#4B4D4F`, hint `#A1A4A8`, primary `#0064E0`, outline `#4599FE`.
- WCAG contrast: Settings title 18.10:1; selected Home glyph 13.42:1; nav glyph 15.70:1.

## 3. Authentication screen status

| Screen / state | Status | Evidence |
|---|---|---|
| Login (email + password) | **Completed visually and geometrically** for the offline variant; hosted variant uses the same shell | `tests/auth-layout.cjs` asserts 411 × 845 geometry, password visibility, signup toggle and short-screen reachability. Android WebView recapture recorded fields at x = 16 dp, y = 338.13/410.13 dp, 60 dp high; primary action y = 482.13 dp, 44 dp high. |
| Sign up (same form, `Create account`) | **Completed as a form state**; heading, submit label and back-navigation work; measured fields reused | `tests/auth-layout.cjs` covers the mode switch and signup short-screen reachability. |
| Offline display-name field | **Partially implemented** | The label/input remain generic children of `.auth-fields` and use legacy input styling, not the 60 dp `.auth-field` component. Hosted signup hides it. |
| Password reset | **Functional only, not reconstructed** | Hosted-only inline action sets a status message through `auth.reset`; no dedicated measured state or success screen. |
| Inline validation / errors | **Functional only, not measured** | `#auth-error` is inside `.auth-fields`; copy is preserved. |
| Email verification pane | **Untouched by the reconstruction** | `email-verification.js` mounts the existing pane. `email-verification.css` still uses the outgoing violet palette (`#181326`, `#493A63`, `#D9C5FF`, etc.) and a bordered card, so it does not match the measured login shell. |
| TOTP challenge / enrollment | **Untouched by the reconstruction** | `scroll.js` `gate()` creates `.auth-gate` outside `#auth-form`. `auth-gate.css` is minimal and inherits generic `.brand-button`/input styling rather than the measured auth component rules. QR and manual-key flow remain functional. |
| Startup / loading / retry | **Untouched** | `#startup` still uses `#14131B` and `100dvh` in `scroll.css`. |
| Account selection / mobile-number signup | **Not applicable / untouched** | Instagram variants observed but Kiro keeps email auth; no account picker was added. |

“Completed” here means implemented and covered by the tests below. It does **not** mean physically accepted on the Samsung A34.

## 4. Unfinished work

1. Bring email verification and both TOTP panes into the measured auth shell, or explicitly accept them as legacy secondary states.
2. Replace the offline display-name label/input with the measured `.auth-field` component.
3. Measure and test the hosted password-reset and error states; add a success/neutral confirmation state.
4. Validate auth geometry at the Samsung A34 size (411.43 × 891.43 dp, font scale 1.15), not only 411 × 845 at scale 1.0.
5. Complete type, motion, gradient, keyboard/IME and sheet measurements; the current comparison excludes text scaling and system bars.
6. Physical owner acceptance of the current HEAD; no connected candidate APK or final install-to-play video exists for `d0cc2a8`.
7. Decide whether the scoped tokens become a documented cross-platform design system. They are currently a token set, not a component library.
8. Push/deploy remain intentionally not done.

## 5. Reference evidence available

Private library (do not copy raw account captures into Git):

`~/.local/share/kiro-reference/2026-12-12/`

| Path | Contents |
|---|---|
| `A/` | Samsung SM-A346E, Android 16, Instagram 459.0.0.1.68. Sanitized PNGs plus `home/search/settings/profile/explore/reels/share/inbox/feed-options` JSON and `.bounds` measurements; helper `structure.py`, `labels.py`. |
| `B/` | Pixel_9a emulator, Instagram 458.0.0.58.163. Signed-out captures: `login`, `empty-submit`, `recovery`, `recovery-validation`, `signup-mobile`, `signup-email`, `signup-exit`; Kiro WebView renders `android-kiro-{login,home,discover,scroll,profile}`; `android-login-comparison.png`; `login-side-by-side.png`; `login-recovery-motion.mp4`; capture/inspection helpers. |
| `kiro-before/`, `kiro-after/` | Previous and updated Kiro browser fixture captures for Home, Discover, Game Scroll, Profile, Settings, share, chats, call-ringing, create and edit-profile. |
| `emulator.log`, `emulator-second.log` | Pixel emulator session logs. |

Repository evidence:

- `Documentation/ui-reconstruction/README.md` — checkpoint 0, A/B inventory, measured components, auth measurements, pixel WebView correction and social follow-up.
- `Documentation/UI_REFERENCE_MAPPING.md` — earlier fixture-to-Kiro surface mapping.
- `Documentation/DESIGN_SYSTEM.md` — **outgoing violet system**, not the new measurements.
- `Documentation/screenshots/` — Kiro baseline captures, not Instagram references.
- `scripts/ui-reference/sample.py` and `android-colors.py` — measurement and color-sync tooling.
- `tests/auth-layout.cjs` — executable auth geometry fixture.

No new Instagram capture was performed during this recovery.

## 6. Existing design tokens

Defined at the top of `Android-App/app/src/main/assets/kiro-ui.css`:

```css
--auth-canvas:#152127;   --auth-field:#172025;    --auth-border:#4b4d4f;
--auth-text:#f3f4f5;     --auth-hint:#a1a4a8;     --auth-action:#0064e0;
--auth-outline:#4599fe;
--chrome-header:#0c1014; --chrome-bar:#191c1f;    --chrome-ink:#f5f5f5;
--chrome-text:#f8f9f9;   --chrome-header-height:56px;
--explore-field:#25292e; --settings-field:#2b3036;
--share-panel:var(--chrome-bar); --share-field:var(--settings-field);
--explore-gap:2.286px;   --search-height:44px;    --settings-row-height:49.52px;
--chrome-icon:24px;      --chrome-avatar:30px;
--canvas:var(--chrome-header); --surface:var(--chrome-bar);
--raised:var(--settings-field); --line:#383d43;
--ink:var(--chrome-text); --muted:#b0b4b9;
--blue:var(--auth-outline); --accent-ink:var(--chrome-header);
--danger:#ff9aab;
```

`scripts/ui-reference/android-colors.py` generates:

```xml
kiro_auth_canvas   #152127   kiro_auth_outline  #4599fe
kiro_chrome_header #0c1014   kiro_chrome_ink    #f5f5f5
kiro_chrome_bar    #191c1f   kiro_settings_field #2b3036
```

Assessment: a reusable **token and color-sync foundation** exists, but not a full design system. Auth, email verification, TOTP, startup and legacy surfaces still contain surface-specific or stale CSS. The README explicitly calls the scoped tokens “not a complete cross-platform design system.”

## 7. Files modified by the reconstruction

Diff `2f61643..HEAD`: 15 files, +484 / −103.

| File | Change |
|---|---|
| `Android-App/app/src/main/assets/kiro-ui.css` | Measured tokens, Home/Discover/Settings/Share/Profile/Game Scroll/auth/call geometry and colors. |
| `Android-App/app/src/main/assets/scroll.js` | Home feed, Stories, auth viewport, password visibility, search/settings/share/auth gate integration. |
| `Android-App/app/src/main/assets/scroll.html` | Auth form structure: brand header, floating fields, password visibility, reset placement. |
| `Android-App/app/src/main/assets/kiro-ui.js` | Eye / eye-off icons. |
| `Android-App/app/src/main/assets/call.css` | Call surface palette alignment. |
| `Android-App/app/src/main/java/com/afterglow/arcade/MainActivity.kt` | Native chrome colors from resources. |
| `Android-App/app/src/main/res/values/kiro_colors.xml` | Generated color resources (new file). |
| `Android-App/app/src/main/res/values/styles.xml` | Window/status/navigation bar colors from resources. |
| `scripts/ui-reference/sample.py` | Measurement/masking tool (new file). |
| `scripts/ui-reference/android-colors.py` | CSS → Android color generator (new file). |
| `tests/auth-layout.cjs` | Auth geometry, password visibility and short-screen test (new file). |
| `tests/redesign-browser.cjs` | Updated navigation, auth-compatible Home action, grid/gap, rail and Story coverage. |
| `tests/deployed-player-browser.cjs` | Follows the new accessible Home play action. |
| `tests/calling-browser.cjs` | Follows the new accessible Home play action. |
| `Documentation/ui-reconstruction/README.md` | Baseline, evidence inventory, measurements and progress (new file). |

No source file is untracked. `Documentation/HANDOVER.md` was last changed in `2f61643` (functional handover), not by the UI commits.

## 8. Known defects and risks

1. **Visual inconsistency in remaining auth states.** `.email-verify` is a violet bordered card; `.auth-gate` inherits generic button/input styles. Both diverge from `--auth-canvas` / `--auth-field` / `--auth-action`.
2. **Offline display-name field** is not the measured 60 dp floating-label component.
3. **Auth geometry coverage is narrow.** `tests/auth-layout.cjs` models 411 × 845 CSS px at 2.625× (Pixel). It does not model the A34’s 891.43 dp height or 1.15 font scale.
4. **Viewport workaround is JavaScript-dependent.** `sizeAuthViewport()` sets `--auth-viewport` from `visualViewport.height` and is called before session restore, but a delayed script still leaves the CSS `100vh` fallback. The startup screen itself still uses `#14131B` and `100dvh`.
5. **No physical acceptance of `d0cc2a8`.** Owner acceptance applies to `b14208a`. The current tree was built and booted on `emulator-5560` only.
6. **No committed visual-diff harness.** Reference comparisons live in the private library; only one auth geometry test is executable.
7. **Legacy tests remain stale by design.** `tests/scroll.cjs` and `tests/gameplay.cjs` target superseded layouts (documented before this reconstruction).
8. **No complete design system.** Android color sync covers six chrome colors only; typography, spacing, radii and component states are not centralized or documented as reusable primitives.

## 9. Test results (run against `d0cc2a8`, clean tree)

Environment: `PLAYWRIGHT_MODULE=/home/samay/.kiro-test-tools/node_modules/playwright`, `CHROMIUM_PATH=/usr/bin/google-chrome`.

| Command | Result |
|---|---|
| `node --test Backend/functions/*.test.cjs Backend/web/*.test.cjs tests/{unit,runner-source,player-layout,game-catalog-v2-rules,game-catalog-v2-dom-smoke,email-verification-ui,totp-qr}.cjs` | **111 / 111 pass** |
| `node tests/auth-layout.cjs` | **PASS** — login geometry, signup, password visibility, short-screen reachability |
| `node tests/deployed-player-browser.cjs` | **PASS** — fingerprinted shell, built-in console, engine start |
| `node tests/redesign-browser.cjs` | **PASS** — 15 lazy engines, nine widths, crop upload, profile/settings, call signaling UI, in-game chat, message retry, multi-friend sharing; 15/15 from Discover, Saved games and shared links |
| `node tests/verified-math-browser.cjs` | **PASS** — verified challenge survives failed practice load, reentry and same-claim retry |
| `node tests/android-shell.cjs` (with `PLAYWRIGHT_MODULE`) | **PASS** — simulated Compose bridge, navigation, shrink, restore, corrupt-profile recovery |
| `node tests/startup-recovery.cjs` (with `PLAYWRIGHT_MODULE`) | **PASS** — optional CSP failures, required-script failures, reload/restore timeout |
| `python3 scripts/ui-reference/android-colors.py --check` | **PASS** — Android colors match CSS |
| `python3 -m unittest discover -s Backend/database -p 'test_*.py'` | **17 tests OK** |
| `./gradlew :app:assembleDebug` | **PASS** — debug APK 7,471,741 bytes |
| Install + launch on `emulator-5560` | **PASS** — app boots to the reconstructed Home creator feed; no crash |

Not run in this pass: Firebase emulator integration (`tests/firebase-tcp.sh`), LiveKit calling suite (requires a local LiveKit server), physical Samsung acceptance, startup performance sampling. The two earlier “`MODULE_NOT_FOUND`” results were missing `PLAYWRIGHT_MODULE` in the shell, not code regressions; both passed once set.

No functional regression was observed in the covered browser, auth, player, reward, native-shell or build paths.

## 10. Exact next implementation task

**Finish the measured authentication UI by migrating the email-verification state into the reconstructed auth shell, then the TOTP panes.**

Why this is next: login and signup are the only auth states that already match the measured geometry; verification is the first state a new hosted account reaches after signup, and it is still visually a legacy violet card.

Scope:

1. In `email-verification.css` (or scoped rules in `kiro-ui.css`), replace `#181326` / `#493A63` / `#D9C5FF` with `--auth-canvas`, `--auth-field`, `--auth-border`, `--auth-text`, `--auth-hint`, `--auth-action` and `--auth-outline`; remove the card shadow/border so it reads as the same full-bleed login surface.
2. Reuse the measured auth metrics: 16 dp side gutters, 44 dp minimum action height, 12 dp field/action gap, blue `#0064E0` primary and outlined `#4599FE` secondary.
3. Preserve `KiroEmailVerificationUI` behavior exactly: resend cooldown, delivery status, “I verified my email”, “Use another email”, accessibility labels and the existing auth callbacks.
4. Add a browser assertion (extend `tests/auth-layout.cjs` or add `tests/verification-layout.cjs`) that mounts the pane at 411 × 845 and 320 × 410, asserts the computed palette, 44 dp minimum buttons and no horizontal overflow.
5. Repeat for `.auth-gate` (challenge and enrollment) in the same pass only if the verification change is accepted; keep QR, manual key and skip/cancel semantics unchanged.
6. Verify with `node tests/auth-layout.cjs`, the 111-test suite and one emulator WebView screenshot. Do not change auth logic, Firestore rules, rewards or production.

Acceptance: verification and TOTP panes use the measured tokens, remain keyboard/short-screen safe, and existing functional auth tests still pass.
