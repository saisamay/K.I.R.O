# Creator game verified registration (dormant)

This is a data-only compiler and persistence contract. It does not give a game
verified rewards, change MOG publishing, install a route, register a verifier,
or touch any wallet. Existing generated HTML remains practice-only. No model
output, HTML, URLs, uploaded code, score, reward flag, source hash, or identity
from the creator is accepted as authority.

## Caller contract

- Initialize `createMogVerifiedResolver(entries)` only from a server-owned
  release allowlist. Each entry contains `rulesetId`, `rulesetVersion`,
  `verifierId`, lowercase SHA-256 `sourceHash`, `trustedSource` (the
  bounded Buffer of exact trusted, pinned release bytes), and `levelPresets`.
  Load those bytes from trusted build artifacts for a vetted runtime+verifier
  release, never from a requested URL, client document, model, or user upload.
  With no entries, nothing resolves. The release process owns these keys.
- The authenticated service supplies `identity` with `ownerUid`,
  `projectId`, `gameId`, and `versionId` taken from its current validated
  version transaction, never arbitrary request fields.
- The declaration has exactly these fields: `rulesetId`, `rulesetVersion`,
  `title`, `instructions`, `art` (an opaque background, one to eight
  distinct hexadecimal palette colours, and eight 8-character rows of
  palette-index digits or transparent dots), and `levels` (one to eight
  chosen, release-approved presets, each carrying only `presetId`, `name`,
  and `instructions`). These are presentation data, not new point rules.
  Render wording as text, not markup, and sprite pixels with the trusted engine.
- Persist the returned JSON only alongside the owner/version and a server
  approval record. It contains normalized data, source hash, verifier ID,
  a binding hash tying the exact spec to the owner/game/project/version, and
  `status: "not_activated"`. The hash is integrity evidence, not a signature or
  grant. Recompile the record using the trusted current registry and compare
  bindings in the server before using it. Never copy a client-supplied record
  into the active verifier manifest.

## Future activation

Start with one vetted ruleset. Test the trusted runtime + authoritative replay
for each allowed preset, deterministic seeds, ordered actions, timestamps, input
limits and realistic completion, with parity and negative tests. Verify the
actual artifacts and exact version are bound to the active owner version and
its declaration. Do not silently substitute a different ruleset, level mapping,
or verifier version. Give every activated game the shared award policy through
existing authoritative settlement: one coin per 500 verified points, with the
remainder carried across valid rounds; never pay from a client score.

Activation must be a distinct, server-exclusive deployment step with OFF by
default, canonical version binding, and an approved source and verifier. Replaced
or revoked releases and disabled verification deny fresh reward starts. Migrate
legacy games only when the creator explicitly builds a new data-only version
for a supported trusted ruleset and it passes these checks. Preserve existing
published versions and practice play, and label unsupported arbitrary HTML
honestly. Do not block publishing or retroactively reward old games.
