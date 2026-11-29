import { describe, expect, it } from "vitest";
import {
  addDays,
  addBlock,
  blockLabels,
  blockProblem,
  blocksOn,
  endTime,
  formatPlanDate,
  isPlaceable,
  isPlanDate,
  normalizeStudyPlan,
  overlaps,
  toggleBlockDone,
  updateBlock,
  weekDates,
} from "./studyPlan.js";

const subjects = [
  {
    id: "physics",
    name: "Physics",
    color: "#4F9CF9",
    topics: [{ id: "forces", name: "Forces and Motion" }],
  },
];

const draft = (overrides = {}) => ({
  date: "2026-11-02",
  startTime: "09:00",
  durationMinutes: 30,
  subjectId: "physics",
  topicId: "forces",
  ...overrides,
});

describe("study plan", () => {
  it("accepts only real calendar dates and valid local times", () => {
    expect(isPlanDate("2028-02-29")).toBe(true);
    expect(isPlanDate("2027-02-29")).toBe(false);
    expect(isPlanDate("2026-04-31")).toBe(false);
    expect(isPlanDate("0004-02-29")).toBe(true);
    expect(isPlanDate("26-11-02")).toBe(false);
  });

  it("uses calendar arithmetic that handles years below 100 and DST-independent week steps", () => {
    expect(addDays("0004-02-28", 1)).toBe("0004-02-29");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(weekDates("2026-11-04")).toEqual([
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-07",
      "2026-11-08",
    ]);
    expect(formatPlanDate("0004-02-29", { day: "numeric", month: "short", year: "numeric" })).toContain("4");
  });

  it("rejects invalid duration, midnight overflow and overlapping blocks but allows adjacent blocks", () => {
    expect(blockProblem(draft({ durationMinutes: 0 }), [], null)).toContain("whole number");
    expect(blockProblem(draft({ startTime: "23:55" }), [], null)).toContain("past midnight");

    const first = { id: "one", ...draft(), subjectName: "Physics", subjectColor: "#4F9CF9", done: false };
    expect(overlaps(first, { ...first, id: "overlap", startTime: "09:29" })).toBe(true);
    expect(blockProblem(draft({ startTime: "09:29" }), [first], null)).toContain("overlaps Physics");
    expect(blockProblem(draft({ startTime: "09:30" }), [first], null)).toBeNull();
    expect(endTime({ startTime: "23:30", durationMinutes: 30 })).toBe("24:00");
  });

  it("adds, edits and completes planned blocks without changing their snapshots or unknown fields", () => {
    const added = addBlock([], draft(), subjects, "2026-11-01T10:00:00.000Z");
    expect(added[0]).toMatchObject({
      date: "2026-11-02",
      subjectId: "physics",
      subjectName: "Physics",
      topicId: "forces",
      topicName: "Forces and Motion",
      done: false,
    });
    const withUnknown = [{ ...added[0], futureField: { keep: true } }];
    const edited = updateBlock(
      withUnknown,
      added[0].id,
      draft({ startTime: "10:00", topicId: "" }),
      subjects,
      "2026-11-02T10:00:00.000Z"
    );
    expect(edited[0]).toMatchObject({ startTime: "10:00", done: false, futureField: { keep: true } });
    expect(edited[0]).not.toHaveProperty("topicId");
    expect(toggleBlockDone(edited, added[0].id)[0].done).toBe(true);
  });

  it("keeps a readable block label after its linked subject or topic is deleted", () => {
    const block = {
      id: "b1",
      ...draft(),
      subjectName: "Physics",
      subjectColor: "#4F9CF9",
      topicName: "Forces and Motion",
      done: false,
    };
    expect(blockLabels(block, []).subject).toBe("Physics");
    expect(blockLabels(block, []).topic).toBe("Forces and Motion");
    expect(blockLabels(block, [{ ...subjects[0], topics: [] }]).topic).toBe("Forces and Motion");
  });

  it("normalizes untrusted records and only displays valid blocks sorted by start time", () => {
    const stored = normalizeStudyPlan([
      { id: "late", ...draft({ startTime: "10:00" }), subjectName: "Physics", subjectColor: "#4F9CF9", done: false },
      { id: "early", ...draft(), subjectName: "Physics", subjectColor: "#4F9CF9", done: false },
      { id: "invalid", ...draft({ date: "2026-02-30" }), subjectName: "Physics", subjectColor: "#4F9CF9" },
      null,
    ]);
    expect(isPlaceable(stored[2])).toBe(false);
    expect(blocksOn(stored, "2026-11-02").map((block) => block.id)).toEqual(["early", "late"]);
    expect(normalizeStudyPlan({})).toEqual([]);
  });
});
