import { buildInitialGame, normalizeGame, settleLegacyXP } from "./gameLogic.js";
import { isPlaceable, overlaps } from "./studyPlan.js";
import { childKey, deletedAt, mergeTombstones, subtaskKey } from "./tombstones.js";

// Deterministic merge of two copies of a user's data (schema v3), using only
// what is on the records: ids, updatedAt and tombstones. The result is the
// same whichever copy is "local" (commutative) and merging a copy with itself
// changes nothing (idempotent), which is what lets sync be a transport problem.
//
// Rules:
// - Same id on both sides: the copy with the later updatedAt wins whole
//   (last write wins per record). A missing updatedAt is a pre-v3 record and
//   loses to any stamped edit. Exact ties go to the copy with more own keys
//   (an older build that stripped fields it didn't know, N9, didn't restamp,
//   so the full copy must win the tie it created), then break on content,
//   never on side. Together that is a total order on records, which is what
//   keeps a three-copy merge independent of the order it is done in: a
//   "superset of keys wins" rule would not be one, since two copies with
//   incomparable key sets would fall to the content compare and could form a
//   cycle with a third. For subjects the order is taken over the subject's
//   own fields (see pickOwn), which a merge leaves exactly as the winner's;
//   for topics, over the topic without its subtasks.
// - A tombstone removes a record unless the record was edited after the
//   deletion.
// - A subject's own fields, its topics and its milestones merge separately,
//   so ticking a topic on one device and renaming the subject on another
//   both survive. Likewise a topic's own fields and its subtasks (N19), so a
//   subtask added on one device survives a tick of its topic on another.
// - A deleted subject or topic stays deleted unless it, or anything in it,
//   was edited after the deletion: work done since is never thrown away by a
//   merge.
//
// Known limits (see instruction.md): records from before v3 have no edit
// time, so where two copies differ on those the winner is arbitrary (but the
// same on every device); and the order of subjects and topics can differ
// between copies that hold the same records. With three or more copies and a
// deleted subject or topic, the result can also depend on merge order: a
// pairwise merge that drops the subject (or topic) forgets that copy's rename
// and its own topics (or subtasks), and a third copy can then bring it back
// without them. Two-copy merges are unaffected. Sync avoids this by keeping
// deleted rows server-side.

const stamp = (record) => record?.updatedAt || "";

const keyCount = (record) => Object.keys(record).length;

const pick = (a, b) => {
  if (stamp(a) !== stamp(b)) return stamp(a) > stamp(b) ? a : b;
  if (keyCount(a) !== keyCount(b)) return keyCount(a) > keyCount(b) ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
};

const survives = (record, tombstones, kind, key) => {
  const removed = deletedAt(tombstones, kind, key);
  return !removed || stamp(record) > removed;
};

// A hand-edited or corrupt file can repeat an id. Collapse repeats with the
// same rule as a merge, so the result doesn't depend on which copy had them.
const dedupe = (list) => {
  const byId = new Map();
  list.forEach((item) => byId.set(item.id, byId.has(item.id) ? pick(byId.get(item.id), item) : item));
  return byId.size === list.length ? list : [...byId.values()];
};

const latestStamp = (records) => records.reduce((latest, record) => (stamp(record) > latest ? stamp(record) : latest), "");

// The latest edit to a topic or one of its subtasks.
const topicActivity = (topic) => latestStamp([topic, ...(topic.subtasks || [])]);

// The latest edit to a subject or anything inside it.
const lastActivity = (subject) =>
  latestStamp([subject, ...(subject.milestones || []), ...(subject.topics || []).flatMap((topic) => [topic, ...(topic.subtasks || [])])]);

// Union by id. The winner's order comes first, then anything only the other
// side has, in that side's order.
const mergeById = (winnerRaw, otherRaw, combine) => {
  const winnerList = dedupe(winnerRaw);
  const otherList = dedupe(otherRaw);
  const others = new Map(otherList.map((item) => [item.id, item]));
  const seen = new Set();
  const merged = [];
  winnerList.forEach((item) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    merged.push(others.has(item.id) ? combine(item, others.get(item.id)) : item);
  });
  otherList.forEach((item) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    merged.push(item);
  });
  return merged;
};

// A record without the lists that merge separately.
const without = (record, keys) => {
  const fields = { ...record };
  keys.forEach((key) => delete fields[key]);
  return fields;
};

// The winner between two copies of a subject is picked on its own fields, a
// projection a merge leaves exactly as the winner's: picking on the whole
// record would let the `milestones` key a merged winner gains from the other
// side change its key count, and a stamp-tied three-copy merge would then
// depend on its order. Copies whose own fields are identical fall back to the
// whole record, so the side never decides: the winner's topic order comes
// first, and two tabs that each preferred their own copy would write back to
// each other forever.
// Topics are picked the same way, on their fields without `subtasks`.
const pickOwn = (a, b, lists) => {
  const [ownA, ownB] = [without(a, lists), without(b, lists)];
  if (JSON.stringify(ownA) !== JSON.stringify(ownB)) return pick(ownA, ownB) === ownA ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
};

// A topic's own fields come whole from the winning copy; its subtasks merge
// one by one (N19), each removed by its own tombstone unless edited since.
// An unstamped subtask was last changed by a build before N19 (this build
// stamps every subtask it adds or edits), and such a build stamped the topic
// instead and wrote no subtask tombstone. So an unstamped subtask belongs to
// its topic copy's version: on the copy whose topic is strictly older it is
// dropped, and the later topic copy decides it, as before N19 (review B-R1
// on #52). The winner's topic stamp is never older than the other's, so only
// the other side is filtered; equal topic stamps keep the plain union. The
// merged topic carries the later stamp, so this stays associative.
const mergeTopic = (a, b, subjectId, tombstones) => {
  const winner = pickOwn(a, b, ["subtasks"]);
  const other = winner === a ? b : a;
  const otherSubtasks =
    stamp(other) < stamp(winner) ? (other.subtasks || []).filter((subtask) => stamp(subtask)) : other.subtasks || [];
  const subtasks = mergeById(winner.subtasks || [], otherSubtasks, pick).filter((subtask) =>
    survives(subtask, tombstones, "subtasks", subtaskKey(subjectId, winner.id, subtask.id))
  );
  // Normalized topics always have the list; a bare one doesn't gain it.
  return winner.subtasks || other.subtasks ? { ...winner, subtasks } : winner;
};

const mergeSubject = (a, b, tombstones) => {
  const winner = pickOwn(a, b, ["topics", "milestones"]);
  const other = winner === a ? b : a;
  const topics = mergeById(winner.topics || [], other.topics || [], (x, y) => mergeTopic(x, y, winner.id, tombstones))
    .map((topic) => mergeTopic(topic, topic, winner.id, tombstones))
    .filter((topic) => {
      const removed = deletedAt(tombstones, "topics", childKey(winner.id, topic.id));
      return !removed || topicActivity(topic) > removed;
    });
  const milestones = mergeById(winner.milestones || [], other.milestones || [], pick).filter((milestone) =>
    survives(milestone, tombstones, "milestones", childKey(winner.id, milestone.id))
  );
  const fields = { ...winner };
  delete fields.milestones;
  return { ...fields, topics, ...(milestones.length ? { milestones } : {}) };
};

const bySessionOrder = (a, b) => {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

// Each side's legacy XP is settled against its own records first; the merged
// total is then re-derived from the merged records. Legacy XP takes the larger
// side rather than the sum, so two copies of one history never double count.
const mergeGame = (local, incoming, sessions, subjects, nowMs) => {
  const left = settleLegacyXP(normalizeGame(local.game), local.sessions, local.subjects);
  const right = settleLegacyXP(normalizeGame(incoming.game), incoming.sessions, incoming.subjects);
  const later = (x, y) => (!x ? y : !y ? x : x > y ? x : y);
  const frozenDates =
    left.frozenDates === null && right.frozenDates === null
      ? null
      : [...new Set([...(left.frozenDates || []), ...(right.frozenDates || [])])].sort();
  const merged = buildInitialGame(
    {
      currentStreak: Math.max(left.currentStreak, right.currentStreak),
      longestStreak: Math.max(left.longestStreak, right.longestStreak),
      lastStudyDate: later(left.lastStudyDate, right.lastStudyDate),
      streakProtectedUntil: Math.max(left.streakProtectedUntil || 0, right.streakProtectedUntil || 0) || null,
      legacyXP: Math.max(left.legacyXP, right.legacyXP),
      freezesUsed: Math.max(left.freezesUsed, right.freezesUsed),
      frozenDates,
    },
    sessions,
    subjects,
    nowMs
  );
  // validateStreak may add a date that is already there.
  return { ...merged, frozenDates: [...new Set(merged.frozenDates || [])].sort() };
};

// Subject order follows whichever list sorts first, so it doesn't depend on
// which copy is local.
export const mergeSubjectLists = (left, right, tombstones) => {
  const [first, second] =
    JSON.stringify(left.map((s) => s.id)) <= JSON.stringify(right.map((s) => s.id))
      ? [left, right]
      : [right, left];
  return mergeById(first, second, (a, b) => mergeSubject(a, b, tombstones))
    .map((subject) => mergeSubject(subject, subject, tombstones))
    .filter((subject) => {
      const removed = deletedAt(tombstones, "subjects", subject.id);
      return !removed || lastActivity(subject) > removed;
    });
};

export const mergeSessionLists = (left, right, tombstones) =>
  mergeById(left, right, pick)
    .filter((session) => survives(session, tombstones, "sessions", session.id))
    .sort(bySessionOrder);

// Planned blocks (sb-study-plan) merge by LWW per id. A tombstone removes a
// block unless it was edited after the deletion. Concurrent edits can create
// overlapping blocks on different tabs, so resolve those conflicts in a
// deterministic order: newest edit wins, then id breaks timestamp ties. Invalid
// blocks are kept as stored but do not participate in calendar conflicts.
const byPlanOrder = (a, b) => {
  const [x, y] = [`${a.date} ${a.startTime}`, `${b.date} ${b.startTime}`];
  if (x !== y) return x < y ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

const byPlanPriority = (a, b) => {
  if (stamp(a) !== stamp(b)) return stamp(a) > stamp(b) ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

export const mergePlanLists = (left, right, tombstones) => {
  const merged = mergeById(left, right, pick).filter((block) => survives(block, tombstones, "planBlocks", block.id));
  const candidates = merged.filter(isPlaceable).sort(byPlanPriority);
  const accepted = [];
  candidates.forEach((block) => {
    if (!accepted.some((other) => overlaps(block, other))) accepted.push(block);
  });
  const rejectedIds = new Set(candidates.filter((block) => !accepted.includes(block)).map((block) => block.id));
  return merged.filter((block) => !rejectedIds.has(block.id)).sort(byPlanOrder);
};

// Two game states over the same records (two tabs on one device).
export const mergeGameStates = (left, right, sessions, subjects, nowMs = Date.now()) =>
  mergeGame({ game: left, sessions, subjects }, { game: right, sessions, subjects }, sessions, subjects, nowMs);

// Both inputs: { subjects, sessions, tombstones, game, studyPlan? }, already
// normalized. The plan is merged (and returned) when either side has one; a
// copy without one (a backup from before the timetable) adds no blocks.
export const mergeData = (local, incoming, nowMs = Date.now()) => {
  const tombstones = mergeTombstones(local.tombstones, incoming.tombstones);
  const subjects = mergeSubjectLists(local.subjects, incoming.subjects, tombstones);
  const sessions = mergeSessionLists(local.sessions, incoming.sessions, tombstones);
  return {
    subjects,
    sessions,
    tombstones,
    game: mergeGame(local, incoming, sessions, subjects, nowMs),
    ...(local.studyPlan || incoming.studyPlan
      ? { studyPlan: mergePlanLists(local.studyPlan || [], incoming.studyPlan || [], tombstones) }
      : {}),
  };
};
