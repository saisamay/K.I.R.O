# Checkpoint 03 — vertical full-stack integration

Base: checkpoint/database-foundation-v2 (92fce400b0bf08311c7148d76f55d6bb6da449d4). Keep authentication stable; Firestore sole permanent database. Implement one feature at a time: API contract, repository and transaction, frontend interaction, regressions, connected staging acceptance. No direct Firestore client access or simulated live data.

## Work order
1. Identity/social: directional follows, friendships, creator applications and profile compatibility.
2. Game studio/catalog: game/version/collaborator/submission/saved/category/preset.
3. Engagement: reactions/comments/shares/stories/views.
4. Communication: conversations/members/messages/calls/participants/lobbies/members.
5. Gameplay: sessions/progress/reward rules/claims/streaks/quests/leaderboards/challenges.
6. Economy: ledger/store/inventory/tips.
7. End-to-end performance, authorization, migration and Android acceptance.

## Slice 3.1a — directional follow
New authenticated follow-status and follow-set POST routes; actor derived from verified token, target must be an active completed user for follow; deterministic directional document key, transaction and idempotent toggles. Existing friend-request/chat APIs unchanged. Club search result displays actual follow/unfollow state via API. No follower list/count yet. Regression tests use an in-memory adapter; not evidence of real Firestore integration or concurrency. Live staging requires two genuine disposable test profiles and deployment verification. Do not claim acceptance before this. No database configuration changes.

## Acceptance
Every slice requires bounded reads, privacy, explicit errors, schema-compatible writes, cross-account authorization tests, responsive frontend and connected staging testing. Calls/media transport and game generation require separate capability verification; no fabricated working features.

## Slice 3.1b — optional discovery boundary
Public directory uses only UID and exact normalized username reservations; no phone numbers, address books, location, contacts permissions or authentication changes. Public response allowlists UID/name/username/bio/avatar; email, coin balance and private game configuration excluded. Follow and friend operations accept resolved UID, not contact identifiers. A future opt-in contact-discovery module may call a separate identity-resolution interface and use separate consent/deletion storage; it must not change the user, follower or friendship ownership model or gate core functionality. Current search UI chooses username for short username-shaped input, friend code for longer UID; a short UID can still be resolved by API. Live tests and follower pagination remain pending.
