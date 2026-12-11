# Kiro startup · Checkpoint 1

Baseline `bf2d43d8154c093d55ae4a0750856d038fd86a4b` on feat/connected-game-preview. No authenticated staging account or physical device was used. Durations below are milliseconds, nearest-rank p50/p95. Small samples make p95 sensitive to individual runs.

## LOCAL · Chrome, simulated account and API

Run from the repository root with Node 24, the existing Playwright module and Chrome. Set PLAYWRIGHT_MODULE and CHROMIUM_PATH to their installed paths. Run `KIRO_SAMPLES=10 node tests/startup-browser.cjs`. To reproduce the baseline, run the same test file in a separate checkout of the baseline commit. Its regression assertion should fail after printing measurements. The fixture counts calls in an in-memory copy of scroll.js. Cold means empty content storage, warm means reloading with the prior user's fresh fixture cache. Browser routing disables HTTP caching. The fixture uses an immediate auth stub and local JSON responses. These numbers measure UI and request orchestration only.

| LOCAL flow, 10 runs per version | Restore before → A | Bootstrap before → A | Home data before → A | access to Home render before → A |
|---|---|---|---|---|
| Cold restore | 6/28 → 6/29 | 20.5/31 → 21.7/59.5 | 3.5/9.7 → 4.1/12.2 | 23/56 → 25/74 |
| Warm restore | 5/9 → 6/30 | 20.6/24.7 → 19.5/26.8 | cache hit, no request | 24/29 → 23/31 |
| Password, empty cache | stub submit 0/1 → 0/1 | 9.6/25.8 → 10.3/24.6 | 15/31 → 16.2/31.4 | 13/28 → 14/28 |
| Incomplete account through Skip | 5/26 → 5/9 | 6.6/24.9 (20 calls) → 20.3/27.7 (10 calls) | profile gate | profile gate |

Password submission clears the initial restore metric. Home render ends at go('home'), before background sync. These samples show fewer operations, with no consistent latency improvement.

| LOCAL per flow | access calls | Full resets | API count through first poll or profile gate | Fixture JSON response bytes |
|---|---|---|---|---|
| Cold, catalogue/Home miss | 1 → 1 | 1 → 0 | 4 → 4 | bootstrap 100, Home 71, wallet 39, calls 17 |
| Warm, catalogue/Home hit | 1 → 1 | 1 → 0 | 2 → 2 | bootstrap 59, calls 17 |
| Password, miss | 2 → 2 | 2 → 1 | 4 → 4 | same as cold |
| Incomplete, skip optional enrollment | 2 → 1 | 2 → 0 | 2 → 1 | bootstrap 18 twice → once |

The duplicate was specific to Skip after an incomplete bootstrap. Settings and successful enrollment still revalidate. Profile creation still requires onboarding-complete followed by authoritative bootstrap. Sign-out, account changes and live model teardown retain cleanup. No completed auth response is cached.

**NOT MEASURED** · Firestore operations per live flow, transaction retries, real password/TOTP, signed-in restoration, authenticated bootstrap phases and Home payloads. The local fixture uses no Firestore. Source model per successful incomplete bootstrap, excluding retries, is one quota read/write and one account read (handler.cjs, user-repository.cjs). Skipping avoids that entire second request. Completed flows retain their checks and workload. No evidence establishes the dominant authenticated delay.

## STAGING-SCRIPTED · signed-out Chrome

Use the connected origin in .github/workflows/connected-game-preview-apk.yml. Probe /scroll.html with five new Playwright contexts and a repeat navigation in each, no request interception. Use Chrome with an Android WebView user agent, wait for visible #login, record KiroLoginMetrics.restoreMs, navigation responseEnd, first paint and resource timing entries. Sum transferSize including navigation. Count resource entries excluding navigation. Cold here means fresh browser storage, independent of server instance warmth.

| STAGING-SCRIPTED, n=5 each | Restore | HTML responseEnd | First paint | Resources | Transfer bytes |
|---|---|---|---|---|---|
| Cold | 51/61 | 211.5/312.6 | 336/504 | 22/23 | 127777/128156 |
| Warm | 18/20 | 93.3/226.2 | 132/260 | 22/22 | 300/300 |

STAGING-SCRIPTED · GET /api/online/health-ready with curl -i. Classify by presence of init in Server-Timing. Cold n=2 init 426/628, oidc 44/59, total 889/892. Warm n=5 total 0/67. For the six timed Python urllib requests, wall time cold n=1 2002/2002, warm n=5 168/606, response body 15 bytes each. All returned HTTP 200. Handler total excludes init and overlaps OIDC. Readiness has a cached path. It cannot measure authenticated googleCredential, token, quota, account, catalog or total. Treat missing phases as unavailable.

## A + B verification

**STAGING-SCRIPTED** · In Chrome, install an init script before navigation that records script error events and counts the startup-retry hidden property going from true to false. The Android WebView user agent used was `Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/136.0.0.0 Mobile Safari/537.36`. Wait for login on each navigation. The hosted CSP blocked Vercel feedback and Google's apis.google.com/js/api.js. Vercel's error preceded the boot listener. The Google script error during Firebase initialization directly exposed Reload Kiro in the setter trace. The button was exposed on 5/5 repeat navigations.

**LOCAL** · Intercept only **/boot.js and **/scroll.js on the same page using Playwright route.fulfill with the local JS files. The same two blocked requests occurred, with 0/5 false reveals. This is a browser override, not a deployment. Run `node tests/startup-recovery.cjs` to independently exercise the actual local HTML, both CSP failures, required script failures, failed initialization, stalled JS, retry, restore timeout and debug marks. The regression first failed on the Google script. The recovery timer starts when boot.js runs. Failures before HTML or boot.js execution remain outside that timer.

**LOCAL** · A+B repeated with the redesign browser check running concurrently. n=10 per flow. Request counts, byte sizes and resets matched A. Variation under concurrent load prevents attributing the higher tails to the changes.

| LOCAL flow | Restore or stub submit | Bootstrap | Home data | access to Home render |
|---|---|---|---|---|
| Cold | 8/57 | 26/75 | 5.2/20.8 | 31/120 |
| Warm | 7/37 | 21.3/57 | cache hit | 24/65 |
| Password | 0/1 | 9.5/30.3 | 19.4/41 | 14/34 |
| Onboarding | 6/71 | 25.8/35.4 | profile gate | profile gate |

**LOCAL** · Run `node --test Backend/functions/{request,user-repository,catalog-repository}.test.cjs Backend/web/content-cache.test.cjs tests/email-verification-ui.cjs` in Bash (28 passed). `node tests/android-shell.cjs` passed. Baseline `node tests/redesign-browser.cjs` timed out at the hidden Chat button. An in-memory rerun with `await page.locator('#game-social-menu summary').click()` immediately before the Chat click passed, including the 15 engine launches. The original test still needs that navigation step. Both new browser tests passed, including profile revalidation and session-loss cache cleanup. Kotlin compiled using `bash Android-App/gradlew -p Android-App --offline :app:compileDebugKotlin` with ANDROID_HOME set. No APK or device test.

## Device collection · NOT MEASURED

1. Use the eventual connected debug build with the matching hosted scripts.
2. Connect USB debugging and select the WebView in Chrome inspect.
3. Enable verbose console output and preserve the log.
4. Run `localStorage.setItem('kiro:debug:startup','1')` in that WebView.
5. Start `adb logcat -s KiroTiming:D` and a DevTools Performance recording.
6. Cold launch after stopping the app, keeping the signed-in account.
7. Repeat a warm navigation with the same account and cache.
8. Record separate password and TOTP completions. Stop recording at Home.
9. Share only numeric Kiro timings, long tasks and resource tuples, with run labels. Omit traces, URLs, credentials and account data.
10. Run `localStorage.removeItem('kiro:debug:startup')` and reload.

Native firstCommitMs spans Activity creation to the first WebView visual commit callback. It is a proxy for visibility. Use the frame track for actual paint. Web timing starts on navigation, and the existing interactiveHomeMs includes time spent entering MFA when measured from password submission.
