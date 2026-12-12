# Tower Stack verified replay (inactive)

The verified client and backend share the exact fixed-tick rules exported by
`Games/assets/engines/tower-stack/engine.js`. Import the pinned, packaged
module from trusted startup code and pass it to `createTowerStackVerifier`.
Do not accept rule code or game metadata from a request. The existing practice
path still uses its original real-frame implementation and saves.

The approved built-in version, active account and seed are bound to a private
30-minute challenge. The seed selects each block's starting phase along its
usual sweep; its overlap, bounce, speed ramp and streak scoring are unchanged.
Verified play uses deterministic 10-ms steps at 0.001-pixel precision and
does not import or save practice state. Its actions are positive integer counts
of elapsed logical ticks before each drop, including the final missed drop.
Input that has not advanced at least one tick is ignored. Evidence is bounded
to 512 drops, 6,000 ticks between drops, and 180,000 ticks total.

The adapter rejects malformed, missing-terminal, too-fast, expired,
other-account or replaced-version evidence. It writes a wallet-compatible
receipt once. Exact retries are idempotent; changed inputs cannot replace
the receipt. It exposes no public HTTP route and never calls wallet settlement.
A client cannot send its score, but a solver can compute a legal timed trace
from the public seed and then wait. Assess rate limits and solver exposure
before enabling real payouts. The Chromium fixture compares touch, canvas
and keyboard results with the exact backend rules at portrait and landscape
sizes; no physical device or deployed Firestore was used.
