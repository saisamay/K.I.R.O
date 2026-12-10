# Kiro backend: security and capacity

**Deployment:** The Kiro development project has a private default Firestore database in Mumbai (asia-south1) and Email/Password enabled. Firebase Hosting and Cloud Functions are not deployed. The signed 0.2.2 APK is an offline preview and does not use a live Firebase project. Firebase Authentication, Firestore rules and workflows are exercised with the local emulators. Full deployment still needs authorized CLI access and user-approved billing for Functions; neither is implied by console access or database provisioning. See [deployment](firebase-deployment.md).

## Request and data controls

| Control | What the code does |
| --- | --- |
| Request boundary | Canonical route allowlist, JSON content type, 16 KB application body cap, bounded fields and array sizes. Reject unknown fields. Never log a password, token, request body, or upstream error message. |
| Identity and authorization | Verify Firebase ID tokens before touching private Firestore data; admin routes require the admin claim and revocation check. Use friendship, workspace membership and owner checks in the API. Firestore rules deny direct client reads/writes. |
| Private data | Private responses are not cached. Profile, workspace and friend data are projected to the fields the UI uses. Hosted assets block third-party framing, unsafe content sniffing, location, camera and microphone. Android disallows mixed content and rejects certificate errors. |
| API secrets | The web build accepts only documented public Firebase Web SDK fields. Firebase's Web API key is a project identifier, not proof of authorization. Gemini credentials, service accounts and deploy tokens must stay server-side and out of the APK, Hosting output and Git. No live Gemini credentials were configured. |
| Coins and game source | Multiplication Master questions and answers are verified server-side; claims and ledger updates are transactionally deduplicated. Prism levels are playable but no longer award online coins. Other games do not award verified coins. MOG generation is an administrator pilot; reviewed source is stored separately and delivered only to the isolated Android player, never executed in the authenticated shell. |
| Dependencies | Updated Functions SDK and Admin SDK. The web bundle now uses only Firebase App and Auth packages, not the unused Firestore client. Both npm lockfile audits reported zero known advisories at this revision. The reviewed Git history's text blobs had no matches for the selected private-key and common token patterns. Neither check is a comprehensive security guarantee. |

## Capacity and abuse handling

- Functions: Mumbai (asia-south1), colocated with Firestore; maximum 4 instances, up to 20 concurrent requests per instance, 30-second request timeout. The nominal cap of 80 simultaneous handlers is not a throughput result. It constrains cost/concurrency but can cause queueing and shedding under load.
- Private requests: Firestore-backed budgets are shared by instances and separated per authenticated account: 90 reads, 20 account summaries, 50 mutations, and 12 draft requests per minute. A rejected call returns HTTP 429 with Retry-After. This adds a counter transaction per accepted request and cannot stop traffic before token verification or protect against coordinated account creation.
- Reads: Query limits cap each response. The public catalog is coalesced and cached for 30 seconds. Club resolves friend display names with a batched read instead of a per-friend request loop.
- Before external rollout: verify monitoring for latency, 429s, 5xx, Firestore reads/writes and quota activity; configure budget alerts and request-budget document TTL; run a staged load test in the dedicated project and tune from evidence. App Check or front-door abuse protection must be configured and tested with the connected clients before enforcement. Current settings are not a denial-of-service guarantee.
- Before claiming submission readiness: run real Firebase email login and reset, membership/role and reward checks, plus playback and Back behavior on the connected Android APK. Review resource retention and user deletion, and use release signing for distribution beyond the test APK.
