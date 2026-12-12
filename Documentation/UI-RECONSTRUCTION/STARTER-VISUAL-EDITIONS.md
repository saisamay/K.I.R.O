# Dino Run and Canopy Climb presentation editions

- **Dino Run / Night Circuit**: original Kiro treatment. Violet/blue
  atmosphere, glass scoreboard, luminous circuit trim and clearer start/jump
  and pause surfaces. No exact Dino gameplay artwork appears in the Figma
  page metadata; this is not presented as a Figma recreation.
- **Snakes & Ladders / Canopy Expedition**: Figma board illustration
  node `21:712` is the palette reference. The rendered board uses its ink
  backplate (`#101820`), two deep-teal shades (`#2a5262` and `#203c4b`),
  and blue/coral token colors (`#1459d4`, `#ff6978`). Live play intentionally
  retains the real serpentine square labels, exactly numbered tiles and
  clearly differentiated ladders and snakes; the Figma illustration is
  not a fully numbered playable board. All paths remain in their original
  locations.

## Integration

Load `starter-visuals.js` from the same fingerprinted local asset directory
as the rest of the Kiro shell. Practice preview and verified iframe both use
`await KiroStarterVisuals.decorate(verifiedId, originalHtml)` just before
rendering. The only accepted IDs are `dino-run-starter` and `canopy-climb`,
and only the exact reviewed source bytes for each are allowed. The decorator
adds a fixed, repository-owned CSS block to the existing head and a static
decorative SVG layer/label to Dino. It has no external resources. In verified
mode compare the authentic challenge SHA against **originalHtml first**,
not the decorated string. Keep original scripts (and script hash CSP), game
mechanics, sandbox `allow-scripts`, and replay protocol unchanged. Do not
decorate any creator publication, user-supplied HTML, or mismatched bytes.

`node tests/starter-visuals-browser.cjs` tests real Chromium touch play at
320×568, 375×500, 390×844, and 844×390 for each game. Checks cover exact script
byte parity and old CSP pins, same-origin source tampering rejection,
zero network requests, responsive controls, opaque sandbox, Dino jump/pause,
and Snakes & Ladders roll/ladder/restart. This is not Android device or staging
validation. Set `KIRO_STARTER_SCREENSHOTS` to an existing output directory
to save each 390×844 rendering.
