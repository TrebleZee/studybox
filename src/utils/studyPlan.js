import { keepStamps, newId, stampNew, touch, unknownFields } from "./records.js";

// The study timetable (sb-study-plan): planned blocks, kept apart from logged
// sessions. A block is a local calendar date and a local start time, never an
// instant, so a timezone change or a clock change never moves it to another
// day or hour. Completing a block changes only the block: it never creates a
// session, and XP, streaks and Analysis never read the plan.
//
// Block: { id, date: "YYYY-MM-DD", startTime: "HH:mm", durationMinutes,
// subjectId, subjectName, subjectColor, topicId?, topicName?, done,
// createdAt?, updatedAt? }. The names and colour are snapshots taken when the
// block is saved, so a block whose subject or topic is later deleted still
// says what it was for; while the subject (or topic) exists, its own name is
// shown instead.

// Its tombstones' kind in sb-tombstones, keyed by block id. Like "subtasks",
// it is present only while it holds an entry.
export const PLAN_TOMBSTONE_KIND = "planBlocks";
export const MIN_BLOCK_MINUTES = 5;
export const MAX_BLOCK_MINUTES = 720;
const DAY_MINUTES = 24 * 60;

const PLAN_KEYS = new Set([
  "id",
  "date",
  "startTime",
  "durationMinutes",
  "subjectId",
  "subjectName",
  "subjectColor",
  "topicId",
  "topicName",
  "done",
  "createdAt",
  "updatedAt",
]);

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value) => (typeof value === "string" ? value : "");
const utcDate = (year, monthIndex, day) => {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  return date;
};

// Stored and imported blocks are untrusted. A block needs a string id to be
// merged at all, so one without is dropped (no build writes such a block).
// Every other field of the wrong type is replaced with its default; a value
// of the right type is kept exactly as it was, even an impossible date or
// time, so a block a newer build wrote round-trips unchanged. Such a block is
// simply not placed on the calendar (isPlaceable).
export const normalizeStudyPlan = (input) => {
  if (!Array.isArray(input)) return [];
  return input
    .filter((block) => isPlainObject(block) && typeof block.id === "string" && block.id !== "")
    .map((block) => ({
      id: block.id,
      date: text(block.date),
      startTime: text(block.startTime),
      durationMinutes: Number.isFinite(block.durationMinutes) ? block.durationMinutes : 0,
      subjectId: text(block.subjectId),
      subjectName: text(block.subjectName),
      subjectColor: text(block.subjectColor) || "#888888",
      ...(typeof block.topicId === "string" && block.topicId !== ""
        ? { topicId: block.topicId, topicName: text(block.topicName) }
        : {}),
      done: block.done === true,
      ...keepStamps(block),
      ...unknownFields(block, PLAN_KEYS),
    }));
};

const pad = (n) => String(n).padStart(2, "0");

// A real calendar date: "2027-02-30" is not one.
export const isPlanDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = utcDate(y, m - 1, d);
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

export const isPlanTime = (value) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export const minutesOf = (time) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

const timeOf = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

export const isValidDuration = (value) =>
  Number.isInteger(value) && value >= MIN_BLOCK_MINUTES && value <= MAX_BLOCK_MINUTES;

// Ends at or before midnight: a block ending exactly at 24:00 doesn't cross it.
const fitsInDay = (block) => minutesOf(block.startTime) + block.durationMinutes <= DAY_MINUTES;

// Whether a block can be drawn on the calendar: a valid date, start time and
// duration, within one day. Others stay stored but aren't shown or checked.
export const isPlaceable = (block) =>
  isPlanDate(block?.date) && isPlanTime(block?.startTime) && isValidDuration(block?.durationMinutes) && fitsInDay(block);

export const endTime = (block) => timeOf(minutesOf(block.startTime) + block.durationMinutes);

// Blocks that meet exactly (one ends at 10:00, the next starts at 10:00) don't overlap.
export const overlaps = (a, b) => {
  if (a.date !== b.date) return false;
  const [aStart, bStart] = [minutesOf(a.startTime), minutesOf(b.startTime)];
  return aStart < bStart + b.durationMinutes && bStart < aStart + a.durationMinutes;
};

const byTime = (a, b) => {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.startTime !== b.startTime) return a.startTime < b.startTime ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

// The placeable blocks on one local date, earliest first.
export const blocksOn = (plan, date) => plan.filter((block) => block.date === date && isPlaceable(block)).sort(byTime);

// What is wrong with a block the user is saving, as one sentence, or null.
// `plan` is every stored block; `ignoreId` is the block being edited;
// `label` names a clashing block.
export const blockProblem = (draft, plan, ignoreId = null, label = (block) => block.subjectName) => {
  if (!isPlanDate(draft.date)) return "Enter a valid date.";
  if (!isPlanTime(draft.startTime)) return "Enter a valid start time.";
  if (!isValidDuration(draft.durationMinutes)) {
    return `Enter a whole number of minutes from ${MIN_BLOCK_MINUTES} to ${MAX_BLOCK_MINUTES}.`;
  }
  if (!fitsInDay(draft)) return "A block can't run past midnight. End it by 24:00, or plan the rest on the next day.";
  if (!draft.subjectId) return "Choose a subject.";
  const clash = plan.find((block) => block.id !== ignoreId && isPlaceable(block) && overlaps(block, draft));
  if (clash) return `This overlaps ${label(clash) || "another block"} (${clash.startTime}–${endTime(clash)}).`;
  return null;
};

// The fields a form saves, with fresh snapshots of the subject's and topic's
// names (taken from `subjects`, falling back to what the block had).
const planFields = (draft, subjects, previous = {}) => {
  const subject = subjects.find((item) => item.id === draft.subjectId);
  const topic = draft.topicId ? subject?.topics.find((item) => item.id === draft.topicId) : null;
  const sameSubject = draft.subjectId === previous.subjectId;
  const fields = {
    date: draft.date,
    startTime: draft.startTime,
    durationMinutes: draft.durationMinutes,
    subjectId: draft.subjectId,
    subjectName: subject?.name ?? (sameSubject ? previous.subjectName : ""),
    subjectColor: subject?.color ?? (sameSubject ? previous.subjectColor : "#888888"),
  };
  if (draft.topicId) {
    fields.topicId = draft.topicId;
    fields.topicName = topic?.name ?? (sameSubject && draft.topicId === previous.topicId ? previous.topicName : "");
  }
  return fields;
};

export const addBlock = (plan, draft, subjects, now) => [
  ...plan,
  stampNew({ id: newId("plan"), ...planFields(draft, subjects), done: false }, now),
];

// An edit replaces the planned fields; the done flag and unknown fields stay.
export const updateBlock = (plan, id, draft, subjects, now) =>
  plan.map((block) => {
    if (block.id !== id) return block;
    const rest = { ...block };
    delete rest.topicId;
    delete rest.topicName;
    return touch({ ...rest, ...planFields(draft, subjects, block) }, now);
  });

export const toggleBlockDone = (plan, id, now) =>
  plan.map((block) => (block.id === id ? touch({ ...block, done: !block.done }, now) : block));

// What the calendar shows for a block: the subject's and topic's names while
// they exist (a restored subject shows its name again), else the snapshots.
export const blockLabels = (block, subjects) => {
  const subject = subjects.find((item) => item.id === block.subjectId);
  const topic = block.topicId ? subject?.topics.find((item) => item.id === block.topicId) : null;
  return {
    subject: subject?.name || block.subjectName || "Deleted subject",
    topic: block.topicId ? topic?.name || block.topicName || "Deleted topic" : null,
    color: subject?.color || block.subjectColor,
    subjectExists: Boolean(subject),
    topicExists: Boolean(topic),
  };
};

// Calendar arithmetic on local dates. Days are counted on UTC dates, which
// have no clock changes, so a week is always seven distinct days and a step
// is always one day, across daylight-saving transitions in every timezone.
const parts = (date) => date.split("-").map(Number);
const keyOf = (utc) =>
  `${String(utc.getUTCFullYear()).padStart(4, "0")}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())}`;

// Today's local calendar date.
export const todayKey = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const addDays = (date, days) => {
  const [y, m, d] = parts(date);
  return keyOf(utcDate(y, m - 1, d + days));
};

// Weeks start on Monday.
export const weekStart = (date) => {
  const [y, m, d] = parts(date);
  const weekday = (utcDate(y, m - 1, d).getUTCDay() + 6) % 7;
  return addDays(date, -weekday);
};

export const weekDates = (date) => {
  const start = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
};

export const formatPlanDate = (date, options = { weekday: "short", day: "numeric", month: "short" }) => {
  const [y, m, d] = parts(date);
  return utcDate(y, m - 1, d).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
};
