# Bundled Snake replay verifier (inactive)

This adapter covers **Snake**, the bundled orchard arcade game. It does not
verify an independently created **Snakes & Ladders** game, add a route or client,
change practice gameplay, or award any coins. It writes only private verification
receipts; wallet settlement remains a separate operation.

A challenge starts at level 1, with an unpredictable 32-bit seed, bound to the
authenticated account, an approved built-in Snake version, and the requested
difficulty. There is at most one active run per account. The proof is exactly
`{ticks, turns}`, where turns are ordered `[tick, 'u'|'d'|'l'|'r']` tuples
recorded when the next game step **consumes** a turn. It is not a log of raw
touches, repeated controls, timestamps, or wall-clock frames. Turns are
perpendicular and limited to one per tick. The challenge must terminate at a
wall, body collision, or 20 fruits; partial runs, moves after terminal state,
undo, saved boards, and client scores do not count. Terminal rules, fruit order,
starting direction, delayed speed changes, and scoring match the shipped game.
A perfect fresh run produces 300 points; the cross-game point bank can carry it.

The server rejects proofs arriving before the minimum time required by their
replayed steps on the chosen difficulty. Pauses and slow frames can only add
real time; they never reduce that minimum. This is not human-play detection:
a player could calculate a valid solution from the seed and wait. Add launch
rate limits and assess solver/automation exposure before enabling live payout.

The internal scope is at most 4,096 ticks, 2,048 consumed turns, and 30 minutes.
Test coverage compares against the exact shipped engine driven at its real
logical step intervals in a deterministic VM fixture on all difficulties. It
exercises fruit progression, all three terminal outcomes, malformed proofs,
privacy, expiry, version replacement, premature completion, and duplicate
receipts. It does not represent a physical Android or deployed Firestore test.
