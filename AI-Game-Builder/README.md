# Make Your Own Game
`assets/config.js` provides the client-side rule interpreter and bounded schema. `studio.cjs` adds an optional server-side Gemini provider. Solo and group workspaces share that generator; the backend owns permissions, revision checks, and publication.

## Compiled game source

Kiro can compile a runner design into three actual source files: `index.html`,
`style.css` and `game.js`. The optional AI provider designs a constrained JSON runner;
the compiler emits executable gameplay from trusted templates. It does not accept
or publish arbitrary model-generated JavaScript. Theme, speed, obstacle spacing,
and jump count reach the generated rendering and gameplay. MOG remains approval-gated
in the connected application; the compiler is a pure library, not an authorization layer.

To run the standalone source generator:

```sh
printf '%s\n' '{"theme":"forest","speed":200,"spawnMs":1600,"jumps":2}' > /tmp/kiro-design.json
node AI-Game-Builder/export-runner.cjs /tmp/kiro-design.json /tmp/kiro-runner
cd /tmp/kiro-runner && python3 -m http.server 8080 --bind 127.0.0.1
```

Open `http://127.0.0.1:8080/`. Serve the three files together with no third-party
dependencies. Exported runs are independent and cannot access account data, post
scores to Kiro, or award verified coins.

For app and test integrations:

- `compileRunner(config)` returns the three file names and source strings.
- `await standaloneHtml(config)` returns the same game as a self-contained HTML
  document with SHA-256 hashes for its exact inline script and stylesheet. Use only
  in a context that permits those hashes, e.g. as a separate document response.
- For inline artifact previews, load the generated document in an iframe sandboxed
  with `allow-scripts` only. Do not add `allow-same-origin` or network permissions.
- Run `node --test tests/runner-source.cjs` to verify bounded output, gameplay, and CSP.
