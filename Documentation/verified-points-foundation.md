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

The foundation computes `floor(points / 500)` per verified run without carrying
fractional points between runs. Settlement and one uniquely keyed ledger credit
are committed in the same transaction. The existing shared 15 gameplay coins/day
cap stays in effect; a run closed with zero earned or a cap-limited award is
not payable again on later days. The carry-over, cap and rollout policy should
be reviewed before enabling any adapter.

No session issuer, proof API, deterministic scorer, game adapter, built-in
migration, public leaderboard, or MOG verifier is included here. In particular,
the isolated Dino and Snakes & Ladders sources have no trusted evidence path.
Support for creator games requires trusted rules/templates, not accepting an
arbitrary creator script's report.
