# Sudoku verified-points replay (inactive)

No HTTP, payment, auth, or client wiring is enabled. At trusted server startup
inject the pinned shipped `Games/assets/engines/sudoku/rules.js` matching the
server adapter and canonical builtin game version. The offline engine and this
validator share the unchanged win-score formula in that module.

- `issue(uid, {level, difficulty})` accepts the caller's verified auth UID
  and trusted round selection (default: level 1, easy). The seed is random
  and stored with the owner, builtin version, verifier, policy, and a
  30-minute expiry. A currently active round cannot be replaced just to get
  a different seed or difficulty. Offline and daily boards are not eligible.
- `verify(uid, sessionId, actions)` accepts up to 360 accepted actions:
  `["digit", cell, digit]`, `["note", cell, digit]`, `["hint", cell]`,
  `["erase", cell]`, and `"undo"`. Cells are row-major 0–80. Selection and
  notes-mode toggles need not be transmitted; accepted note actions do need
  tracking because the existing engine adds them to undo history. Client
  submits neither raw score nor grid/solution, counters, or timestamps.
- The validator reconstructs the issued unique puzzle, preserves givens,
  derives mistakes and hints, and enforces the third-mistake Expert failure
  and completion on the final action. A hint's digit is always filled by
  the server from the trusted solution. Hints, mistakes and their undo
  behavior follow the shipped engine.
- The same engine score formula uses **server wall time** (issuance to first
  valid submission) in verified play. It includes pauses and delay and may
  be lower than offline active-time points; any future client must surface
  the verified value rather than treat its local preview as authoritative.
  The adapter commits one receipt per round, retries identical evidence
  idempotently, and rejects differing evidence after success. It never
  issues coins itself.

Before live use, wire first-party game evidence and receipt settlement, pin
rule files in server bundles, and set request quotas/progression policy.
Discard/reissue must be explicit; client reset or loading a local save cannot
change the issued board. Replay shows the solution is legal, not that a
human solved it unaided; protect issuance and settlement accordingly.
