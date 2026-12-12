# Kiro speed and regression recheck

Reference: [The App Speed Checklist](https://app.notion.com/p/The-App-Speed-Checklist-31-Fixes-for-Vibe-Coded-Apps-42d7b6cef3fb81278e13c6c56369cf9a). Follow its baseline → isolated changes → re-test on the handset workflow. Not every checklist item applies to Android WebView and Firestore; don't disable security, change billing, or make speculative schema changes.

## Baseline: private staging 6ef1d14, Samsung

- One clean warm reload took **2.33 s** to a signed-in feed with 17 cards. This is one successful trial, not proof that users never see a stuck reload.
- Recent resource timing sample contained **27 call-current requests and 1 profile-overview request**. Most call reads were approximately 0.5–1.2 s; there were also 12–15 s requests and timeouts. These are round-trip browser timings, not Firestore server timings.
- The open title was **Dino game**, an older publication, rather than the reviewed **Dino Run: Neon District**. Do not silently rewrite someone’s older game. The reviewed art uses a perspective-rendered canvas and a styled board, not a new 3D engine.
- Signed-in wallet QA: two verified Multiplication Master rounds earned **572 points**, added **1 coin**, and persisted **216 points carried**. The 216 includes the starting carry. No reward was credited for practice.

## Changes with measured or bounded cost

- Verified availability: concurrently start the independent availability read, deduplicate in flight, reuse valid results for 45 seconds per signed-in session, discard stale/error results. For repeated opens within the window, verified availability changes from one request per open to one for the window; the server still checks actual eligibility and proofs.
- Idle calls: ordinary screens move from 6.5 s to 11 s between finished idle polls (about 41% fewer polls at negligible latency, or about 39% with the observed 0.5 s common round trip). The Active and Chats intervals stay 5.5 s and 6.5 s; hidden pages do not poll. After idle errors, back off rather than doubling down. This is cadence math, not a measured end-to-end speed gain.
- Reload: route the action through the exact protected Android entry point. Keep cookies and storage; show a loading status and a clear retry/reconnect path.
- Confirm catalog and signed-in wallet were not changed by performance refactors. Record native full-screen checks and compare reload timings on the named build before making a speed claim.

## Built-in game loading follow-up

On the installed speed build, Samsung Chess took 3.07 s to show instructions
but only 163 ms from Start to a playable board. Hidden Objects took 1.14 s and
239 ms respectively. The new path paints the known public instructions first
and loads its immutable engine in parallel with the fresh catalog validation.
Start remains unavailable until both complete. Verified Start checks the issued
challenge and signed source hash together; every proof is still server-verified.

Controlled Chromium comparison (three fresh contexts per build; same 1.2 s
catalog wait and 500 ms asset delay): Chess median tap-to-instructions
**1.87 s → 73 ms**, tap-to-Start enabled **1.88 s → 1.38 s**, and
Start-to-board **99 ms → 90 ms**. These are not live Samsung comparisons.
All 15 built-ins passed real input and state assertions; both starters passed.
No fullscreen CSS or visual change included.

## Playable-first follow-up

Samay confirmed login is already fast enough for him. This patch does not change
login, fullscreen CSS, or visual design. For a matching built-in version, the
server now batches the current game and candidate version in a single Firestore
operation rather than awaiting the two sequentially. Authorization, quotas,
current publication status, owner, and exact version rules still apply. A stale
hint follows the normal lookup and cannot revive an archived game.

Chess practice can reach the playable board while the optional rewards lookup
is deliberately held. A delayed response only adds a verified option if the
instruction screen is still current. Kiro starts downloading the two reviewed
starter assets when their instructions open, reusing the same pending download
when Start is tapped. User-generated game code is not prefetched or trusted.
