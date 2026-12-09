# Game catalogue v2 — progress

Updated: 2026-12-09

## Branch
- Base: `feat/fullstack-integration-v2` @ `63fedaef705036261059783d9077d7ca2407b807` (verified latest at start).
- Working branch: `feat/game-catalog-v2`.
- Remote branch at start: none.

## Batch status
- [x] A — shared foundation (audit, core, console, catalogue, SDK v2, asset serving)
- [x] B — Sudoku, Tic Tac Toe, Chess, Hidden Objects, Multiplication Master, Tower Stack
- [x] C — 2048, Block Puzzle, Water Sort, Word Connect, Connect Four, Color Flow
- [x] D — Match Three, Snake, Bubble Shooter
- [x] E — integration, tests, seed/migration, contract, handover

## Current task
Complete. Working tree contains the v2 catalogue, console, 15 engines, shell
integration, Android ID allowlist update, focused tests, proposed seed and docs.

## Test log
- `node --check` passed for shared core, console, v2 catalogue, all 15 engine
  files, SDK v2, both shell scripts and `server.cjs`.
- `node tests/game-catalog-v2-rules.cjs` passed all 14 rule groups:
  - catalogue: 15 distinct IDs, all `engine:'v2'` with verification metadata
  - Sudoku: unique solution + valid grid across easy/medium/hard/expert
  - Tic Tac Toe: win detection and hard AI never loses
  - Chess: perft 20/400/8902, fool’s mate, castling, en passant, AI move
  - Multiplication: unique choices, answer/option consistency
  - Water Sort: generated boards solvable; pour legality
  - 2048: merge-once semantics, tile spawn, game-over detection
  - Block Puzzle: placement, row/column clear, tray
  - Word Connect: every target word formable, bonus validation
  - Color Flow: full coverage, unique endpoints, solved validation
  - Match Three: stable playable boards, shuffle, cascade resolution
  - Bubble Shooter: clusters, floating drops, ceiling overflow
  - Connect Four: win detection, forced block, AI search
  - SDK v2: state round-trip, progress bounds, event allowlist, no credential fields
- Proposed seed `Backend/database/catalog-v2.seed.proposed.json` validated
  read-only against `schema.v2.json`: 15 games, 36 documents, no writes.
- `node tests/game-catalog-v2-dom-smoke.cjs` passed for all 15 engines:
  create/start/pause/serialize/resume/nextLevel/restart/destroy, with
  `session:start`, `session:pause` and `session:resume` observed per game.
  It also verifies a completed save is marked `finished` and does not offer
  Continue on the next launch.
- Playwright is not installed, so no real-browser automation was run. A
  device/browser visual and touch pass remains a release follow-up.

## Blockers / notes
- Backend functions and Firestore allowlists are owned by the integration agent;
  required v2 ID additions are documented in `game-catalog-v2-handover.md` and
  were intentionally not applied.
- No live data was seeded. The proposed catalogue seed is additive only.
- `server.cjs` / `prepare-web.sh` now support nested `engines/`, `console/` and
  `shared/` asset paths.
- Android `GAME_IDS` now includes the 15 v2 IDs for share/deep-link acceptance;
  no other Android navigation or security behaviour changed.
