# Kiro public release gate

The public Android app must use a stable HTTPS production backend, separate
production data and credentials, and the owner-controlled release signing key.
The Vercel preview is not a production backend: its route entry and cloud
identity both deliberately accept only the preview environment. Never make the
staging project, test accounts, or private creator games publicly accessible to
get a release out.

## Backend acceptance before distribution

- Choose a hosting/billing path explicitly. For the Firebase path, provision a
  separate production project, Mumbai Firestore and the intended Auth providers.
  Use a dedicated runtime identity and production-managed secrets. Keep client
  Firestore access denied; define indexes in the new project.
- Verify liveness and database readiness independently. Test signup and verified
  sign-in, save and reopen, all launch paths, and verified rewards. The current
  verified-rewards factory enables only its loopback emulator or pinned Vercel
  preview pilot: production eligibility must be explicit and tested, not inferred
  from a healthy endpoint. MOG provider timeouts and retry budget must fit the
  production function deadline.
- Check cold and warm sign-in and Play-to-control latency on physical Android,
  Firestore read/write consumption under bounded load, and budget/rate limits.
  Keep production status distinct from checks on private preview or mocks.
- Before Play distribution with public creation or messaging, provide the
  applicable Play user-generated-content safeguards, including policies,
  reporting, blocking, and moderation. Check account deletion and privacy
  disclosures for the intended distribution channel. Keep unready features
  unavailable to public users rather than treating staging approval as rollout.

## Android packaging

Inject the owner-managed KIRO_RELEASE_KEYSTORE, KIRO_RELEASE_STORE_PASSWORD,
KIRO_RELEASE_KEY_ALIAS and KIRO_RELEASE_KEY_PASSWORD in an approved signing
environment. Never commit the keystore or send passwords in chat. Use one stable
key for the release update lineage; the QA debug key is not a substitute.

```sh
./gradlew :app:assembleRelease -PkiroPublicRelease=true \
  -PkiroRequireFirebase=true -PkiroClubUrl="$KIRO_PRODUCTION_HTTPS_ORIGIN"
```

Verify the APK certificate and hash, then install it cleanly on physical Android
without a staging link. For Google Play, produce the equivalent signed
`:app:bundleRelease` and use Play App Signing. Never label the unsigned release
smoke-test output or a signed private QA build as the public APK.

## Selected route: Spark + Vercel (noncommercial beta)

Keep Firebase Spark and the same Vercel API implementation in Mumbai. Do not
reuse or expose either existing test deployment. Provision a separate Spark
project for public Auth and Firestore (create the database in Mumbai), a
separate Vercel project for public traffic, and a separate keyless runtime
identity. For Vercel Hobby, remain within its personal/noncommercial eligibility
and quotas; do not enable a paid plan or attach Cloud Billing as a workaround.

Set the production build's `FIREBASE_WEB_CONFIG` and `KIRO_FIREBASE_PROJECT`
to the new Firebase web app. Set the `KIRO_PUBLIC_*` runtime values only in the
new Vercel project's Production environment; `KIRO_PRIVATE_VERCEL_PROJECT`
and `KIRO_STAGING_FIREBASE_PROJECT` identify the forbidden staging resources.
The Google provider must require the exact Vercel issuer and audience, owner
and project IDs, and `assertion.environment == 'production'`. Grant only the
required Firestore data and Auth lookup permissions to the new runtime service
account. Do not widen staging's preview-only provider or use a service-account
key. Deploy initially with access protection, seed canonical catalog records
without copying staging users, and remove protection only after acceptance.
