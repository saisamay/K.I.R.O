# Sudoku verified-points replay

No verified Sudoku play is enabled by default. At trusted server startup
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

Before live use, review first-party game evidence and receipt settlement, pin
rule files in server bundles, and set request quotas/progression policy.
Discard/reissue must be explicit; client reset or loading a local save cannot
change the issued board. Replay shows the solution is legal, not that a
human solved it unaided; protect issuance and settlement accordingly.

## Local shared-player integration

With the normal local Auth and Firestore emulators only, set
`KIRO_VERIFIED_STARTERS=1 KIRO_VERIFIED_SUDOKU=1`. The option only appears
for a signed-in, onboarded player when the server lists the reviewed builtin.
Choose **Start verified round** on the ordinary Sudoku instructions screen
or **Start** to keep offline-style practice. Verified mode uses an issued
Easy puzzle, no daily challenge, no local resume/save, and no local next
level; use **New verified round** after the result. An unclaimed, unexpired
round reopens with the same puzzle. Server wall time continues when paused.

The shared console sends only proof actions to `verified-play-finish`. The
existing settlement engine banks points across rounds at 500 points per coin.
A lost response can be retried on the same evidence, without double-credit.
To run the shared-player smoke check:

```sh
KIRO_EMULATOR=1 bash Backend/prepare-web.sh
KIRO_VERIFIED_STARTERS=1 KIRO_VERIFIED_SUDOKU=1 \
  firebase emulators:exec --config Backend/firebase.json --project demo-kiro \
    --only auth,firestore 'node tests/verified-sudoku-local-browser.cjs'
```

This opt-in is rejected on production and Vercel even if the flag is set.
The browser smoke is not an Android or staging verification.
