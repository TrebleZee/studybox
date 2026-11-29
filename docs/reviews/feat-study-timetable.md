# Review: feat/study-timetable (PR #72, target v1.20.0)

Date: 2026-11-29 | Reviewer: release-reviewer | Fixer: release-fixer
Verdict: blocked. The timetable merge conflict is fixed, but the full test suite is blocked by Vitest denying the PDF worker import.

## Findings

| ID | Severity | Category | File | Summary | Outcome |
| --- | --- | --- | --- | --- | --- |
| R1 | medium* | invariant | src/utils/merge.js:216 | Concurrent timetable edits from separate tabs could merge into overlapping blocks without rerunning save validation. | Fixed in this branch commit: resolve overlapping placeable blocks by newest updatedAt, then stable ID tie-break. Regression test `src/utils/merge.test.js` covers equal-time concurrent creation, newer-edit priority, commutativity and idempotence. |

*Severity was not included in the finding handoff; medium is the fixer's assessment.

## Follow-ups (not fixed on this branch)

- None reported.

## Checks

lint pass; targeted test pass (3 files, 70 tests); full test blocked (737 tests passed; 28 suites failed to load because Vitest denied `pdf.worker.min.mjs?url`); build pass (main bundle 917.35 kB, 271.40 kB gzip)
