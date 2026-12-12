# Physical staging QA — 12 Dec 2026

Tested deployed revision `22054a1` on the owner's Samsung Galaxy A34 (Android 16), at a 411 × 848 CSS px WebView viewport. Used the signed Kiro Email QA app, protected Firebase-backed staging, and the existing signed-in test session. No Android emulator, production data, messages, calls, rewards, or project publications were used for this test.

## What passed

- Real sign-in reached Home; the app recorded a successful authenticator step. The test did not re-enter credentials, repeat signup, or send verification or reset emails.
- Eleven available live screens rendered without horizontal overflow: Home, Discover, Game Scroll, Profile, Saved games, Chats, Studio, Edit profile, Settings, Wallet and the Stories list. The five-item bar stayed black where shown, with 51px minimum button targets. Discover search worked and Android's keyboard reduced the visible height from 848 to 472px.
- All 15 official games on the connected build opened, accepted a practice move, and changed game state. Water Sort, Sudoku, and Multiplication Master also closed correctly through the Back path. No coins were claimed.
- One scripted Game Scroll transition moved successfully and recorded zero intervals over 34ms in 650ms. This is an observed run, not a sustained frame-rate benchmark. No WebView page exceptions were recorded during the main scripted journey.

## Timing on this phone and connection

| Measurement | Observation |
| --- | --- |
| Password request | 3.68s, one owner sign-in |
| Authenticator request | 1.91s, one owner sign-in |
| Verified account to Home | 2.65s, one owner sign-in; excludes time spent entering the code |
| Signed-in WebView reload to Home | 1.16s, 1.20s, 1.60s (three reloads, not cold native launches) |
| First visible route frame, among eleven screens | 0.06–0.33s |
| Chats with inbox content available | 1.00s in the measured route check |
| Studio prompt ready | 4.06s, 2.99s, 3.48s |
| Official game launch through Start to active controls | 0.36–1.41s across 15 starts; median 1.17s |

## What still needs work

Studio is the clearest responsiveness bottleneck. The slow run waited on recovery (0.62s), then a parallel data group dominated by wallet/status reads (about 1.9s), then the publication list (0.96s), before displaying the prompt. Render a meaningful prompt/skeleton immediately, hydrate publications separately, and keep balance, versioning, and retry rules tied to completed recovery. Re-measure on the same handset before claiming a speed improvement.

The live feed exposed three community titles. One was opened to the isolated-player gate and correctly stopped: this email/sign-in QA app does not provide the full native isolated player. This does **not** establish that the full Android player works or is broken. Verify it and supported media permissions using a connected full Android build before the final two-handset voice/video/gameplay gate. Chat messaging, actual rewards, and MOG generation/publication were not exercised here.

See [the Figma responsive audit](FIGMA-RESPONSIVE-AUDIT.md) for open visual differences. The earlier seven-width and short-height browser checks are supplemental; the live device measurements above are from one physical viewport.
