# Kiro Game SDK

The shared script at Game-SDK/assets/sdk.js runs in the Android WebView and on Firebase Hosting. Listen to the preview-game-event DOM event. It contains a game ID, session, and event-specific data such as score; never Firebase credentials.

- init({gameId, session, player}) establishes the active session. session() exposes the game ID, session and whether a player context exists, not private profile details.
- emit(type, detail) supports initialization, start, pause, resume, exit, end, score, level completion, achievements and reward eligibility.
- saveProgress({score, level}) and loadProgress() store and read bounded browser-local state scoped to the player and game.
- Android only receives main-frame messages from allowlisted origins. The host checks the runner iframe source and origin before accepting a completion.

Reward eligibility is telemetry, never proof. The Multiplication Master backend issues the questions, verifies all ten answers, and updates the reward ledger atomically. Prism Slide still verifies completed boards, but its online reward is retired.
