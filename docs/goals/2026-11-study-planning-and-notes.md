# Goal: plan study, build confidence, and capture notes

Give students one local place to decide what to study, put it on a calendar, track how confident they feel about each topic, and capture useful thoughts or quick whiteboard sketches. The work follows the current goal in `.claude/commands/goal.md`; it does not replace or interrupt that goal. Target delivery is before the 2027 exam freeze (1 May to 30 June). If the work cannot finish by 30 April, pause releases through the freeze.

Everything remains local-first: no account, backend, cloud sync, AI service, new runtime dependency, or network request. Planned study is separate from logged study: completing a planned block never creates a session or changes XP, streaks, or analysis totals.

## Ground rules

1. Use the `/git-workflow` skill for every branch. Work in a separate worktree from `origin/master`, check that the branch and item are unclaimed, and open a draft PR before implementation. Each feature below is its own branch and PR. Set the version from the latest tag at merge time; the expected versions here are not promises.
2. The goal document itself is a `chore/` change with no release tag. The feature branches are `feat/` changes and follow the feature review gate.
3. Keep `App.jsx` a thin shell. Put view-specific state and logic in the owning view, hook, or pure helper. Follow the existing `src/utils/*.js` / sibling `*.test.js` and `src/components/*.jsx` / sibling `*.test.jsx` patterns.
4. Preserve existing data and behavior. Old backups and stored records must continue to load. Do not change `defaultSubjects()`, topic completion semantics, timer ownership, session logging, XP, or streak rules.
5. All new data goes through `src/store/`; never access `localStorage` outside that layer. New records use `newId()` and `touch()`, deletions use tombstones, and unknown fields remain preserved. Document each new key and its scope in `instruction.md` and `docs/project-instructions.md`.
6. Account data remains on-device. Study plans and notes are account-scope so a user's backups and file merges can carry them; this does not add cloud sync. Update `STORAGE_KEYS`, `KEY_SCOPES`, backup parsing/building, merge/replace/undo paths, and storage-key documentation/tests as appropriate. Older backups without these records load as empty; newer backups must not silently lose them.
7. Respect the existing 720px mobile breakpoint, keyboard/focus conventions, error reporting for failed storage writes, PWA/offline behavior, and security headers.
8. Run `npm run lint`, `npm test`, and `npm run build` before each PR is ready. Do not weaken existing tests to get green.

## Decisions for the first release

- The timetable is an in-app calendar, not a calendar-service integration. It starts with a weekly view on desktop and a day agenda on narrow screens, with previous/next and Today navigation.
- A planned block has a local calendar date and local start time, so travel or a timezone change does not move it to another day. Repeating events and cross-midnight blocks are out of scope.
- A planned block can point to a subject and optionally one topic. It keeps display-name snapshots so the plan remains understandable if that subject or topic is later deleted; deleting a curriculum record does not cascade-delete a plan.
- Topic confidence is a separate 1–5 self-rating. It neither checks nor unchecks the topic and has no XP or streak effect.
- Recommendations are deterministic, explainable, and user-confirmed. They suggest what to study; they never book a block or start the timer without the user's action.
- Notes are free-form text records and whiteboard records, not tied to a subject. Whiteboard strokes are stored as scalable vector points, not raster data URLs.
- The initial release has no recurring timetable, external calendar import/export, notifications for planned blocks, automatic calendar filling, or AI-generated study advice.

## Delivery order

This is one sequential lane because the calendar, notes, store, and backup work share persistence and planner surfaces. Each item starts after the preceding PR has merged and its files are on `origin/master`.

| Order | Branch | Depends on | Purpose |
| --- | --- | --- | --- |
| 1 | `feat/study-timetable` | Current goal complete | Persist and manage planned blocks; add the calendar |
| 2 | `feat/topic-confidence` | `feat/study-timetable` | Rate confidence for individual topics |
| 3 | `feat/smart-study-recommendations` | Timetable and confidence branches merged | Rank topics and let the user plan a recommendation |
| 4 | `feat/notes-whiteboard` | Shared store and backup patterns established | Add free-form notes and a saved sketch board |

## 1. Study timetable and calendar

**Branch:** `feat/study-timetable`

### Build

- Add a `sb-study-plan` account-scope key for planned blocks. A block has a stable id, `date` (`YYYY-MM-DD`), `startTime` (`HH:mm` local time), `durationMinutes`, `subjectId`, optional `topicId`, display-name snapshots, a completion flag, and optional edit stamps. Validate stored and imported values; do not let an invalid date or time crash calendar rendering.
- Build add, edit, complete, and delete flows. Use the existing undo affordance for deletions. A completed block remains a plan record; it is not a logged study session.
- Prevent overlapping blocks in the same calendar and show an accessible validation message. Blocks that meet exactly at an end/start boundary do not overlap. Keep the first implementation to one day at a time; reject a block that would cross midnight.
- Render a navigable weekly calendar on desktop and a day agenda on mobile. Show subject and optional topic labels, and provide a clear empty state and a way to move to today.
- Allow a planned block to start the existing timer for its selected subject/topic, but keep logging an actual session an explicit existing user action. A timer start does not mark the block complete.
- Keep all changes in the store layer and view-specific components/hooks. Preserve an event's saved name snapshots if its linked subject or topic is deleted; if the same id later returns, it may resolve to the restored name.
- Add the plan key to backup/restore/merge and replacement semantics. Deleting a planned block writes a tombstone. A restore, merge, or undo must not silently drop a block or resurrect one deleted on this device. Choose a backup version change only if the existing versioning rule requires it, and document the compatibility behavior.

### Done when

- [ ] Calendar tests cover date navigation, desktop week/mobile day presentation, empty state, topic-optional blocks, and local date/time display around midnight and daylight-saving transitions.
- [ ] Validation tests cover malformed dates/times, duration bounds, midnight crossing, overlapping blocks, and adjacent non-overlapping blocks.
- [ ] A block can be created, edited, completed, deleted, and undone without creating or changing a logged session, XP, or streak.
- [ ] A plan survives reload, backup round-trip, merge, replacement, and an external-tab change; a delete tombstone and Undo behave correctly.
- [ ] Deleting a linked subject/topic leaves the plan and its saved labels intact.
- [ ] The calendar is keyboard-accessible and usable at the existing narrow breakpoint without horizontal scrolling.

## 2. Topic confidence ranker

**Branch:** `feat/topic-confidence`

### Build

- Add an optional `confidence` value to a topic: an integer from 1 (least confident) through 5 (most confident), or unset. Old subjects and backups normalize with no rating; omit the field when unset.
- Add an accessible, keyboard-operable rating control to the expanded topic in the planner, with visible labels or descriptions for each level and a way to clear a rating.
- Changing confidence stamps only that topic with `touch()`. It must not stamp its subject, alter `done`, affect in-tier progress, or award/remove XP.
- Keep the value through stored-data loads, backup restore, Merge from file, and unknown-field-safe merges. Do not add a second confidence field elsewhere.
- Update the topic data-model documentation and any relevant accessibility guidance.

### Done when

- [ ] Tests cover unset and valid ratings, invalid/out-of-range imported values, and old backup compatibility.
- [ ] Setting, changing, and clearing a rating updates only the topic record and its edit stamp.
- [ ] A rating survives reload and backup/merge round-trips; an external change in another tab appears without a write loop.
- [ ] Confidence controls work by keyboard and screen-reader labels distinguish all five levels.
- [ ] Topic completion, subject progress, XP, and streak tests remain unchanged and pass.

## 3. Smart study recommendations

**Branch:** `feat/smart-study-recommendations`

### Build

- Add a “What should I study?” view to the timetable. It ranks in-tier topics for review, including completed topics; `done` means covered, not permanently exempt from revision.
- Use a pure, deterministic ranking helper. Base need is `6 - confidence`, treating an unset rating as 3. Add an exam-urgency bonus for the nearest upcoming applicable paper: 4 points when 0–7 days away, 3 for 8–30, 2 for 31–60, 1 for 61–90, and 0 for later or unknown dates. Total priority is `10 * need + urgency`; highest priority appears first.
- Use `topicPapers()` and the existing user/published exam-date helpers to find the nearest relevant paper where the topic has paper metadata; otherwise use the subject's next known exam. Never invent dates or infer a topic's last-studied date from free-form session tags.
- Explain each recommendation using the facts that caused its rank (for example, confidence rating and relevant exam date). With no exam dates, confidence still ranks topics. Use stable subject/topic ids as the final tie-break and do not reorder saved records.
- Let the user pick a free time in the calendar and open the new-block form prefilled with the recommended subject and topic. The user chooses the date, time, and duration and confirms the block; never overwrite another block or book one without confirmation. A recommendation is not a duration estimate.
- Keep the ranking logic independent of React and the current clock by passing dates/time as inputs.

### Done when

- [ ] Unit tests verify the score, confidence fallback, exam-date urgency boundaries, paper association, missing dates, stable tie-breaking, and tier filtering.
- [ ] A topic with lower confidence outranks one with higher confidence when urgency cannot outweigh the confidence difference; urgency breaks priority differences according to the documented formula.
- [ ] Recommendations explain their ranking, work without exam dates, and include completed topics for revision.
- [ ] Using a recommendation opens a prefilled new-block form; confirmation, overlap validation, and an explicit time/duration are required, and other blocks and logged sessions remain unchanged.
- [ ] No network request, model/API dependency, auto-booking, or inferred study-history signal is introduced.

## 4. Notes and whiteboard

**Branch:** `feat/notes-whiteboard`

### Build

- Add a Notes view with free-form text notes (create, edit, and delete) and one named, freehand whiteboard document. Notes and the board have stable ids and edit stamps; deletes use tombstones and the existing undo affordance.
- Use a labeled drawing surface that supports mouse, touch, and stylus pointer input. Store strokes as normalized vector coordinates so they scale with the board; support undoing the last stroke and clearing the board without silently discarding data.
- Save after completed edits/strokes through the store layer. Keep storage failures visible through the existing save-failure UI; do not silently claim a note or drawing was saved.
- Persist note and whiteboard records under an account-scope `sb-notes` key, include them in backup/restore/merge and replacement semantics, and preserve unknown fields. No content is sent over the network.
- Keep the text editor usable by keyboard and provide note text as the accessible alternative to drawing. Keep the view responsive and avoid adding a runtime dependency.

### Done when

- [ ] Notes and vector strokes survive reload and backup/merge round-trips; deletion and Undo do not lose other notes or drawings.
- [ ] Tests cover text CRUD, board stroke add/undo/clear, normalized rendering after resize, invalid imported data, and storage-write failure reporting.
- [ ] The board works with mouse, touch, and stylus pointer events; text notes remain usable without a pointer.
- [ ] Existing local-only, backup-token exclusion, storage-key documentation, and unknown-field tests pass.

## Goal exit checks

- [ ] All four feature PRs have merged in order, and any feature release versions/tags follow the latest tag at each merge.
- [ ] `npm run lint`, `npm test`, and `npm run build` pass on the final branch.
- [ ] Existing backups and stored data load without loss; new plan and note records are included in backups and survive merges and replacements.
- [ ] Manual browser checks cover desktop and a narrow mobile viewport, keyboard navigation, offline use after one online load, timer handoff to an existing session, and save-failure behavior.
- [ ] No service, backend, calendar network integration, AI API, or runtime dependency was added.
- [ ] `README.md`, `instruction.md`, `docs/project-instructions.md`, and `docs/STATUS.md` describe only behavior true after their PRs merge.

## Out of scope

- Accounts, cloud sync, shared timetables, collaboration, or social features.
- Google/Apple/Outlook calendar connections, calendar import/export, recurring events, and planned-block notifications.
- AI-generated advice, automatic scheduling, changes to spaced repetition, or changes to how the timer logs study.
