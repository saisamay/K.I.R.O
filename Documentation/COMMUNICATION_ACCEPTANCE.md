# Kiro communication acceptance

## Root cause and implementation

The original client retrieved a room token and attempted signaling before requesting microphone capture. An upstream error at either step could leave the device without a microphone prompt. The exact failure on the owner’s Android build was not reproduced. Older APKs also require the capability handshake to enable WebView media access.

The current build checks call eligibility through the authenticated, verified-friend API. The recipient accepts before joining. Join requests microphone access, then loads the bundled LiveKit SDK, fetches authorized room credentials, connects, and publishes the acquired track. Camera acquisition waits for an explicit Camera on action for a video call. The WebView and Android shell validate permissions against the trusted hosting origin and page. Failed, cancelled, and disconnected sessions clean up captured media. Connection status updates from room and subscription events. Native speaker routing is available in the updated shell.

The backend exposes bounded per-conversation call history after validating both accounts, friendship, and membership. History shows expired rings as missed. The native photo picker and camera capture use separate Android activity result contracts. The camera action only requests permission after explicit selection.

## Evidence

- Automated checks verify permission denial before SDK or network access, the permission-to-token order, and capture cleanup after a connection failure.
- The browser suite checks chat, retry operation IDs, trusted catalogue cards, and multi-recipient sharing against controlled API fixtures.
- The staging build verifies LiveKit room service credentials with its read-only configuration check. Room service status does not verify microphone or camera transmission.
- The Android APK compiles. No physical Android device was attached. Host emulator acceleration was unavailable.

## Two-device acceptance

1. Install builds from the same signing release on two Android devices and sign into two verified accounts. Confirm that the accounts are accepted friends. Open the Chats tab on both devices.
2. Start a voice call, accept on the second device, and select Join on both. On a fresh install, confirm that microphone permission appears and camera permission does not. Deny the microphone once, verify the explanation, grant it from settings, and retry.
3. Speak in both directions. Confirm the remote audio is intelligible, mute and unmute, toggle the speaker, and check that hang-up releases the microphone on both devices.
4. Start a video call. Turn the camera on deliberately on each device, verify permission and both remote video feeds, switch cameras, and turn video off. Check that voice continues.
5. While connected, minimize the call and start an official game. Open chat, send a message, close the overlay, and confirm the game still has its progress. Expand the call and return to the original conversation.
6. Repeat after briefly dropping network connectivity. Confirm reconnect or a visible failure, then try reject, cancel, and ring expiry. Open a thread’s call history by tapping the friend’s name.
7. Verify that profile photo capture asks for camera access only after Take photo and presents the crop screen before upload.

## Remaining work

Calls are foreground-only. Background ringing, foreground-service call management, system picture-in-picture, and simultaneous messaging or calls in the isolated generated-game player still need implementation and device acceptance. The existing generated-game process remains isolated. Real two-way Android media, speaker routing, camera switching, and camera/photo picker behavior require physical confirmation.
