# Architecture

- The Android launcher hosts the signed-in app in a WebView. The bundled mode serves only app assets over its fixed HTTPS origin. Connected mode points to a configured Firebase Hosting origin. Profile, Game Scroll and MOG share the same account context.
- The phone-oriented web shell uses full-height snap cards and opens a game in a same-screen dialog. Closing the dialog preserves the feed offset. Non-runner engines render in the dialog; a runner uses the same-origin runner frame.
- Home is the game feed and prefers genres the user plays or likes. Discover covers search, categories, and game lists. My Games is a dedicated saved library; Profile includes created games, progress, and access to MOG. Friend challenges live under the inbox, not on Home.
- MOG sends prompts to a bounded configuration generator (theme, speed, spacing and jump count). Changes preserve other settings. An optional server-side Gemini adapter validates the provider output and falls back to deterministic rules.
- Offline mode keeps profiles, saves, scores and drafts segregated by local preview account. Hosted mode authenticates with Firebase, verifies tokens before private reads and writes, requires approved creators before generation and scopes group drafts to their accepted members.
- Draft revision checks prevent lost concurrent updates. A group snapshot gives its members profile credit when the admin approves its published game. Public catalog responses exclude owner IDs and private draft data.
- All games use the small shared SDK. Offline scores and coins demonstrate the app, not server authority. Connected Prism Slide issues three server-controlled levels directly from the feed and verifies moves before crediting online coins.
