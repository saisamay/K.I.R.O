# Game visuals, responsive player, and reward checkpoint

## Play and visuals

The 15 `@kiro` games share the same How to play screen and full-screen player lifecycle with creator games, with the actual art and controls owned by each game. The neutral Kiro control rail keeps touch targets reachable; the stage exposes its actual size rather than assuming one device viewport. Rules and saved-state formats are unchanged. Official preview artwork comes from the games' real rendered play state, not the supplied reference images. New WebP covers remain 320 × 420 and the scroll view loads covers, not engines.

| Games | Design changes |
|---|---|
| Water Sort, Sudoku, Colour Flow | Glass tubes on a night backdrop, compact blue number grid, neon pipe board |
| 2048, Chess, Tower Stack | Beveled wooden tiles, illustrated chess pieces and wood, isometric neon blocks |
| Match Three, Snake, Bubble Shooter | Faceted gems, grassy rainbow snake, illustrated fantasy bubble stage |
| Block Puzzle, Tic Tac Toe, Connect Four | Carved boards, wood textures, shaped pieces and disc wells |
| Word Connect, Hidden Objects, Multiplication Master | Forest letter wheel, illustrated scene and clues, readable gold-accented drill |
| Dino Run and Snakes & Ladders | Independent Kiro starter previews in the MOG entry; chase-camera runner and forest board. Existing community publications and author credit are untouched. |

Browser validation of the integrated catalogue exercised input and state changes in all 15 at 390×844, 320×568 and 844×390, as well as the shared Back flow and restoring exact Water Sort state after a reload. The two starters each passed four viewport sizes in isolated browser previews. These are browser checks, not evidence that these new artwork revisions have passed physical Android. The Droid APK previously used for calls was an earlier revision.

## Scores and coin carryover

- Official engines keep their device-local practice scores and progress. The two starter games display practice scores within their game session. The previous generated games do not yet persist authoritative scores or earn gameplay coins.
- Product rule: **500 verified points earn one coin, and leftover points carry across rounds.** The server points bank stores unused points once per account and receipt; repeated or concurrent settlement does not mint extra coins. Test cases include 350 + 200 = 1 coin with 50 points remaining, below-threshold runs, isolation between accounts, duplicate submissions, and daily-cap carryover.
- Dormant test-only proofs exist for 2048, Water Sort and server-issued Snakes & Ladders roll receipts. The wallet interfaces are intentionally not exposed until the game can actually start a server-issued round, submit bounded evidence, and have the server verify its own rules. An arbitrary generated JavaScript score, offline run, or game document is not proof. The existing Multiplication Master verified reward path stays unchanged during migration; no new gameplay coin route has been enabled.
- Next gates: connect the first vetted replay end to end in local Firebase and in private staging, verify caps and deduplication, then add and test remaining game-specific proofs. For a creator game to earn coins, publish a version backed by an approved rule verifier. Game art and untrusted input stay isolated from the wallet.
