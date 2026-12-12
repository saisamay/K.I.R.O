# Canopy Climb hosted proof contract (not enabled)

The supplied offline HTML has local dice, so it must not qualify for verified
points. Server replay covers only the pinned Kiro-authored Canopy Climb solo
rules revision, not player-created HTML, template edits, offline runs, local
two-player matches, or scores reported by an iframe.

A future hosted implementation needs:

1. **Start.** Authenticate the player, select the allowlisted canonical runtime
   and ruleset `kiro:canopy-climb:1` on the server, and verify the exact pinned
   template/build. Store a private session: `id`, `uid`, `ruleset`,
   a fresh server-generated 32-byte random hex `seed`, `startedAt`, `expiresAt`,
   and initially empty `issuedTurns`. Never send the seed to the browser or
   iframe. Only the trusted host integration may drive this mode.
2. **Roll.** Use the authenticated session and a bounded turn index with an
   expected-next index. In one transaction, check ownership, policy, rate
   limits, current timer, expiry, terminal state, and cadence, then append one
   authoritative timestamp. Reject out-of-order turns; retry the same accepted
   index by returning its previously issued result without appending. Return
   only that turn's dice, positions, terminal result, and receipt as calculated
   by `canopyTurn`. The host UI must render these server results rather than
   independently rolling. Do not pre-issue any future rolls or trust an iframe
   message as an authenticated input.
3. **Verify.** The claim body is only `{sessionId, receipts: [...]}`. Read the
   private, trusted session and supply the verified account UID and a server
   clock to `verifyCanopyProof`. It verifies all ordered receipts and replays the
   entire result; a returned computer win must never earn player points.
4. **Grant.** If product policy enables a server-defined winning score, claim
   and consume the session atomically with awarding verified points and uniquely
   recording the event. Enforce a per-user cap and a cross-device concurrent
   session/duplicate policy. A shared points ledger, not the proof, implements
   any conversion to coins.

The rule engine enforces a maximum of 160 player turns, 45 minutes, and 400ms
between accepted player turns. These limits cap verifier work; they do **not**
prove human participation. This is a chance game: repeatedly sending valid rolls
can be automated. Keep its wallet eligibility off until measured budgets,
automation controls, and a score policy are approved. There are no routes,
coins, or deployment configuration changes in this checkpoint.
