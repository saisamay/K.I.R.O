# Firestore data

Direct client reads and writes are denied by Firestore rules. Functions validate Firebase ID tokens and check role/ownership/membership.

- `users/{uid}`, `users/{uid}/versions`, `ledger`, `gameState`: display name, solo draft, immutable versions, expiring puzzle sessions, idempotent ledger entries and verified reward balance. The saved subcollection stores each account’s saved game IDs.
- `friendships`: requesting and receiving user, pending/accepted status; private messages and meetups.
- `groups`: member IDs, owner, title, draft revision/configuration; immutable versions, messages and meetups.
- `creatorApplications`: pending/approved/rejected statuses, review metadata.
- `drafts`: reviewed draft snapshots and creator credits; `publishedGames`: approved bounded configuration and attribution. The signed-in profile lists solo and credited group games.
- `stories`: timed friend challenges with catalog game links.
- `chatRate`, `studioRate`: per-account rate limits.
