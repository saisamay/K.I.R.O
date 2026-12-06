# Acceptance

| Requirement | Implementation and verification |
| --- | --- |
| Login | Real Firebase email/password in connected mode; clearly labeled device-only accounts in the bundled preview. |
| No posts/reels | Home has challenge circles and suggested games. Game Scroll uses one full-height game per vertical swipe, with playable previews on the same screen. |
| Game profiles | Own published solo/group games and a separate Saved section. Unpublished drafts remain in MOG. |
| First game, solo/group MOG | Empty profile CTA, creator application, prompt generation, refinement, playtest, submit and approval. Offline groups are local only; Firebase enforces actual group access. |
| Android / 15 titles | Kotlin/Compose + WebView Android build with the 15 shared playable titles. Browser verification is separate from device testing. |
| Rewards | Preview ledger/coins on-device; isolated Prism puzzle has a server-verified reward. Other verified rewards are not implemented. |
| Social | Cloud source implements friends, DMs, group chat, challenges, meetup RSVPs; no voice/video calls. |
| Deployment | Firebase project and live Gemini provider are not configured or claimed live. |

## Latest checks

- Android debug assembly succeeded; APK signature verified. The compiled bundle contains matching copies of all 15 app assets. This is not a physical-device or Android-runtime pass.
- Mobile browser: signup and login, wrong-password rejection, reassigned account isolation, all 15 snap cards, embedded runner, retained scroll position, first-game CTA, prompt refinement, solo/group draft review and creator profile publication.
- Automated game runs: 12 wins and end states for all three runners. Six configuration and puzzle-verifier unit tests passed.
- Local Firebase Auth/Firestore integration: signup/login and profiles, group member attribution, shared draft revisions, admin review/publication, private group access, and duplicate-safe reward claims. The browser also registered via Firebase from the new login page. The Functions handler was exercised against local emulators, not a live project.
