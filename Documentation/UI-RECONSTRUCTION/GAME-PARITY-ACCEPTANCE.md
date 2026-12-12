# Game entry and owner controls acceptance

The connected `@kiro` catalogue and creator publications now use the same Kiro How to play entry. A bundled engine and the creator's isolated HTML runtime remain deliberately separate. The isolated player keeps its recovery buttons for loading/errors only; once loaded it gives the game the safe display area instead of showing a second title, restart bar, or practice banner. Android Back closes the player. The pre-play Kiro page identifies practice/no-coin play. This change does not re-skin existing published game artwork or award new rewards.

An owner can long-press a profile tile, or use its accessible options button, for:
- **Save to draft**: hide from other users and old play links; keep the editable project.
- **Delete**: show an explicit confirmation; make the game and editable project unavailable. Never test deletion on an owner's real game.

Creator photographs remain required at publication, not while saving private work. Existing authenticated and offline practices/verified rewards remain different capabilities, not different publication templates.

## Local evidence

- Browser: all 15 `@kiro` engines received gameplay input and changed state; Water Sort restored its board, level, and move count after reload. Community Start, native dispatch, retry and return were tested with a mock native host.
- Creator flows: browser fixtures for long press, cancellation, draft/delete and required cover; 15 views checked at eight viewport sizes.
- Android: protected debug variant compiles. A physical comparison is required for this revision; older Samsung evidence does not establish the new viewport behavior.
- No production changes, live deletion or call acceptance are implied by these checks.
