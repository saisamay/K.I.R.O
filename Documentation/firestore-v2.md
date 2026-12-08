# Firestore is Kiro's permanent database

The original design lists 37 named entities (although the cover says 36), across six domains. The versioned machine-readable manifest `Backend/database/schema.v2.json` maps every one to a Firestore document path, fields/types, keys, explicit entity references and integrity obligations. No PostgreSQL or dual-write database is planned.

## Compatibility and rollout

Existing authenticated users, UID, email/username reservations, coin balances, saved documents, creatorApplications, legacy ledger and friendships are retained. No existing documents are deleted or overwritten by the initializer. Existing API continues to use legacy publishedGames, groups, drafts, gameState, nested messages/meetings, and legacy stories; these are not silently renamed. New canonical games and versions are initialized with the actual bundled 15-game catalog. Built-ins have no human owner and use a bundled runtime identifier, not a fabricated URL. Categories include the four design examples and the actual game genres. New game features are not live until backend/frontend integration. Existing ledger rows lack v2 fields; migrate using an explicit auditable adapter and opening balances, never synthesize unverified historical rewards. Existing published games must be mapped after inventory; do not infer owners or version history. Meetings and group draft workspaces are existing extensions not among the 37 source entities.

## Security and integrity

Keep current deny-all Firestore rules for direct clients. Server SDK bypasses rules; enforce IAM, verified token, membership, roles, ownership, required fields and transactional constraints in the application repository/service layer. No password, OTP, TOTP secret or token in Firestore. IDs are strings, UID is Firebase primary identity, dates UTC. Use integer coin amounts and basis points. Transactionally reserve uniqueness; verify references before writes; immutable game versions, ledger and reward claims; session terminal transitions and reward caps; no unbounded arrays. Query active stories by expiry even if physical TTL deletion is unavailable. No billing changes or automatic TTL enablement. Store/chat/call media and game bundles use external URLs or packaged assets; Firestore stores metadata, not streams or large binaries.

## Access patterns

15 proposed composite indexes in `Backend/firestore.indexes.json` cover published feed/category, creator library, followers, review queue, stories, session histories, leaderboard rank, conversation membership, challenges, tips and shares. Existing per-user saved and ledger paths are retained. Query scoped subcollections with bounded cursor pages; avoid full account scans. Additional indexes only after actual endpoint query plans. The index manifest is additive via admin.py, not a destructive sync. Actual index readiness must be checked after apply. No automatic index exemptions yet (measure real query patterns first).

## Safe admin operation (Cloud Shell)

Clone the feature branch and execute `python3 Backend/database/admin.py --project=kiro-db28d` for a read-only inventory; output contains collection names, sampled field names (not values), counts and conflicting catalog paths only. Inspect before adding `--apply`. Apply creates only missing real catalog/category/version documents, one schema metadata document and missing indexes. Existing mismatching seed paths stop execution. Uses active gcloud account and never prints access tokens. No fake users, chat, rewards or transactions, no placeholders for empty collections. Firestore creates other collections when legitimate first writes occur. If index creation fails after the atomic document commit, the next audit shows what remains; no rollback deleting real data. Run audit again until all declared indexes READY.

## Acceptance gates still outstanding

Actual live inventory and index/rule verification, migration mapping of legacy data, runtime repositories and business-rule transaction enforcement, emulator and live concurrency tests, frontend integration, real device and usage measurements. A manifest is not a database-enforced schema. No claim that all application features are implemented.
