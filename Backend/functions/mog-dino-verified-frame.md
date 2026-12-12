# Creator Dino verified iframe and private verifier seam

The previous `createDinoCreatorTemplate().build(identity, declaration)` remains
the no-bridge fixed-tick practice preview. The reviewed
`createVerifiedDinoCreatorFrame().build(identity, declaration)` builds a distinct
artifact with the exact same rules and a private host/replay handshake. This
module and its adapter install no route and never write the wallet.

## Persist on server-reviewed publish

1. Derive the owner/project/game/version identity in the MOG transaction.
   Validate the typed declaration and compile the approved publication source.
2. Store the exact `candidate.artifact.html` as `mogPublications.sourceHtml`.
   Preserve existing `hash(html)` catalogue bookkeeping in publication
   `sourceHash` and canonical `config.sourceHash`. The raw UTF-8 HTML SHA-256
   additionally lives in `creatorDino.artifactSourceHash`; it is what Scroll
   checks before embedding, not the old JSON-array hash.
3. On the immutable canonical game version store
   `creatorDino:{...creatorDinoVersionMetadata(candidate),approval:'server-approved-v1'}`
   only when an explicitly approved server process has vetted that exact build.
   Never permit the client or model to supply this marker or binding. The
   metadata helper is projection only and does not grant approval.
4. Leave the adapter disabled by default. If separately enabled inside the
   authenticated service, call `createMogDinoVerifierAdapter(db,{enabled:true})`
   and use `issue(uid,gameId)` / `verify(uid,gameId,sessionId,proof)`. The
   adapter resolves the signed-in player's round and rechecks canonical active
   version, active owner, exact published artifact, replay hash and registration
   in the same transactions. It returns verified points, not coins. Call the
   existing authoritative settlement separately only once for an approved run.

## Host transport

Use the exported `CSP_SCRIPT` as an exact hash source in the Scroll parent's
`script-src`. Inline bytes do not change with identity, visual design, labels
or stage text. Inherit the restrictive policy; iframe sandbox must contain
only `allow-scripts`. Compare raw SHA-256 over the exact canonical HTML bytes
to the authenticated challenge `sourceHash` **before** assigning `srcdoc`.
After frame load, send only:

    { type:'kiro:verified-run-config', challenge, approvedSourceHash: actual }

The challenge's `bindingHash`, game and version must match the document data;
the child checks the sender is its exact parent at its inherited base origin.
The host accepts messages only from that scoped frame with opaque origin.
The finish packet contains `{endTick,jumps}` only, never claimed points,
coins, credentials, or identity. Route results back to the frame with
`kiro:verified-run-result` from that exact host. Do not automatically retry
settlement after an ambiguous result; inspect the authoritative bank.

Do not mount arbitrary generated sources on this route. A deterministic replay
can prove the score implied by a valid trace, not that a human produced it; keep
the existing rate and reward controls and live deployment approval requirements.
