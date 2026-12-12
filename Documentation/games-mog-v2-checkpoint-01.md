# Kiro Games 2.0 + MOG 2.0 — implementation checkpoint 01

Base: `fdbaada19218a7fa086a6ad11a59cdd29b1e0d15` (`feat/figma-final-ui` at audit time). Work is isolated in `feat/games-mog-v2`. No production deployment, database migration or wallet policy change.

## Locked product requirements

- Figma file 22bAJn4w7hHSUf67xGRsdy: Game Scroll prototype 57:60 (390 × 844), MOG create 5:1501, publish 5:1590, generation 21:600, failure 21:630, preview 21:691, refinement 21:842, versions 21:874, publication success 21:906. Preserve the existing application UI. The owner's explicit exception is removing the music symbol from Game Scroll.
- Official and generated games use the same social post template: creator-supplied cover, title, creator, follow, like, comment, share, save and Play. Description and how-to-play appear as the pinned first creator entry. Load gameplay only after Play; return to the same feed position on exit.
- Game artwork is independent of the social shell. Full-screen portrait-first gameplay adapts to actual viewport and safe areas. The 9:16 reference composition is not a fixed device ratio.
- Target catalogue: Water Sort, Sudoku, Colour Flow, 2048, Tower Stack, Chess, Match Three, Snake, Bubble Shooter, Block Puzzle, Tic Tac Toe, Word Connect, Hidden Objects, Multiplication Master, Connect Four. Retain tested rules and improve individual visual design based on owner references.
- Every signed-in user should be able to access MOG, subject to existing provider availability and budget policy. Do not silently alter prices or quotas.
- Scores, saved progress and eligible Kiro Coin rewards require trusted integration. Generated game source must never access credentials or directly modify a wallet.

## Evidence and gaps at the base commit

| Area | Evidence | Remaining work |
|---|---|---|
| Official runtime | Games/assets/console/console.css: .kc-stage caps height at min(66svh,560px); .kc adds generic purple card styling | Inspect outer player, implement opt-in full-screen runtime, test all 15 engines |
| MOG generation | Backend/functions/mog-provider.cjs: existing instruction requests simple procedural visuals and prefers 12000 characters | First change: versioned responsive visual/gameplay prompt contract; later structured planning and approved assets |
| Generated preview | Android-App/app/src/main/java/com/afterglow/arcade/MogPreviewActivity.kt: separate WebView, native close/restart bar, storage/network disabled | Preserve isolation; design immersive controls and trusted progress integration |
| SDK | Documentation/game-sdk-v2-contract.md: local telemetry is unverified; Android host does not credit rewards from events | Trusted score/session validation for supported mechanics before rewards |
| Economy | Backend/functions/mog-economy.test.cjs: tests cover reservations, refunds, bounded retry, provider caps | Preserve; live provider acceptance and reward validation remain outstanding |
| UI | Figma node 57:60 includes music asset and 390 × 844 reference frame | Compare current implementation and remove only the requested icon; do not redesign feed |

## Checkpoint scope

The provider instruction is upgraded for both Gemini and Janus. It is deliberately compatible with the existing isolated HTML player and current source/output limits. It does not add a game SDK bridge, 3D library, persistent storage, external asset loading, reward capability or a guarantee of attractive results. Adapter regression tests use mocked responses, not live provider generation.

Next: verify CI, then build a full-screen official runtime and pilot 2048 / Water Sort / Tower Stack. Compare on physical Android before rolling out to the other 12 games. In parallel, audit creator cover and pinned description metadata, then implement the MOG planning/asset pipeline and trusted score/reward contract. Keep existing auth, social, database and Figma work intact. No release until real-device acceptance.
