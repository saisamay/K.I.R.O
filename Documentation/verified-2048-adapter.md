# 2048 verified replay adapter (inactive)

This is the first game-specific adapter for the verified-points foundation.
It does not add an endpoint, grant live coins, replace the normal engine, or
change 2048 practice, Multiplication Master, Prism or MOG behavior.

- The server issues a challenge for an active account and approved built-in 2048
  version. It binds a random 32-bit seed and opaque session ID to the account,
  game, version and verifier for 30 minutes. Concurrent issues reuse one active
  session instead of replacing an active board.
- The verified mode will use the same 4×4 rules and seeded tile spawns. It must
  capture only successful `left/right/up/down` moves from a fresh challenge. No
  undo, practice save states, custom boards, raw score or restart of an issued
  challenge counts as evidence. Only a game-over board completes a verified run;
  reaching a 2048 tile itself does not stop play, matching the current 2048 rules.
- Replay rejects invalid, blocked, incomplete, or trailing moves, and bounds an
  evidence log to 4,096 accepted actions. The computed result becomes a private,
  version-bound receipt. Exact retries return the same result; changed evidence
  cannot replace it. Receipt creation is intentionally separate from settlement.
  Tests exercise the private end-to-end path in memory only.
- The adapter factory takes the exact committed `Games/assets/engines/2048/rules.js`
  module from a trusted build graph. A future deployment must explicitly package
  that pinned module for local, Firebase and preview backends and keep the
  server verifier ID aligned with relevant rules changes. Never accept a rule
  package, seed, score, or game metadata from the client as verifier inputs.
- Before enabling: wire authenticated and rate-limited challenge/evidence routes
  with strict request-size bounds; build a verified-mode client separate from
  practice; add retention for expired private challenges; verify Android replay
  and Firestore transaction/cap behavior on isolated staging. Decide abuse
  controls before enabling wallet payout. Determinism demonstrates that the
  submitted sequence is legal; it does not prove a human played rather than a
  solver. No creator or other built-in game verifier is included.
