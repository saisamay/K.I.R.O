# Game SDK

From the packaged web assets use `window.PreviewGameSDK.emit(type, detail)` with a fixed game ID, session number and, where relevant, integer score. Signup/identity details do not belong in game events.

Events include `session:start`, `score:update`, `session:pause`, `session:resume` and `session:end`. Clients can subscribe to `preview-game-event`. A local Android wrapper can receive events via its allowlisted `gameHost` bridge. Embedded runner messages additionally validate same origin and the owning iframe before updating the active preview account.

Never grant real server coins based on a WebView event. The verified puzzle uses a server-issued board and checks the submitted moves and single-use claim in a transaction.
