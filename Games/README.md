# Games

`assets/catalog.js` declares 15 launch titles in seven mechanics (runner, memory, sequence, reaction, catch, timing, puzzle). `assets/runner.js` runs the portrait runner; `assets/games.js` contains the other reusable engines. Browser, Android and Firebase hosting package these same source files.

Add a catalog title with a stable ID, original art, concise instructions and supported rules. For a new mechanic, implement positive and losing end states, scoring, mobile controls, pause/resume and restart, then run browser playtests. Mark server rewards verified only when the server independently checks a replay or answer. Some launch titles are variations of the same mechanics, not unrelated engines.
