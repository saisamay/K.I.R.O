# Game and Profile recheck

Reported against protected Android preview 6771ed8. Scope: all bundled games,
both reviewed starters, the shared player around creator games, Home, Profile,
and game score/coin reporting. No production, billing, or IAM changes.

| Report | Finding / acceptance gate |
|---|---|
| Purple, non-full-width games | Reproduced on the physical Samsung across all 15 built-ins (395px gameplay stage in a 411px WebView, purple stage CSS). Use black shared chrome and edge-to-edge playable stage. Keep hardware cutout safety, a visible Back action and the individual game's own artwork. The trusted shell requests immersion on entry as well as during play. |
| Older Dino / Snakes & Ladders | The new reviewed editions used to be under the Create sheet; old authored publications were still being shown separately. The reviewed editions are also searchable in Discover. Public creator content is not silently overwritten. Both reviewed editions use the shared entry; only verified rounds can change the wallet. |
| Game look and Figma | Design board 5:81 supplies black chrome and blue primary controls. Snakes & Ladders has a board illustration at 21:712. No dedicated Dino gameplay frame or individual Followers/Following list frame was found on the linked board. Do not call these exact Figma matches. |
| Draft actions | Remove the persistent tile menu and the global saved-to-drafts message. Owner uses long-press (or Shift+F10/Menu with a keyboard), with an explicit confirmation on deleting a draft. |
| Home story/save controls | Remove both from Home, including the Home card bookmark. No change to Discover or Game Scroll saving or to existing saved games. |
| Followers and Following | Uses the existing Figma Profile typography and page heading, without claiming a dedicated list design. Verify back navigation, paging, retry and empty states. |
| Gameplay activity | Match Figma 21:2097 (Game activity), with local results labeled separately from verified earnings. Do not display sample milestones. |
| Points and coins | Actual protected staging on Samsung, released baseline: two completed Multiplication Master rounds each recorded 286 points. First: 0 coins, 286 carried. Second: 1 coin, 72 carried. Wallet shows the persisted points bank from its existing data read; no extra Firestore queries. |

QA evidence levels: launch/layout, actual first input, completed game, verified
receipt, and persisted wallet are separate. The Samsung baseline opened all 15
and checked availability of verified play. The browser touchscreen baseline
also exercised first input for all 15 at normal portrait, short portrait and
landscape. A terminal phone check for Multiplication Master does not constitute
terminal phone reward verification of every title or of arbitrary creator games.

### Signed-in Samsung follow-up

The actual hosting path appended the same 163 bytes to each of the two served HTML
templates. The verified player correctly rejected both modified responses.
Fingerprint the raw source as inert text to eliminate hosting changes without
loosening the exact source hash, script CSP or reward verification. CI exercises
the text transport and checks byte-for-byte equivalence to the reviewed originals.
