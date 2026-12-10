# Kiro communication acceptance

## Defect and correction

On the owner’s two Kiro screenshots, the incoming actions and outgoing label occupied a clipped strip over the conversation header. The old controller rendered every call in the same fixed-position panel, anchored at the top of the WebView, with a viewport-relative height limit and independently scrolling contents. The conversation remained active underneath. The exact pixel height on those two phones was not reproduced.

The previous media path also required a separate **Join call** action after acceptance, so an accepted call could wait without ever requesting the microphone. That action lived inside the clipped panel. Before that version, SDK and signaling failures could also occur before capture. The replacement opens a dedicated call surface, makes the conversation inert while expanded, and begins microphone acquisition when the existing authenticated call reaches acceptance. Camera access follows a separate, explicit video control. Android’s trusted WebView origin and resource checks remain in force. Android shows its runtime prompt when the permission is missing and uses the existing grant otherwise. Sanitized Android diagnostics identify the request and its result.

## Call architecture

- One controller owns the foreground call and LiveKit room across chats, navigation, and official games. Initiating and contacting use the original idempotent start operation. Ringing begins when the recipient’s app receives the call. Accepting and reconnecting remain distinct from connected media.
- Both sides acquire a microphone, obtain a scoped token, connect, and publish. The UI starts its timer after local publication and a remote track subscription. A server check confirms both active accounts have published microphones before writing `connectedAt` for durable duration.
- Start and terminal records create transactionally idempotent chat events. Inbox summaries include call outcomes and a call-back action. A call event behind an expanded call screen stays unread until the conversation is actually shown. No media content is stored.
- The video surface preserves remote video aspect ratio and layers a local preview above it. The Android audio bridge selects the communication speaker or earpiece when present, otherwise returns to the default route. Ending restores the previous audio mode and route preference.
- Minimizing only changes presentation. Closing an official game or expanding its call does not recreate the room. Audio calls retain audio-only token grants. Video starts as a separate, explicitly selected call. The separate generated-game process still receives no authenticated communication bridge.

## Reference comparison

The first two supplied images are defect evidence. The six experience references informed these Kiro screens. The captures use test identities and synthetic cameras.

| Reference | Kiro capture |
| --- | --- |
| 1. Clipped incoming actions | [Dedicated incoming screen](screenshots/calls/incoming.png) |
| 2. Outgoing text strip | [Contacting](screenshots/calls/contacting.png) and [ringing](screenshots/calls/ringing.png) |
| 3. Call ended | [Ended](screenshots/calls/ended.png) |
| 4. Outgoing voice call | [Connected voice controls](screenshots/calls/connected-voice.png) |
| 5. Video call | [Remote video and local preview](screenshots/calls/connected-video.png) |
| 6. Missed-call inbox | [Missed entry and call-back](screenshots/calls/missed-inbox.png) |
| 7. Conversation call history | [Server-generated chat entries](screenshots/calls/conversation-history.png) |
| 8. No one joined | [Unanswered](screenshots/calls/unanswered.png) |

Additional captures cover [permission denial and retry](screenshots/calls/permission-denied.png), [decline](screenshots/calls/declined.png), [recipient missed state](screenshots/calls/missed.png), [the minimized call](screenshots/calls/minimized.png), and [minimized calling during an official game](screenshots/calls/minimized-game.png).

## Verification and reproducibility

- Chrome 157 originally blocked local signaling because Playwright fulfilled the top-level document instead of delivering it over loopback HTTP. The corrected fixture serves that document directly over loopback. App policy remains unchanged. The same two clients then connected to LiveKit Server 1.14.0 with the pinned LiveKit JS client. Both received RTP audio packets and decoded audio samples. Both rendered remote and local synthetic video. The test exercises permission denial before token issuance, retry, mute, camera off, teardown, unanswered and declined states, call-back, inbox read state, and preserving a game while minimizing and expanding. The incoming layout is checked at 320, 360, 390, 412, and 480 CSS pixels.
- The Android 16 emulator ran the debug APK's trusted WebView bridge. `dumpsys audio` showed `MODE_NORMAL` with no override, then `MODE_IN_COMMUNICATION` with the speaker both selected and active. Turning the speaker off released the override. Ending restored `MODE_NORMAL` and the original route preference. The emulator only exposes a speaker, so earpiece playback and physical acoustic behavior require a phone.
- Backend and web regression tests verify the call authorization boundary, event idempotency and read state, and provider evidence required for duration. Database/schema regression tests and the prior redesign smoke test also run independently.

Run `tests/calling-browser.cjs` with a local LiveKit dev server on port 7880, the pinned SDK in `Backend/public`, and Playwright available. For Android routing, install and launch the staging debug APK on a disposable emulator, set `KIRO_ANDROID_DEVICE` and `KIRO_ANDROID_STAGING_ORIGIN`, and run `node tests/android-call-audio-route.cjs`.

## Physical acceptance and limits

1. Install the same signed staging APK on two phones. Sign in to two verified accounts that are accepted friends. Keep Kiro visible and disconnect Bluetooth and wired audio.
2. Start a voice call, accept on the second phone, and grant any missing microphone permission. Speak and repeat a different phrase in each direction. Check mute and unmute, then verify each phone’s loudspeaker and earpiece by listening while the other phone speaks.
3. Start a video call. Enable both cameras after accepting and verify live motion from either phone. Switch cameras, disable video, and check that audio continues. Try denial and retry with a fresh permission state.
4. Minimize the call, send a message, open an official game, and expand the call. Verify game progress survives. End the call and check both phones release media. Repeat an unanswered call and verify the inbox and conversation records.

Voice and video transport passed in the local two-browser environment with synthetic sources. Physical Android microphones, audible speaker/earpiece switching, camera switching, and two-phone call acceptance remain open. Background/lock-screen ringing and isolated MOG call overlays remain pending. Background incoming calls require Android Firebase Messaging registration, authenticated device-token storage, and the narrow FCM send permission for the staging backend identity. Continuing media in the background would additionally require the appropriate Android foreground-service types and a separate device acceptance pass.
