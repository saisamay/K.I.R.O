# Kiro design system

Kiro uses a dark violet canvas, soft lilac actions, and screenshots from its own game engines. The same canvas color is used by the Compose window and the hosted WebView.

| Token | Value | Use |
| --- | --- | --- |
| Canvas | `#14131b` | App and player backgrounds |
| Surface | `#201e29` | Fields, navigation, and sheets |
| Raised | `#2d2939` | Secondary controls and message bubbles |
| Divider | `#383345` | Group separators and control outlines |
| Primary text | `#faf8ff` | Headlines and control labels |
| Secondary text | `#b9b2c6` | Descriptions and timestamps |
| Accent | `#c4b1ff` | Primary actions and selection |
| Accent text | `#211436` | Text on primary actions |
| Destructive | `#ff9aab` | Sign-out and remove-photo actions |

System sans-serif avoids font downloads and uses Android’s system text rendering in the WebView. Titles use tighter letter spacing and roughly 24–30 px. Body and control text use the shared 15 px base.

- Navigation orders Home, Game Scroll, Chats, Discover, and Profile. The WebView owns the pill and tab restoration. Android supplies safe system insets, keyboard resizing, and back handling. The pill disappears in threads, settings, profile editing, saved games, and AI Studio. The game layer covers the app shell.
- Shared outline SVG icons use a 24-unit coordinate space at 22 px. Icon-only controls have explicit accessible names.
- Common controls target 48 CSS px. Dense grid actions use 44 px height for a compact three-column layout. Focus uses a visible lilac outline and respects reduced-motion preferences.
- Content uses an 18 px gutter, 12 px at narrow widths and 26 px on tablets. The primary shell caps at 760 px. Discover uses 3 px gaps and 3:4 portrait tiles. Game engines remain independent of catalogue artwork.
- Dialogs use a dimmed backdrop, an explicit close button, and a drag handle. Photo editing supports touch drag and pinch as well as a keyboard-accessible zoom slider. The thread composer remains at the bottom of a flex layout.
- Use CSS tokens in `kiro-ui.css` and shared controls in `kiro-ui.js` and `scroll.js`. Legacy styles still support the underlying engine controls, studio features, and email flows.
