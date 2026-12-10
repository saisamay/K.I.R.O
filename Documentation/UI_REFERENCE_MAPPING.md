# Kiro interface reference mapping

The JPEG filenames below identify the supplied interaction references. Kiro uses its own visual identity, icons and game content.

| Reference | Kiro screen | Existing and updated source | Adaptation | Browser evidence |
| --- | --- | --- | --- | --- |
| discover page.jpeg | Discover | `scroll.js`, `scroll.css` → shared UI and `scroll.js` | Search and bookmark above a three-column game catalogue. | [Capture](screenshots/discover.png) |
| edit profile.jpeg | Edit profile | `scroll.js` → dedicated profile panel | Circular avatar and labeled fields for existing profile inputs. | [Capture](screenshots/edit-profile.png) |
| game creation.jpeg | Create | `scroll.js` → shared sheet | AI Studio, projects, refinement and publishing. | [Capture](screenshots/create.png) |
| instagram chat.jpeg | Chats | `scroll.js`, `direct-messages.cjs` | Accepted friends, recent threads and requests. | [Capture](screenshots/chats.png) |
| instagram in chat.jpeg | Conversation | `scroll.js`, `direct-messages.cjs` | Game cards, call actions and pinned composer. | [Capture](screenshots/conversation.png) |
| profile.jpeg | Published games | `scroll.js`, `scroll.css` | Three game columns, empty state and Create action. | [Capture](screenshots/profile.png) |
| profile page.jpeg | Profile | `scroll.js`, `profiles.cjs` | Real relationship counts, published games and player discovery. | [Capture](screenshots/profile.png) |
| profile picture.jpeg | Profile photo | `scroll.js`, `MainActivity.kt` | Android photo picker and avatar removal. | [Capture](screenshots/profile-picture.png) |
| profile picture circle edit.jpeg | Crop photo | `scroll.js` → crop panel | Adjustable circular crop used for the uploaded avatar. | [Capture](screenshots/crop-photo.png) |
| settings.jpeg | Settings | `scroll.js` → Settings panel | Search and grouped account actions. | [Capture](screenshots/settings.png) |
| settings 2.jpeg | Settings | `scroll.js` → Settings panel | Kiro-specific activity and communication links. | [Capture](screenshots/settings.png) |
| settings 3.jpeg | Settings | `scroll.js` → Settings panel | Kiro information and sign out. | [Capture](screenshots/settings.png) |

Authentication, studio, wallet, sharing, Game Scroll, Home, call and player controls derive from the shared Kiro design system.

The screenshots are actual 390 px browser renders using controlled test accounts and API fixtures. The Discover tiles use screenshots captured from the running bundled Kiro games. The three Settings images refer to one searchable Kiro screen. The captures show browser acceptance. Native permission dialogs and system photo capture still need device evidence.

Derived design captures include [Home](screenshots/home.png), [Game Scroll](screenshots/game-scroll.png), and [game sharing](screenshots/share.png), [outgoing ringing](screenshots/call-ringing.png), and [chat during a game](screenshots/game-chat.png).
