# Figma audit: shared chrome and responsive structure

Reference: [Kiro Dark UI implementation board](https://www.figma.com/design/22bAJn4w7hHSUf67xGRsdy/Untitled?node-id=5-14). The owner’s Instagram screenshot is a reference for a continuous system-bar background, not a replacement navigation layout. The owner’s Kiro screenshot shows an offline-preview login, so its required offline warning and absence of a live password-reset action are expected differences from the hosted Figma frame.

## Corrected in this checkpoint

- The Android launch window, status/navigation bar backgrounds, WebView backdrop, and cutout padding use the same true black as the designated Figma chrome. Android still owns the clock, system icons, touch gestures and the notification shade. Signed-out fullscreen rules are unchanged: Android can still reveal its bars, but no separate gray strip should show behind them.
- App headers and the five-item navigation bar share the black background. The Home wordmark uses Inter and the approved Kiro text; the feed cards also have an explicit Play button. Game Scroll has its reference title and a working Create shortcut. The navigation retains 51px-high buttons and its existing Home, Discover, MOG, Game Scroll and Profile destinations. Detail headers reuse the bundled Figma Back icon, preserve their own navigation history, and keep a 44px hit target.
- Discover and Settings use the black canvas and the Figma dark control surface with rounded search fields, keeping the Settings field from stretching with a short list. Browser content is flush to the edge on phones. Existing menus, form validation, dynamic game covers and the in-game canvas are preserved.

## Frame inventory and remaining visual differences

The table separates layout/geometry checks from matching every component. A synthetic browser capture is not evidence that live backend features operate or that the screen is physically accepted.

| Reference | Current check and follow-up |
| --- | --- |
| 5:17 Login; 5:49 Signup | Approved forms already implemented; black chrome and responsive viewport retested. Offline mode retains a safety warning and local name field. |
| 21:46 Reset; 21:74 Verify email; 21:105 Profile setup | Existing dedicated Figma screens and browser regression checks. Real email delivery and the registered staging account remain a separate live-phone check. |
| 15:67 Challenge; 17:2 Authenticator setup | Existing dedicated screens; preserves dynamic QR, code, and errors. Prior synthetic physical WebView pass is not Firebase TOTP proof. |
| 27:60 Startup; 27:97 Welcome back | Existing dedicated screens; startup/returning-session regression tests retained. |
| 5:81 Home | Fixed shell/header/navigation. Feed uses real game covers and author data. Remaining: horizontal story previews, discussion and notifications buttons tied to real data, and the exact card action/caption hierarchy. |
| 5:198 Story viewer | Current stories open in a responsive list, not the reference full-screen viewer. Story reply, progress and reaction states are not visually accepted. |
| 5:266 Game discussion | No dedicated game discussion route or comment API was found. A direct-message conversation is not a substitute. |
| 5:346 Discover | Fixed chrome/search, tested three-column layout. Remaining: exact card geometry and placement of the existing game actions without losing accessibility. |
| 57:60 Game Scroll | Fixed bottom chrome and tested shell bounds. Remaining: Following/filter masthead, action counts supplied by real data, and reel metadata positioning. |
| 5:996 Notifications | Not a dedicated route today. The unread-chat badge is not the reference notifications page. |
| 5:1313 Chats; 5:1414 Conversation | Rendered with an accepted-friend fixture and tested at each width. Compare exact header controls, list spacing, bubble treatment and composer with real content in connected QA. No messages or calls were sent. |
| 5:1501 MOG; 5:1590 Publish game | Rendered real forms with synthetic project/provider data; checked at each width. Publish is currently an inline section of Studio rather than the separate reference page. No build, publication or coin charge executed. |
| 5:1676 Profile; 5:2213 Edit profile | Existing real profile controls, checked with a long name. Remaining: Figma stats arrangement, actions, and edit field grouping. |
| 5:2270 Settings | Fixed the black canvas and search control. Remaining: compare all group and detail rows against Figma without removing actual account/security controls. |
| Saved games and in-game player | Functional surfaces checked separately; use existing Kiro design primitives where no retained matching Figma frame was found. Preserve official game input and community-game isolation. |

## Repeatable validation

Run `node tests/figma-chrome-responsive.cjs` with Playwright. The test exercises 15 rendered states, including a local preview and fixture-backed hosted states, at 320, 360, 390, 411, 430, 600, and 768px, plus a 420px-high keyboard-sized viewport. It checks page/content bounds, the black chrome, and all five visible tap targets. Set `KIRO_UI_CAPTURE_DIR` to save fixture-only browser captures. Do not treat the viewport check as pixel-perfect or native visual acceptance.

Recheck the top status/gesture areas on the physical Samsung with Android system bars visible, with the keyboard open, and on Home after sign-in. Do not change system display settings or test voice/video until the single-device checks and connected APK are ready.

## Physical follow-up

On the Samsung running Android 16, test-app screenshots returned true black at sampled top and bottom edge points on the immersive login, the login with Android bars visible, and the signed-in Home. Kiro's five-tab bar stayed present on Home. The physical WebView opened Game Scroll, launched a game and returned with Android Back. This was an isolated offline QA install, not live Firebase or two-device acceptance. Deployed private staging remained on its previously approved revision.
