# Android UI reconstruction

## Checkpoint 0

The authorized checkout is `/home/samay/KIRO-Games`, branch `feat/connected-game-preview`. The starting tree was clean including untracked files. Local HEAD was `2f61643` and the live upstream branch was `b14208a7643ca6882c620f0f0a4de244731f2b0a`. The single local commit contains the functional handover. No recovery or merge was needed. The retained Functional Candidate APK matches its recorded SHA-256 of `1e67c61da9a7d59ea5a122d25ad1c8c20d887aebb87ee519bbd9781c0226829c`.

The owner reports physical acceptance of all 15 games and authentication on the baseline. See [functional evidence](../HANDOVER.md) for test environments and limitations. [Earlier UI mappings](../UI_REFERENCE_MAPPING.md) identify fixture screens and existing feature owners. [Previous tokens](../DESIGN_SYSTEM.md) describe the outgoing violet presentation. Neither document establishes current Instagram measurements.

Keep private reference files outside this checkout. Capture only approved Instagram UI, mask identifying content, and never retain passwords, codes, enrollment secrets or private message content. Use separate A and B inventories and never pool conflicting app variants.

## Checkpoint 1, partial live inventory (12 December 2026)

Private working library: `~/.local/share/kiro-reference/2026-12-12/{A,B}`. The A captures are same-size PNGs with identifying pixels excluded in memory. Gray masks are excluded from measurement. The JSON next to each PNG records the source rectangle, modal RGB and coverage. No raw account screenshots belong in Git.

| Environment | Verified state |
|---|---|
| A, physical Samsung SM-A346E | ADB RZCW31FRB4W, Android 16, Instagram 459.0.0.1.68. Authenticated Home, dark mode, gesture mode 2, 1080 × 2340 px at 420 effective dpi, 411.43 × 891.43 dp, font scale 1.15. Top content begins at y=75 px. Bottom content varies by destination. |
| B, Google Play Pixel_9a | ADB emulator-5560, Android 16, 1080 × 2424 px, 420 dpi, font scale 1.0, day mode, gesture mode 2. Store requires owner sign-in to install the official app. Instagram auth measurements pending. |

| A path → Kiro surface | Observed evidence |
|---|---|
| Home → Home | Header y=75..222 (56 dp). Left create and right activity actions each about 48 dp wide. Story tray y=222..572. Creator row y=572..709. Header fill #0C1014. |
| Home tabs → global navigation | Ordered Home, Reels, Direct, Search, avatar. Slot bounds x=63..253..444..635..826..1017 at y=2165..2291. Standard icon box 63 px (24 dp), avatar box 79 px (30.1 dp). Home glyph #F5F5F5, selected background #25292E and bar interior #191C1F. Kiro explicitly requests a full-width bar, different order and Home inbox. |
| Search → Discover | Field x=32..954, y=88..203, fill #25292E. Three columns with regular 356 × 476 px tiles and 6 px gaps (2.29 dp). Dynamic artwork excluded. |
| Search → focus field | Field x=147..1027, y=93..209. System reports IME shown. No recent searches or keyboard contents saved. |
| Profile → Profile | Avatar widget x=60..281, y=256..499 (includes surrounding content). Metrics y=332..485. Action row y=873..964. Action fill #2B3036. Account content excluded. |
| Profile → Options → Settings and activity | Title x=189..701, y=118..180 at the observed font scale, text #F8F9F9 on #0C1014. Saved, Your activity and Notifications rows 130 px (49.52 dp). Search label surround #2B3036. |
| Reels → Game Scroll | Content y=75..2154. Right rail x=943..1080. Like, comment, share and save have 116 px square targets. Scrim container y=1697..2154. Source colors and opacity cannot be inferred from its bounds. |
| Direct → Chats | Inbox header bounds recorded locally. No thread opened, no content saved, no messages, calls or reactions sent. |

No authenticated screen is fully accepted. Sheets, account variations, edit flows, threads/calls with consenting fixtures, type calibration, gradients, gestures and timing still need evidence. Every signed-out auth state is unverified until B is ready. Keep that variant separate. Reuse the previous regression report for untouched code. Do not ship a candidate until matched-view comparisons, responsive and functional checks are complete.

## Measured shell components

The WebView chrome now uses measured color and size tokens in `kiro-ui.css`. Home, Discover, MOG, Game Scroll and Profile use five icon-only buttons with accessible names. The central Plus opens the existing Studio, the gamepad opens Game Scroll, and the Home header exposes the existing inbox with its real unread indicator. No native or account logic changed. The full-width bar and destination order are owner-directed adaptations.

A Chromium content viewport of 411 × 844 CSS px at 2.625× models the reference area between y=75 and y=2291. It rounds to 1079 physical pixels across. This comparison excludes system bars and does not simulate Android text scaling. Reference and render both have a 56 dp header and 24 dp nav icon box. The Home icon center is within 1 dp horizontally and vertically. Solid header and bar colors match the sampled regions. Glyph drawing, text proportions, motion, remaining surfaces and physical acceptance are open. The scoped tokens are not a complete cross-platform design system.

The previous and updated browser fixture captures are under `kiro-before` and `kiro-after` in the private library. The A34 geometry report and screenshot use the basename `home-a34-content`. Passed after changing navigation: the nine-width redesign browser regression, direct Plus entry and Back, all 15 deployed-shaped game input/lifecycle checks, Discover/Saved/shared entry, simulated Android navigation, and two real Chromium clients exchanging local LiveKit audio and video. Firebase, game code, isolated runtime and the accepted APK were untouched. No physical Kiro acceptance or new connected build.

## Discover and Settings components

Discover starts with the search field while retaining its accessible heading and Kiro game/player filters. Search uses #25292E with a 44 dp field, 12 dp leading inset and a 56 dp header row. The three-column game grid uses the observed 6 px / 2.625 gap and preserves portrait covers. Settings uses its separately observed #2B3036 search fill and flat rows with a 49.52 dp minimum. Rows grow for Kiro descriptions and larger text. The nine-width browser run passed after these changes, including the new grid-gap and field-color assertions. Neither entire screen has passed a matching Android visual comparison.

Additional A evidence: Home → Share exposes a three-column recipient grid, 360 × 361 px cells, and a 116 px search row. Side gutter is #191C1F and the field interior is #2B3036. No recipient was selected. Profile → Edit profile has a 56 dp header; its form fields and divider bounds were recorded without field values. No field was edited. Local files: `share.bounds`, `share.json`, `share.png`, `profile-edit.bounds`.

## Share picker and contrast checks

The game-sharing sheet uses a three-column recipient grid with the observed #191C1F panel and #2B3036 search fill. Recipients have accessible names, pressed state, avatars and a visible selection ring. The inbox keeps its existing list and previews. The duplicate-send protection, recipient IDs, game metadata and retry logic are unchanged. A fresh nine-width regression passed, including two selected recipients, the grid count, both sends and the correct game ID. All 111 Node tests passed. The reference account never sent a message.

Computed WCAG contrast from measured RGB values: Settings title against header 18.10:1, selected Home glyph against its selected fill 13.42:1, and Kiro nav glyph against its bar 15.70:1. Other semantic roles remain unmeasured.

## Emulator authentication

Pixel_9a / emulator-5560 runs Google Play Instagram 458.0.0.58.163. Android package metadata names com.android.vending as installer. The 1080 × 2424 capture at 420 dpi has app content from y=142 to 2361. The signed-out canvas is dark with system night mode off. Observed login, email and mobile signup entry, signup exit confirmation, recovery, empty recovery validation, keyboard focus after empty login submission, and Show/Hide password with a disposable character. The owner chose to leave account selection, delivered verification, authenticator confirmation and authenticated recovery unverified.

Lossless sanitized PNGs in local library B include login, empty-submit, recovery, recovery-validation, signup-mobile, signup-email and signup-exit. Login canvas RGB 21/33/39 at (16,750), field 23/32/37 at (800,1100), primary 0/100/224 at (300,1465), secondary 23/32/37 at (300,2167). Outline 75/77/79, hint 161/164/168, secondary outline 69/153/254. The tested interior sample rectangles are solid. On login, fields start 16 dp from the sides, measure 60 dp high and have 12 dp gaps. Both action buttons measure 44 dp high. Kiro uses email, a local wordmark, its existing signup fields and email reset handler.

Chromium comparison at 411 × 845 CSS px and 2.625× matches the emulator's usable viewport to within one physical pixel. The four sampled interior colors match exactly. Email, password and both action bounds agree within 6 physical pixels (2.3 dp). See B/login-side-by-side.png for the browser offline variant. Kiro's hosted reset control has a separate functional check. Browser tests cover password visibility, all eight target widths at short height, simulated Android navigation, startup and recovery. Type and motion calibration and matching Android WebView acceptance remain open.

## Signed-in Home feed

Home now presents ranked games as a vertical feed with creator identity, gameplay cover, accessible Play button, existing actions and description. Stories opens the existing account-scoped Stories service on demand, preserving the accepted login request sequence. Saved games remains reachable from Home. Grid and feed reuse the existing cover loader and publication records. The in-app scaffold uses the measured header, bar and field surfaces. The share, Explore and Settings component tests passed after the change. The Firebase emulator integration passed signup, email verification, username onboarding, session restoration, reward and ledger checks, logout/login and password-reset delivery. The physical Android owner account was used for reference only.

## Pixel WebView correction

The first same-emulator Android comparison exposed a layout failure hidden by desktop Chromium. The WebView reported an 845 dp visual viewport while CSS viewport height resolved to zero, compressing the login form into its upper half. The form now reads the browser's visual viewport and updates on resizing, including keyboard changes. Recapture on Android WebView 158.0.8127.92 measured the fields at x=16, y=338.13 and 410.13 dp, with 60 dp heights. The primary action starts at y=482.13 dp and is 44 dp high. All four interior RGB samples match Instagram in the actual full-resolution renders. The secondary action starts at y=750.62 dp, about 1.7 dp below the reference. These measurements apply to the offline Kiro form. Local evidence B/android-kiro-login.png preserves the emulator dimensions.

The Android shell, window backgrounds and WebView now obtain chrome colors from generated resources. Run `python3 scripts/ui-reference/android-colors.py --check` to compare them with their source in kiro-ui.css. The offline Android assembly passed. The rerun of the deployed-player suite passed all 15 titles and the isolated community bridge after updating the test to the new Home accessible name.

## Social shell follow-up

Pixel WebView exercised local signup, password visibility, navigation to Home, Discover, Game Scroll and Profile, and Sudoku launch and return. Full-size Kiro renders are in B/android-kiro-{home,discover,scroll,profile}.png. The reference-to-Android login comparison is B/android-login-comparison.png. Subsequent shell changes moved category and account filters into the focused search state, adjusted profile header, tabs and avatar geometry, and replaced boxed Game Scroll actions with a 44 dp rail. The nine-width browser fixture also exercises a returned Story opening its game. The inbox, thread and call colors are Kiro adaptations using the measured shell palette. The reference for personal threads and actual Instagram calls remains unverified at the owner's direction.
