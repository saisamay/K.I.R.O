# Game catalogue v2 — architecture and gap audit

Date: 2026-12-09
Branch: `feat/game-catalog-v2` (from `feat/fullstack-integration-v2` @ `63fedaef705036261059783d9077d7ca2407b807`)
Auditor: game catalogue v2 agent

## Current architecture (verified in source)

- **Android host** — `Android-App/app/src/main/java/com/afterglow/arcade/MainActivity.kt` hosts a `WebView` in Compose. Bundled mode serves `Android-App/app/src/main/assets` plus the Gradle `sourceSets` asset roots `Games/assets`, `Game-SDK/assets`, `AI-Game-Builder/assets` from `https://appassets.androidplatform.net/assets/`. Connected mode points at `BuildConfig.CLUB_URL`.
- **Web shell** — `scroll.html` + `scroll.js` own authentication, Home / Discover / My Games / Profile / MOG, the scroll feed and the same-screen `<dialog>` game player. `arcade.html` + `arcade.js` are the offline preview shell. `index.html` + `runner.js` remain the runner/creator runtime.
- **Catalogue** — `Games/assets/catalog.js` defines the 15 legacy titles in `window.ARC_GAMES`. `Games/assets/games.js` implements generic Memory / Sequence / Reaction / Puzzle / Timing / Catch engines through `window.ArcadeGames.create(game, surface, handlers)`.
- **Playback** — `scroll.js#launch` opens the dialog, loads the runner in an iframe for `Runner` titles, renders Prism Slide's server-puzzle UI for `slide`, otherwise calls `ArcadeGames.create`. Closing destroys the active game and restores feed position/focus. Android back calls `window.KiroBack`, which closes the dialog first.
- **SDK** — `Game-SDK/assets/sdk.js` exposes `init`, `session`, `emit`, `saveProgress`, `loadProgress`; events are `preview-game-event` DOM events plus a `gameHost` WebMessage JSON mirror. `MainActivity` only reads `shell:route`, `session:end` (log only) and `share:game` from the main frame; it never treats them as reward proof.
- **Backend/DB** — `Backend/functions/handler.cjs` verifies Firebase ID tokens and owns Prism Slide server puzzles, the Multiplication Master reward path and the ledger. Prism levels remain playable but no longer award online coins. `Backend/database/schema.v2.json` is the 37-entity manifest; `catalog.seed.json` mirrors the legacy 15 games; `admin.py` is create-only for missing catalogue documents.
- **Assets/build** — Android packages asset directories directly. `Backend/prepare-web.sh` and `server.cjs` currently copy/serve only **flat** files from those directories.

## Gaps for this milestone

1. The launch catalogue repeats mechanics (3 runners, 2 memory, 2 sequence, 2 reaction, 2 catch, 2 timing, 2 slide puzzles). It must be replaced by 15 distinct engines while legacy IDs/progress remain readable.
2. There is no shared game-console state machine or lifecycle contract. Each legacy engine is a monolithic `create()` with no `serialize`/`restore`, and `arcade.js`/`scroll.js` each re-implement controls.
3. The SDK has no state serialization, error reporting, version/capability advertisement, or completion event; local progress is limited to `{score, level}` and requires a signed-in player.
4. `Games/README.md` documents shared-mechanic titles; asset packaging is flat-only, so a modular `engines/` tree cannot be served or deployed without build changes.
5. Backend and Android hardcode legacy game IDs (`handler.cjs` save/story allowlists; `MainActivity.GAME_IDS`). New IDs must be coordinated; game scripts must never mutate balances.
6. No per-game server verification exists beyond Multiplication Master (and Prism Slide, whose online reward is retired). All new results must be presented as unverified preview results until validators exist.

## Implementation plan

- **Batch A**: shared `Games/assets/shared/core.js`, versioned registry/console under `Games/assets/console/`, `catalog-v2.js`, SDK v2 extensions, nested asset serving/packaging, catalogue flag in both shells.
- **Batch B**: Sudoku, Tic Tac Toe, Chess, Hidden Objects, Multiplication Master, Tower Stack.
- **Batch C**: 2048, Block Puzzle, Water Sort, Word Connect, Connect Four, Color Flow.
- **Batch D**: Match Three, Snake, Bubble Shooter.
- **Batch E**: console integration for both shells, tests, catalogue seed/migration proposal, SDK contract, handover.

## Preserved behaviour

Legacy `ARC_GAMES`, IDs, `games.js` engines, `runner.js`, Prism Slide backend flow, authentication, profile/saves, creator publishing, share bridge and Android navigation remain in place. The new catalogue is additive (`ARC_GAMES_V2`) and selected only by the visible shells; legacy deep links still resolve.

## Outcome (implemented on this branch)

- Shared foundation: `Games/assets/shared/core.js`, `Games/assets/console/`,
  `Games/assets/catalog-v2.js`, SDK 2.0.0.
- Fifteen engines under `Games/assets/engines/`; testable rules modules for
  Sudoku, Tic Tac Toe, Chess, Multiplication Master, 2048, Block Puzzle,
  Water Sort, Word Connect, Match Three, Bubble Shooter, Connect Four and
  Color Flow.
- Both shells load v2 assets and mount `KiroConsole` when an engine is
  registered; legacy catalog lookup and runner/Prism paths are preserved.
- Nested assets are served by `server.cjs` and copied by
  `Backend/prepare-web.sh`; Android Gradle asset roots were already sufficient.
- Focused suite `tests/game-catalog-v2-rules.cjs` passes 14 rule groups.
- Additive only: backend allowlists/Firestore/IAM/rules were not modified.
  Required backend patches and the proposed catalogue seed are documented in
  `game-catalog-v2-handover.md`; the seed itself is
  `Backend/database/catalog-v2.seed.proposed.json` and has not been applied.
- Android `MainActivity.GAME_IDS` now includes the v2 IDs so new share links and
  `kiro://play/<id>` deep links are accepted; navigation logic is unchanged.

