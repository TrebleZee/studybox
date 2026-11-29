# Review: feat/study-timetable (PR #72, target v1.20.0)

Date: 2026-11-29 | Reviewer: release-reviewer | Fixer: release-fixer
Verdict: clean. The timetable merge conflict and the Vitest worktree PDF-worker import are fixed.

## Findings

| ID | Severity | Category | File | Summary | Outcome |
| --- | --- | --- | --- | --- | --- |
| R1 | medium* | invariant | src/utils/merge.js:216 | Concurrent timetable edits from separate tabs could merge into overlapping blocks without rerunning save validation. | Fixed in this branch commit: resolve overlapping placeable blocks by newest updatedAt, then stable ID tie-break. Regression test `src/utils/merge.test.js` covers equal-time concurrent creation, newer-edit priority, commutativity and idempotence. |

*Severity was not included in the finding handoff; medium is the fixer's assessment.

## Follow-ups (not fixed on this branch)

- None reported.

## Checks

lint pass; full test pass (77 files, 951 tests); build pass (main bundle 917.35 kB, 271.40 kB gzip)
