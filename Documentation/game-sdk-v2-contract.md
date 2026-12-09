# Kiro Game SDK v2 contract

Version: **2.0.0**  
File: `Game-SDK/assets/sdk.js`  
Status: backward compatible with SDK v1; additive only.

## Compatibility guarantees

- Existing v1 calls keep working: `init`, `session`, `emit`, `saveProgress`, `loadProgress`.
- The global remains `window.PreviewGameSDK`.
- Existing event names remain valid: `session:init`, `session:start`, `session:complete`,
  `session:end`, `session:pause`, `session:resume`, `session:exit`, `score:update`,
  `level:complete`, `level:start`, `achievement:earned`, `reward:eligible`, `error`.
- No Firebase credential, ID token, email, display name or server key is ever passed to
  the SDK or included in an event.
- Client events are **telemetry and preview state only**. A client score or completion
  event is never proof that a reward was earned.

## Public API

| Member | Input | Result | Notes |
| --- | --- | --- | --- |
| `version` | — | `"2.0.0"` | Read-only string. |
| `capabilities` | — | frozen array | Includes `session`, `events`, `progress`, `state`, `error-report`, `local-preview-progress`. |
| `init({gameId, session, player})` | bounded IDs / optional player scope | session object or `null` | `gameId` and `session` must match `[a-z0-9_:-]{1,128}` (case-insensitive). `player` is used **only** to scope localStorage keys; pass a UID or omit it. |
| `session()` | — | `{gameId, session, signedIn, sdkVersion}` or `null` | Never includes the player value itself. |
| `emit(type, detail)` | allowlisted event + object | `true` / `false` | Serialised to `preview-game-event` and `gameHost.postMessage`. Oversized details are truncated to `{gameId, session, type, truncated:true}`. |
| `saveProgress({score, level})` | safe integers | `true` / `false` | `score` 0…1,000,000; `level` 0…10,000. |
| `loadProgress()` | — | `{score, level}` or `null` | Bounded local read. |
| `saveState(object)` | object | `true` / `false` | Bounded to 16 KiB after JSON serialisation. |
| `loadState()` | — | object or `null` | Returns the stored state envelope. |
| `clearState()` | — | `true` / `false` | Removes only the current game/player state key. |
| `reportError({message, code, recoverable})` | bounded strings / bool | `true` / `false` | Emits `error`; message is capped at 180 characters, code at 40. |

### Storage keys

- Progress: `kiro:sdk:progress:<player|preview>:<gameId>`
- State: `kiro:sdk:state:<player|preview>:<gameId>`

`preview` is used when no valid player scope is supplied. Keys are never shared across
games. Storage failures are swallowed and reported as `false`, never thrown into a game.

## Event payloads

Every accepted event is serialised as:

```json
{
  "type": "score:update",
  "gameId": "sudoku",
  "session": "7",
  "score": 120
}
```

`gameId` and `session` are always added by the SDK; the caller cannot override them.
The JSON body is posted to the Android host through `window.gameHost.postMessage` and
also dispatched as a DOM `CustomEvent("preview-game-event", {detail})` for browser
tooling.

### Security handling in the Android host

`MainActivity` only reads `shell:route`, `session:end` (log only) and `share:game`
from the main frame. It never credits coins from a WebView event. Backend validators
must be added before any v2 result can become a reward claim.

## Console lifecycle contract

`Games/assets/console/console.js` owns the state machine:

```text
idle → loading → ready → playing → paused → playing → completed | failed → results
                                                  ↕
                                              restart / exit
```

- `ready` is represented by the intro/difficulty screen; `Start` or `Continue` moves to
  `loading`, then `playing`.
- `session:start` is emitted once per console instance.
- `session:pause` / `session:resume` follow visibility changes and the Pause control.
- `session:end` and `session:complete` are emitted exactly once. `session:complete`
  includes `verified:false`; `reward:eligible` also includes `verified:false`.
- `restart` and `nextLevel` reset console score/timer state and keep the engine alive
  where the engine supports another round. `nextLevel` marks the engine active again,
  because `complete()` pauses it before showing results.
- A completed save is stored with `finished: true`. It keeps the best score but is
  never offered as a Continue state; the next launch starts a fresh round.
- `destroy` pauses, persists, cancels timers/listeners, stops loops and audio, removes
  the DOM and clears the engine reference.

## Engine contract

Engines register with:

```js
KiroEngines.register('game-id', {
  title,
  howTo,
  difficulties: [{ id, label }],
  create(ctx) {
    return {
      start(), pause(), resume(), reset(), nextLevel(),
      serialize(), destroy()
    };
  }
});
```

`ctx` exposes:

- `root` — stage element owned by the console.
- `game`, `difficulty`, `saved` — immutable metadata / restored inner state.
- `rng(seed)` — deterministic PRNG helper from `KiroShared`.
- `setScore(value)`, `addScore(value)`, `setLevel(value)`, `setTimer(seconds|null)`.
- `setStatus(text, ms)`, `finish(result)`, `fail(detail)`, `save()`.
- `score`, `level` getters, `sfx` (WebAudio), `shared` utilities.

`serialize()` must return JSON-safe, bounded state. `destroy()` must release every
timer, animation frame, interval, audio node, DOM listener and injected overlay created
by the engine. All engines in this catalogue may be destroyed at any point, including
during the loading delay or a paused round.

## Verification policy

`catalog-v2.js` records the verification strategy that a future server validator must
implement (`replay`, `seeded-replay`, `server-puzzle`, `server-questions`, `server-scene`,
`none`). Until that validator and its allowlist exist:

- Results are shown as **unverified preview results**.
- No online coins, leaderboard placement or reward ledger entry is awarded.
- The local best score is a device convenience, not an economy balance.

## Tests

The focused contract/logic suite is:

```bash
node tests/game-catalog-v2-rules.cjs
```

It loads the SDK in a VM with a localStorage shim and verifies version, capabilities,
state round-trip, progress bounds, unknown-event rejection and absence of credential
fields in the session payload.

A separate headless DOM-lifecycle smoke test builds all 15 engines and exercises
`create → start → pause → serialize → resume → nextLevel → restart → destroy`
through the console:

```bash
node tests/game-catalog-v2-dom-smoke.cjs
```

It uses a minimal DOM shim (not a browser) and verifies the console emits
`session:start`, `session:pause` and `session:resume`, writes a versioned v2 state,
and returns to `idle` after `destroy()`. It also checks that a completed save is
stored with `finished: true` and is not offered as a Continue state on the next
launch.
