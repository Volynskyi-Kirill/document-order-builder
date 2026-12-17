# Preparation v2 checklist
Authority: DOCUMENT_PREPARATION_V2.md. Re-read after compaction.

- [x] Inspect app, local Next guides, migrations, tests, launcher, sibling PowerShell detectors and archive tree. Older protocols sit under letter directories. TOV has two trees. Preserve delivery index separately.
- [x] Verify raw document layouts and implement safe extraction, typed provenance and cache.
- [x] Add transactional sync and additive migration, stale protection and source API.
- [x] Implement independent builder, bulk dates, validation, snapshots, revisions, encrypted drafts and history.
- [x] Exercise acceptance 1–10 on fixtures, local disposable PostgreSQL, Chromium and real read-only samples.
- [x] Reconcile gaps, document rollout and report evidence and limits. No production writes or deployment.

## Archive findings
- [x] Static antiword, WordprocessingML and Calamine readers exercised against all three archives. Adapted first-heading and context exclusions, invoice-below-header and act-reference rules. Actual TOV №9 returned 2026 year only and 2025-05-06 reference. Removed false years from electrical readings. Exclude automation backups and comments identified in early scan.
- [x] Additive migration and import tested on disposable PostgreSQL 16 Unix socket. Existing import suite passed. Shared transaction for configured roots, cached snapshot published after commit. Source API and preparation validation in place.
- [x] Cases 1–7 and 9: calendar, validation and bulk unit tests, requester/executor Chromium workflow with eight real sources, encrypted offline restore, edit, confirmation, completion, revisions and deletion. Existing delivery browser workflow passed.
- [x] Case 8: extended import test passed on a new schema, including changed DOCX, broken parse retaining last good date, saved order unchanged, rollback and alias preservation. Real scan checksum (content, mtime and paths) matched for 3,137 Word/Excel files across one pass. Verified desktop link points to unchanged cmd launcher.
- [x] Adapted detection for merged Excel headers and mislabeled DOCX. Final static scan of 1,124 Word and 808 Excel candidates produced 105 protocol packages, 213 FOP and 433 TOV entries. Missing or conflicting values remain visible.
- [x] Case 10. Typecheck, lint, npm test (including numeric Excel date and merged blank act in a two-sheet XLSX), production webpack build, test:import, test:e2e and test:preparation passed. Calendar tests passed in Pacific/Kiritimati and America/Los_Angeles. Chromium checks covered 320, 360, 390, 430, 768 and 1440 px, no input focus on opening, group change/restore, accounting-only submission, multi-package conflict and forged-source rejection.
- [x] WSL launcher script tested against a disposable checkout, with 1,932 cache hits and zero changes on follow-up dry run. Reader setup installed under ignored private/readers. Added accounting paths to ignored .env.local without touching existing database settings. Production database and saved customer index untouched. Disposable services stopped and temporary data removed.

## Evidence and limits

Real Word packages contained 777 .doc and 81 .docx protocol files. 826 had full dates, 14 were ambiguous, 15 missing and 3 year-only. FOP included 212 XLS and one invoice XLSX. TOV included 433 XLS. The TOV XLSX bank statement was correctly excluded. Final scan reported 41 protocol, 49 FOP and 318 TOV uncertain aggregate fields and zero reader failures. These counts describe the local scan, not a manual audit of every date. No fully blank act in the observed archive. Verified blank acts and separate sheets with fixtures, and blank contract placeholders on real files. Compared raw content with sibling patterns, without running Office COM. No physical phone, Windows shortcut click, production migration or deployment. Rollout in README.

## Real-world follow-up
- [x] Reproduced an accounting-only current order and mixed revision before the fix by loading an incomplete same-version encrypted edit draft. The original device event is unknown. Reconciled drafts with saved entries and required explicit removals under the server row lock.
- [x] Restored numbering, toggle selection and filter preferences. Chromium covered mixed edits, retained completion, draft recovery, intentional removal, year and organization changes, and delivery at the existing viewport sizes.
- [x] Applied the 2024 cutoff to all three roots in a disposable copy of the previous index. Real full scan returned 71 protocol packages, 111 FOP workbooks and 40 TOV workbooks, with 26, 16 and 0 uncertain fields respectively. The oldest complete in-scope contract reference was 2019-01-09. WSL launcher rerun had 953 cache hits with zero changes. No production changes.
