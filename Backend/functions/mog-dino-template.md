# Vetted creator template: Dino fixed tick (dormant)

`createDinoCreatorTemplate().build(identity, declaration)` is the first playable
concrete compiler for the dormant creator registration contract. It pins the
shipped `dino-run.html` and server `dino-fixed-runtime.cjs` to their reviewed
SHA-256 digests. It checks that the fixed simulation in both files is identical.
Changing or omitting either released artifact fails closed; an upgraded template
must be deliberately released under a new trusted version.

The declaration uses the generic data-only schema. Select
`rulesetId: "dino-run-starter"`, `rulesetVersion: "v1"`, and the single
`district` preset. The creator controls text, an opaque sky color, an
8×8 pixel sprite and palette, and the level name/instructions. The mechanics,
scoring, obstacles, and seed interpretation are the shipped fixed rules.
The derived HTML uses the same touch controls and responsive board as the
reviewed release. Text is escaped and gameplay sees only bounded pixel data.
There is no input for script, custom layout markup, URL, arbitrary rules or score.

## Seam for MOG publish

1. In a verified, authorized MOG version transaction, call `build` with
   the server-derived owner/project/game/version identity and proposed declaration.
2. Persist the normalized registration, exact derived HTML/digest, template ID,
   and server runtime digest together. **The registration source hash pins the
   original trusted Dino release; the artifact source hash hashes the resulting
   exact HTML.** Verify both roles, plus the version binding, when reopening.
3. The present artifact is an isolated **practice** preview. It uses the same
   deterministic simulation and has the starter challenge/proof message bridge
   removed. Do not expose a wallet route or reuse the starter's first-party flag
   to activate it. Do not represent its points as verified.
4. For verified eligibility, add a separately reviewed creator host/replay
   adapter binding the active owner/game/version, derived artifact digest,
   normalized registration hash, approved source and replay runtime. Add
   authorized challenge seeds/replay validation, route and device tests, and
   revocation/version checks before enabling it. Only then can successful
   verified results enter the common 500-point carry bank.

No existing MOG publish route, arbitrary generated HTML, active starter,
or wallet behavior changes when this compiler is present.

## Tests

`node --test Backend/functions/mog-dino-template.test.cjs` verifies determinism,
trusted source pinning, rejection of code or score injection, and byte parity
with the server's fixed simulation. `node tests/mog-dino-template-browser.cjs`
tests the actual generated artifact in an opaque-origin browser iframe with
phone and short-landscape viewports; a no-input run must match server replay.
