# Reviewed originals as in-place creator editions

The opt-in replacement transaction takes one or two exact canonical game IDs,
expected owner usernames, expected active version IDs and reviewed edition IDs.
It validates active creator status, immutable prior version/publication and
source digest, exact bundled reviewed player bytes and approved cover assets.
If any guard fails, neither game changes. A successful transaction changes only
each canonical active-version pointer and creates a new immutable version and
audit record. It also copies the reviewed source to the owning Studio project
as its new revision so that future refinements can use the next version. Existing game IDs, title, username, shares, saves, old source and
thumbnail metadata are not rewritten or deleted.

Supported editions: `dino-run-starter` (Dino Run) and `canopy-climb` (Snakes &
Ladders). A valid attached creator cover stays in place. Only when there is
no accepted existing cover, the fallback uses `dino-run-starter.webp` or
`snakes-ladders-starter.webp`. These editions still use the original vetted
starter challenge and common point bank instead of attributing client scores
to a creator ID. Profiles, discovery, saves, shares and discussions use the
unchanged canonical game ID and original author. A standalone card is omitted
only when a matching valid replacement is actually present in the current
catalogue.

`scripts/plan-reviewed-creator-replacement.cjs` defaults to dry run and accepts
`--project demo-kiro --game-id <id> --expected-owner <username> --expected-version 1
--edition <edition>` (repeat the target flags for a two-game atomic transaction).
`--emulator-apply` permits writes only to the loopback Firestore demo emulator.
The protected staging operator must run read-only preflight before using the
exported transaction and explicitly review its target and opt-in. Do not move
a deployed pointer until the new catalog and player have passed authenticated
preview tests for both editions. No default migration or public edit route
invokes this module.

For rollback, in a separately reviewed transaction verify the current pointer,
the immutable replacement audit and the exact prior version/owner, then restore
only the original active pointer. Keep the newer private Studio revision so future refinements do not reuse a version number. Retain both immutable versions and audit
records. Public lookups serve only the active canonical version, so the old
publication is no longer public during replacement but remains available in
the creator's draft/version history.
