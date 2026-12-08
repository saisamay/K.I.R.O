# Database foundation — deployment evidence

Owner-provided Cloud Shell output confirms initialization of 40 create-only documents and 15 composite indexes in kiro-db28d. Final read-only inventory: 37 logical entities, 15 catalog games, 40 matching foundation documents, zero missing foundation documents, zero conflicts, 15 READY indexes, zero missing/building indexes. Original 8 schema tests passed on owner's Cloud Shell.

Authentication data was not overwritten by initializer. Sampled existing roots: creatorApplications, requestBudgets, uniqueEmails, uniqueUsernames, users; new gameCategories, games and schemaMetadata.

Final gate: run Backend/database/integrity.py --project=kiro-db28d. This compares live deployed rules source to the repository and checks identity reservations in both directions, profile shape, nonnegative integer coin balances and creator references at a common read timestamp. It never writes or prints identities. It is bounded to 1000 documents per audited collection. A mismatch blocks acceptance; do not repair automatically.

Scope: database foundation only. Firebase Auth account reconciliation, complete ledger reconciliation, per-feature runtime authorization, transactions and backend/frontend coverage of all 37 entities are not established by this audit and remain integration milestones.
