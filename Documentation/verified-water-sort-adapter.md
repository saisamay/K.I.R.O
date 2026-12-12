# Water Sort verified-points replay (inactive)

No endpoint, client, or payout is enabled here. The adapter uses the shipped
`Games/assets/engines/water-sort/rules.js` (pin this module and adapter to the
verifier/version in the deployment bundle before exposing it).

- `issue(uid, {level, difficulty})` accepts **only** a verified auth UID from
  a future handler and a round chosen by trusted progression policy (default:
  level 1, easy). The receipt binds that UID, canonical builtin catalogue
  version, level, difficulty, seed, issuer policy and 30-minute window.
- `verify(uid, sessionId, actions)` accepts successful actions in order:
  `[sourceIndex, destinationIndex]`, `"hint"`, `"undo"` or `"reset"`.
  Bounded to 240 actions and eight successful hints, including actions before
  a reset. Rejected clicks/swipes are not evidence. Client-supplied points,
  starting boards and time are not used.
- Replay uses the numeric browser RNG, exact pinned pour/solved/score methods,
  and shipped undo/reset scoring semantics. A solve must be the final action.
  The same transcript is idempotent, and a different transcript cannot
  replace a committed verification.
- The only output is a verified-points receipt. A separate wallet service
  may carry those points across rounds and apply the 500-points-per-coin rule.
  No coin balance or payment state is mutated by this adapter.

Integration still needs trusted app/session plumbing, evidence capture without
restoring untrusted saved state, authority for round selection, a pinned
server route with a tight payload limit/rate budget, and actual client-path
tests. Use the issued numeric seed directly, including zero (the existing
offline level reset treats a zero seed as falsy). Keep legacy/local games
unchanged. Verified legal solutions are not proof of human-only play: an
automated solver can generate a valid transcript; issuance and claim limits
remain necessary.
