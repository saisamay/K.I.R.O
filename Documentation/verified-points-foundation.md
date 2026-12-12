# Verified points rewards (inactive foundation)

No game uses this ledger path yet. Multiplication Master still pays its existing
1/3/5 coins for a perfect verified quiz. Archived Prism validates solutions but
pays zero. All ordinary arcade and MOG scores remain practice scores.

`settleVerifiedPoints(uid, sessionId)` is server-internal. It has no API route
and accepts no raw score. A future server-owned adapter must issue a fresh,
unpredictable session ID bound to the authenticated account and immutable game
version, then independently derive verified points from bounded, deterministic
game evidence. Client/game JavaScript can report inputs, not outcomes. The server
must prevent harvesting and replaying the same evidence across multiple runs.

A trusted adapter must atomically record its first valid result on
`users/{uid}/verifiedPointRuns/{sessionId}`, with the issuance schema
`policy: "verified-points-v1", uid, sessionId, gameId, versionId, verifierId,
issuedAt, expiresAt`, and a verification receipt
`{sessionId, gameId, versionId, verifierId, points, at}`. This private collection
is not exposed by a request route; do not relax Firestore rules or add a direct
client writer. The result must match the bound session/game/version/verifier,
come from the issuance window, and be settled within 24 hours of verification.

The foundation deposits verified points into one account-wide point bank,
regardless of game. Each complete 500 points pays one coin, and unused points
carry across runs and days. Each receipt is deposited once in the same
transaction that claims any available coins and records one unique ledger
credit. The existing shared 15 gameplay coins/day cap stays in effect; it
defers, not deletes, the underlying points. Server-only
`claimBankedVerifiedPoints(uid)` can settle an eligible remainder after the daily
allowance resets without playing another game; it accepts no points and has
no public endpoint.

No session issuer, proof API, deterministic scorer, game adapter, built-in
migration, public leaderboard, or MOG verifier is included in this foundation.
See the separately staged 2048 adapter for the first private verifier; it is not live. In particular,
the isolated Dino and Snakes & Ladders sources have no trusted evidence path.
Support for creator games requires trusted rules/templates, not accepting an
arbitrary creator script's report.
