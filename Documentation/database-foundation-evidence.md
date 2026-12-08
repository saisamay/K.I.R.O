# Database foundation — deployment evidence

Owner-provided Cloud Shell output confirms initialization of 40 create-only documents and 15 composite indexes in kiro-db28d. Final read-only inventory: 37 logical entities, 15 catalog games, 40 matching foundation documents, zero missing foundation documents, zero conflicts, 15 READY indexes, zero missing/building indexes. Original 8 schema tests passed on owner's Cloud Shell.

Authentication data was not overwritten by initializer. Sampled existing roots: creatorApplications, requestBudgets, uniqueEmails, uniqueUsernames, users; new gameCategories, games and schemaMetadata.

Final gate: run Backend/database/integrity.py --project=kiro-db28d. This compares live deployed rules source to the repository and checks identity reservations in both directions, profile shape, nonnegative integer coin balances and creator references at a common read timestamp. It never writes or prints identities. It is bounded to 1000 documents per audited collection. A mismatch blocks acceptance; do not repair automatically.

Scope: database foundation only. Firebase Auth account reconciliation, complete ledger reconciliation, per-feature runtime authorization, transactions and backend/frontend coverage of all 37 entities are not established by this audit and remain integration milestones.

## Owner-verified security policy and legacy cleanup (2026-12-08)
The owner retrieved the live default-database ruleset through the Firebase Rules API. Both deployed and repository source use rules_version 2 and a single recursive document match with allow read, write: if false. The only observed differences are a blank line and a standalone explanatory comment. No rules deployment or permissions changes required. Integrity comparison now ignores standalone line comments, blank lines and leading/trailing line whitespace only; changed expressions or additional sources fail.

Owner confirmed deletion of four disposable Auth accounts and their Firestore profiles. Subsequent snapshot reports one user, one email reservation, one username reservation, and one creator identity mismatch. The creator application must be checked and resolved before closing checkpoint. Auth API reconciliation was blocked by HTTP 403; manual Auth cleanup is owner-reported, not independently verified. Final corrected audit and regression tests pending.
