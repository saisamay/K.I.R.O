# Game catalogue v2 — handover

Date: 2026-12-09  
Branch: `feat/game-catalog-v2`  
Base: `feat/fullstack-integration-v2` @ `63fedaef705036261059783d9077d7ca2407b807`

## Outcome

The visible launch catalogue in both shells is now the additive
`window.ARC_GAMES_V2` set of **15 distinct games**, each with its own engine and
rules module where the mechanics are testable in Node:

| ID | Game | Engine source | Verification proposal |
| --- | --- | --- | --- |
| `sudoku` | Sudoku | `Games/assets/engines/sudoku/` | `server-puzzle` |
| `tic-tac-toe` | Tic Tac Toe | `Games/assets/engines/tic-tac-toe/` | `replay` |
| `chess` | Chess | `Games/assets/engines/chess/` | `replay` |
| `hidden-objects` | Hidden Objects | `Games/assets/engines/hidden-objects/` | `server-scene` |
| `multiplication-master` | Multiplication Master | `Games/assets/engines/multiplication-master/` | `server-questions` |
| `tower-stack` | Tower Stack | `Games/assets/engines/tower-stack/` | `none` |
| `2048` | 2048 | `Games/assets/engines/2048/` | `seeded-replay` |
| `block-puzzle` | Block Puzzle | `Games/assets/engines/block-puzzle/` | `seeded-replay` |
| `water-sort` | Water Sort | `Games/assets/engines/water-sort/` | `replay` |
| `word-connect` | Word Connect | `Games/assets/engines/word-connect/` | `server-puzzle` |
| `match-three` | Match Three | `Games/assets/engines/match-three/` | `seeded-replay` |
| `snake` | Snake | `Games/assets/engines/snake/` | `none` |
| `bubble-shooter` | Bubble Shooter | `Games/assets/engines/bubble-shooter/` | `seeded-replay` |
| `connect-four` | Connect Four | `Games/assets/engines/connect-four/` | `replay` |
| `color-flow` | Color Flow | `Games/assets/engines/color-flow/` | `replay` |

Legacy `window.ARC_GAMES`, the old title IDs, `Games/assets/games.js`,
`runner.js`, Prism Slide, authentication, Firestore, creator publishing, sharing
and Android navigation are still present. Legacy deep links still resolve through
`lookup()` in `scroll.js`, even though the visible catalogue is v2.

## What changed

### New shared layer

- `Games/assets/shared/core.js` — DOM helpers, deterministic RNG, seeded shuffle,
  requestAnimationFrame loop with pause/resume, countdown, WebAudio effects,
  haptics, swipe recognizer, one-time engine style injection and the
  `KiroEngines` registry.
- `Games/assets/console/console.js` + `console.css` — the shared game console:
  lifecycle state machine, HUD, difficulty selector, intro/how-to, results,
  restart/next-level, sound toggle, local persistence and SDK bridge.
- `Games/assets/catalog-v2.js` — the 15-entry launch catalogue and
  `ARC_CATALOG_META`.
- `Games/assets/engines/*` — 15 engines, with `rules.js` modules for Sudoku,
  Tic Tac Toe, Chess, Multiplication Master, 2048, Block Puzzle, Water Sort,
  Word Connect, Match Three, Bubble Shooter, Connect Four and Color Flow.

### SDK

`Game-SDK/assets/sdk.js` is now v2.0.0. It remains backward compatible and adds
`saveState`, `loadState`, `clearState`, `reportError`, `version`, `capabilities`
and the `level:start` / `error` events. See
`Documentation/game-sdk-v2-contract.md`.

### Shells

- `Android-App/app/src/main/assets/scroll.html` and `arcade.html` load the shared
  core, catalogue, all engines and the console before the shell script.
- `scroll.js` selects `ARC_GAMES_V2` when present, keeps a legacy lookup for old
  IDs, mounts `KiroConsole` for registered v2 engines, hides the old controls for
  those games and destroys the console in `closeGame`.
- `arcade.js` does the same for the offline preview player and destroys the
  console when leaving the player.
- `Android-App/app/src/main/java/com/afterglow/arcade/MainActivity.kt` adds the 15
  v2 IDs to `GAME_IDS` so sharing and `kiro://play/<id>` deep links accept them.
  No Android navigation or WebView security behaviour was otherwise changed.

### Asset serving/packaging

- `server.cjs` accepts nested asset paths (for example
  `engines/sudoku/engine.js`) with a path-containment check and still serves only
  `.html`, `.js` and `.css`.
- `Backend/prepare-web.sh` already copies recursively; it now carries the
  `engines/`, `console/` and `shared/` trees into `public/`.
- Android Gradle `sourceSets` already includes `Games/assets`, `Game-SDK/assets`
  and `AI-Game-Builder/assets`, so no Gradle change was needed.

## Integration work intentionally **not** applied

These are shared backend / live-data changes and must be reviewed and applied by
the backend owner. They are documented here rather than committed silently.

1. **Backend game allowlists** — `Backend/functions/handler.cjs` has a legacy
   `launchGames` set (line ~31) and a story allowlist (line ~211). Add the 15 v2
   IDs there before enabling server-side saves/stories for v2 games:
   ```js
   const V2_GAME_IDS = ['sudoku','tic-tac-toe','chess','hidden-objects',
     'multiplication-master','tower-stack','2048','block-puzzle','water-sort',
     'word-connect','match-three','snake','bubble-shooter','connect-four',
     'color-flow'];
   ```
   Do not change reward logic. v2 results are client-reported previews and must
   remain `verified:false` until a server validator exists.
2. **Catalogue seed** — `Backend/database/catalog-v2.seed.proposed.json` is an
   additive proposal. It validates against `schema.v2.json` (15 games, 36
   documents) but is **not** wired into `admin.py` and has not been applied to any
   project. Review the new categories (`strategy`, `hidden`, `numbers`, `word`)
   and `runtimeEntry: "bundled-v2:<id>"` translation before use.
3. **Reward validators** — every new game advertises `rewardVerification` in
   `catalog-v2.js`. Implement those validators (or explicitly disable online
   rewards) before changing `reward:eligible` from telemetry to an award path.
4. **Firestore/IAM/rules** — untouched. No live data was seeded.

## Verification performed

```bash
node --check Games/assets/shared/core.js
node --check Games/assets/console/console.js
node --check Games/assets/catalog-v2.js
node --check Games/assets/engines/*/*.js
node --check Game-SDK/assets/sdk.js
node --check Android-App/app/src/main/assets/scroll.js
node --check Android-App/app/src/main/assets/arcade.js
node --check server.cjs
node tests/game-catalog-v2-rules.cjs
node tests/game-catalog-v2-dom-smoke.cjs
```

Result: syntax checks pass; the rule suite reports **14 rule groups passed**, and
the headless DOM smoke test reports **15/15 engines ok** for the full console
lifecycle (start, pause, save, resume, next level, restart, destroy) plus
completed-state resume suppression (a finished save is not offered as Continue).
It covers catalogue uniqueness, Sudoku uniqueness, Tic Tac Toe minimax, Chess
perft/checkmate/castling/en passant, multiplication choices, Water Sort
solvability, 2048 merges, Block Puzzle clears, Word Connect formability, Color
Flow coverage, Match Three stability, Bubble Shooter clusters/floating/overflow,
Connect Four win/block/search, and the SDK v2 persistence contract.

The proposed seed was separately validated against `schema.v2.json` with a
read-only Python check (15 games, 36 documents, no network writes).

Playwright is not installed in this workspace, so no real-browser automation was
run. The engines were syntax-checked, reviewed and exercised headlessly through
the console lifecycle; a device/browser visual and touch pass is still recommended
before store release.

## Known limitations / follow-ups

- Hidden Objects, Bubble Shooter, Tower Stack and Snake are canvas games with
  device-specific pointer/touch behaviour; a real-device pass is required.
- Chess and Connect Four use small original searches (not external engines) to
  keep mobile latency bounded. Hard difficulty is intentionally shallow.
- Word Connect target lists are curated; the bonus dictionary is intentionally
  conservative. Extend both only with tests that every target is formable.
- The console persists richer state locally per player/game. It does not sync
  that state to Firestore.
- The results screen always labels runs as unverified preview results and never
  awards online coins.
- Legacy catalog/story backend allowlists still reject v2 IDs until the patch in
  the integration section is applied.

## Suggested commits

The work is organised for review-sized commits:

1. `feat(catalog-v2): add shared engine core, console, catalogue and SDK v2`
2. `feat(catalog-v2): add Batch B engines (sudoku, tictactoe, chess, hidden, math, tower)`
3. `feat(catalog-v2): add Batch C engines (2048, blocks, water, words, connect4, flow)`
4. `feat(catalog-v2): add Batch D engines (match three, snake, bubble shooter)`
5. `feat(catalog-v2): integrate consoles, tests, seed proposal and docs`

Do not force-push and do not merge into the base branch from this branch.
