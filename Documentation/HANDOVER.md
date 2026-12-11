# K.I.R.O. engineering handover

## A. Repository takeover

- Authorized root `/home/samay/KIRO-Games`, origin `https://github.com/saisamay/K.I.R.O.git`, branch `feat/connected-game-preview`.
- Starting `HEAD` and fetched upstream `146ee8427a6f7d6a3e708c44f8a107a0bda4b661` (0 ahead, 0 behind). Prior history includes the accepted startup work and persistent math session fix `b255a97`.
- Recovered two unstaged CSS edits in `kiro-ui.css` and `scroll.css`, plus untracked `tests/deployed-player-browser.cjs`, `tests/player-layout.cjs`, and `tests/verified-math-browser.cjs`. The edits stretch the existing player using fixed insets. The tests cover deployed asset shape, CSS, and a mocked reward claim. Original work is preserved in `/home/samay/kiro-takeover-tjYKUi/{tracked,untracked}.patch`. No staged changes or other active OpenCode process were found.
- No attached Android device. Android SDK lists `Medium_Phone_API_36.1` and `Pixel_9a`. KVM is available. A headless, read-only `Medium_Phone_API_36.1` boot was started.

| Priority | Area | Starting evidence | Acceptance or next dependency |
| --- | --- | --- | --- |
| 1 | Built-in games | v2 console plus shared lazy loader. Owner reports device failure. Browser launch history and recovered CSS proof cover surfaces only. | Production-shaped browser scenarios for all 15, sanitize phase diagnostics, then establish Android emulator and owner evidence. |
| 2 | Verified rewards | Firestore nested-array correction committed. Reward entry depends on successful practice console load. | Emulator challenge, claim, repeat, wallet and ledger checks with account isolation. |
| 3 | Unified player | Trusted in-page official player, separate isolated community Activity. | Shared controls and lifecycle where supported, keep untrusted code isolated. |
| 4 | MOG and thumbnails | Existing AI and publication logic, public catalogue uses placeholder covers. | Diagnose provider and quotas, retain existing isolation. |
| 7 | Connected APK | Build configuration expects authorized staging. | Test and assemble locally, pin source SHA and hand off for owner deployment. |

## Resume

1. Run the recovered Chromium checks against a fresh `KIRO_EMULATOR=1 bash Backend/prepare-web.sh` build.
2. Harden trusted launch with a bounded resource loader, explicit player visibility, and redacted diagnostics.
3. Build one gameplay scenario table for all 15 and verify local Android WebView if the AVD boots.
4. Exercise verified math end-to-end using Firebase `demo-kiro`, then unify community player lifecycle.
5. Run release regressions and build the connected candidate using the staging URL supplied in the execution brief.

Browser commands use `PLAYWRIGHT_MODULE=/home/samay/.kiro-test-tools/node_modules/playwright`. Historical `tests/gameplay.cjs` and `tests/scroll.cjs` select retired UI paths, per `FINAL_INTEGRATION_AUDIT.md`. Confirm the current status before release. All hosted write tests must point at `demo-kiro`.
