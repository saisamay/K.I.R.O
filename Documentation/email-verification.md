# Email ownership verification

Kiro accepts an email/password registration in Firebase but only activates online features after the owner opens Firebase’s verification email. A valid email format, a successful password sign-in, and an unverified ID token do not grant access to protected Kiro endpoints. Check the server-verified `email_verified` claim, not a client field or an email address suffix. This applies to existing unverified accounts too. Firebase may retain pending registrations; Kiro does not treat them as verified users.

The app and Club allow resending, checking after returning from the mailbox, and signing out. Checking reloads the Firebase user and refreshes its ID token. No Firebase profile or saved-game write is accepted while unverified. Public catalog and health endpoints are intentionally separate. Email verification proves control of an inbox, not that the address is permanent or who the user is.

The Firebase emulator suite covers denied profile access and writes before verification, application of the test link, denial of the old token, and access with the refreshed verified token. Real verification mail delivery and Android must be checked on the deployment containing these changes, not the earlier staging build.

## Verification design

Kiro uses Firebase’s email-verification link rather than a second OTP service. Scroll and Club share the Verify your email screen; the user taps Firebase’s inbox link, then taps **I verified my email** in the app. The address is shown so the user can spot typos, and **Resend email** gives a 45-second UI cooldown. Firebase limits and the server’s verification check remain authoritative.

A branded HTML email with a **Verify your email** button is drafted at `Backend/email/verify-email.html`; it is **not** connected to the live sender. Firebase continues to send its standard verification emails. If using an approved custom sender later, generate each URL via Firebase Admin, validate its exact expected HTTPS origin and action, escape it separately for HTML text and attributes, and avoid storing or logging it. Do not use the template with a fixed URL or send from a personal mailbox.
