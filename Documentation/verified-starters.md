# Verified point rewards: private pilot

Dino Run: Neon District and Snakes & Ladders: Canopy Climb use the same point bank.
A server-accepted result adds points once. Every 500 points issues one Kiro Coin;
the remainder stays in the bank across rounds and games. The existing wallet cap
can defer a payout without discarding points. Existing Multiplication Master rules
stay unchanged during the pilot.

- Dino Run sends only bounded input ticks from a seeded round. The server replays
  the exact shipped rules and computes the result.
- Canopy Climb asks the server to roll and awards 100 points per exact win; a loss
  adds no points.
- The host checks the approved source digest. The displayed game has no auth
  credentials or account storage, and cannot make network requests. A frame may
  send input, never a wallet balance or points amount.
- The API is disabled by default. Preview activation requires both an explicit
  opt-in and an exact disposable test account allowlist. Local tests use the
  demo-kiro Firebase Auth and Firestore emulators.

This pilot covers two new first-party editions. It does not change existing
community publications or enable coin claims across the rest of the catalog.
The additional 2048, Water Sort, Sudoku and Connect Four adapters are not routed
by this release. A creator game must use vetted rules whose result the server can
reproduce; arbitrary generated JavaScript cannot award coins.

Verification: run the backend tests, the two sandbox template tests, the shared
player browser test, and the Firebase emulator integration test. Before handing
over an APK, also verify protected preview readiness and the exact installed
Android build. Browser results do not substitute for the handset.
