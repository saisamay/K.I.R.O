# Checkpoint 02 — Firestore database foundation

Accepted 2026-12-08, based on owner-provided Cloud Shell output for Firebase project kiro-db28d.

## Acceptance evidence
- Tested code: bdd42e136113042c07c7a986fbef6fec67a6f305.
- 37 logical entities mapped to Firestore; Firestore is the permanent sole database.
- 40 matching foundation documents (9 categories, 15 games, 15 initial versions, 1 schema metadata); zero missing documents or conflicts.
- All 15 required composite indexes READY, zero missing or building.
- 14/14 Python regression tests passed in 0.049s.
- Final read-only integrity snapshot 2026-12-08T13:36:32.994182Z: 1 user, 1 email reservation, 1 username reservation, 0 creator applications; integrityIssues {}; deployedRulesMatchRepository true; writesPerformed false; passed true; exit status 0.
- Owner removed four disposable test accounts/profiles and orphaned creator application. Current profile and both uniqueness reservations passed the audit.
- Live deployed Firestore rules manually inspected: rules version 2, recursive deny-all direct client reads/writes; only blank line/comment difference from repository. No rules redeployment needed.

## Scope and limits
This checkpoint covers the live foundation and bounded identity/rules audit, not complete feature implementation. Firebase Auth API reconciliation returned HTTP 403; manual Auth cleanup is owner-reported, not independently verified. Nested ledger reconciliation, all runtime authorization/transactions and entity CRUD coverage, Android acceptance, backend/frontend integration, load/latency testing remain separate gates. No billing or IAM changes made in this milestone. No production merge or deployment implied.

## Next phase
Develop backend services against the version-2 Firestore manifest while preserving authentication checkpoint and existing user data. Use transactional, idempotent mutations and paginated queries; migrate legacy fields deliberately, never manufacture history. Then integrate frontend and run connected Android end-to-end verification.

Recovery point: checkpoint/database-foundation-v2 branch. It preserves source and audit evidence, not a backup of live Firestore data.
