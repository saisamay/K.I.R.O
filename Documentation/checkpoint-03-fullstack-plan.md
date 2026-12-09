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

## Slice 3.1c — profile editing (2026-12-09)
Prior directory commit 18a179bb8897005923578c1025433bfb0151622b passed CI run 48207005953. New profile-edit route transactionally updates first/last name, derived display name and bio for the verified owner only; UID, email, username reservations, coins and other fields remain unchanged. Club account form uses this route. Legacy display-name endpoint remains for existing clients. Short friend codes now fall back to UID lookup when no username matches; explicit @ always selects username. Username changes and avatar uploads are not implemented in this slice. New regression tests pending CI; no staging or Android acceptance claimed. No permissions or contact access changes.

## Slice 3.1d — follower pagination (2026-12-09)
Profile edit commit 5d09898 passed CI run 48207158536. Added owner-scoped follow-page route, directional equality query ordered by document ID, bounded page size (default 20, max 50), section-bound cursor and public directory projection. Invalid or unavailable peers are omitted; an empty page may still have a continuation. Club exposes lazy-loaded lists without additional reads on initial render. No total counts yet. New tests and actual Firestore query/index behavior await verification; no live acceptance claimed. No contact access or configuration changes.

## Slice 3.1e — friendship lifecycle (2026-12-09)
Follower pagination commit 899e852 passed CI run 48216286685. Extracted transactional friendship repository using existing pair keys and document shape; requests require active completed profiles, reverse requests preserve original recipient, only recipient accepts/declines, only sender cancels, either member removes accepted friendship. Club exposes cancel/remove. Existing friend-decision compatibility retained. Deletion retains existing Firestore subcollections (chat history); re-friending may restore access, so history retention and concurrent chat authorization need separate review before acceptance. Blocking is not implemented. New unit tests pending CI and real staging verification. No contact or configuration changes.

## Slice 3.1f — creator review core
Friendship lifecycle commit 6a87bc5 passed CI run 48219760445. Added independent creator application repository, owner status and feedback API, optional HTTPS portfolio, transactional pending/rejected/approved transitions, administrator review attribution, review notes, and compatibility timestamps. Connected club form and admin queue. Existing creator gate still uses application status; no self approval. Review history beyond the latest decision, live admin account tests, and Android/staging acceptance remain pending. Tests added but not yet verified. Contact discovery remains independent. No production deployment or permission changes.
