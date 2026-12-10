# Kiro performance report

## Controlled browser benchmark

Baseline commit `114240765bc1f96f4551049c158977479ef611de`. Both builds used Chrome 157 in headless mode on the same Linux host, a 390 × 844 CSS-pixel mobile viewport, Node 24, and loopback serving. Values are medians of seven navigation cycles per build. The signed-in run used Kiro’s existing local preview account, so the results exclude real Firebase, Vercel, and Android WebView startup. The unsigned-in run also reused the Chrome process but began without an account session.

| Metric | Baseline | Updated |
| --- | ---: | ---: |
| JavaScript requests at initial page load | 41 | 14 |
| Decoded JavaScript transferred at initial page load | 520,026 B | 201,551 B |
| Unsigned-in DOM readiness | 90 ms | 61 ms |
| Restored session to visible Home | 182 ms | 126 ms |
| Discover selection to next browser frame | 15 ms | 26 ms |
| First Sudoku launch per page to visible controls | 66 ms | 112 ms |

The 15 engines and the authenticator QR library load only when used. First play pays that engine’s fetch and parse cost. Discover now renders a single three-column catalogue with real lazy-decoded artwork. It performs more work on entry than the original icon tiles. Home’s wallet transaction still runs after the first render, preserving the daily login reward. The profile fills its summary while fetching its published games. Inbox rows batch existing avatars, reuse the first page briefly, and update conversation message nodes in place. Thread polling stops when the thread is closed and avoids provider work when hidden. Call polling stays inside its existing per-minute budget.

## Deployment and device measurements

The baseline Vercel branch alias returned HTTP 200 for `scroll.html` with 969 ms time to first byte and 2,484 ms total in one laptop network sample. Its Firestore readiness endpoint also returned HTTP 200. These are endpoint observations, not Android startup or controlled backend medians.

Physical cold and warm startup, WebView frame rate, memory, mobile network latency, device keyboard and media routing still require device measurements. There was no attached Android device, and the local emulator reported that `/dev/kvm` was unavailable. The redesigned browser layout passed 320, 360, 390, 412, 480, and 768 CSS-pixel widths. The composer stayed visible in a shortened 320 × 410 browser viewport.
