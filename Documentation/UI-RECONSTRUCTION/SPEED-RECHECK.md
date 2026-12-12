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
