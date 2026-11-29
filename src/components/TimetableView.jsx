import { useMemo, useState } from "react";
import {
  addDays,
  addBlock,
  blockLabels,
  blockProblem,
  blocksOn,
  endTime,
  formatPlanDate,
  todayKey,
  toggleBlockDone,
  updateBlock,
  weekDates,
} from "../utils/studyPlan.js";
import useNarrowLayout from "../hooks/useNarrowLayout.js";

const buttonStyle = (C, strong = false) => ({
  padding: "6px 10px",
  borderRadius: "6px",
  border: `1px solid ${C.bdr2}`,
  background: strong ? C.s3 : "transparent",
  color: C.txt,
  cursor: "pointer",
  font: "inherit",
});

const fieldStyle = (C) => ({
  width: "100%",
  minWidth: 0,
  padding: "7px 8px",
  border: `1px solid ${C.bdr2}`,
  borderRadius: "6px",
  background: C.s1,
  color: C.txt,
});

const dateLabel = (date, options) => formatPlanDate(date, options);

const blankDraft = (date, subjects) => ({
  id: null,
  date,
  startTime: "09:00",
  durationMinutes: 30,
  subjectId: subjects[0]?.id ?? "",
  topicId: "",
});

export default function TimetableView({ C, subjects, plan, setPlan, onDelete, onStart }) {
  const narrow = useNarrowLayout();
  const [selectedDate, setSelectedDate] = useState(() => todayKey());
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const dates = useMemo(() => weekDates(selectedDate), [selectedDate]);
  const visibleDates = narrow ? [selectedDate] : dates;
  const selectedSubject = subjects.find((subject) => subject.id === draft?.subjectId);
  const selectedTopic = selectedSubject?.topics?.find((topic) => topic.id === draft?.topicId);
  const labelBlock = (block) => blockLabels(block, subjects).subject;

  const changeDraft = (patch) => {
    setDraft((current) => ({ ...current, ...patch }));
    setError("");
    setMessage("");
  };

  const openNew = () => {
    setDraft(blankDraft(selectedDate, subjects));
    setError("");
    setMessage("");
  };

  const openEdit = (block) => {
    setDraft({
      id: block.id,
      date: block.date,
      startTime: block.startTime,
      durationMinutes: block.durationMinutes,
      subjectId: block.subjectId,
      topicId: block.topicId ?? "",
    });
    setError("");
    setMessage("");
  };

  const saveDraft = (event) => {
    event.preventDefault();
    const cleanDraft = {
      ...draft,
      durationMinutes: Number(draft.durationMinutes),
      topicId: draft.topicId || "",
    };
    const problem = blockProblem(cleanDraft, plan, draft.id, labelBlock);
    if (problem) {
      setError(problem);
      return;
    }

    setPlan((current) =>
      draft.id
        ? updateBlock(current, draft.id, cleanDraft, subjects)
        : addBlock(current, cleanDraft, subjects)
    );
    setSelectedDate(cleanDraft.date);
    setDraft(null);
    setError("");
    setMessage(draft.id ? "Study block updated." : "Study block added.");
  };

  const changeDay = (amount) => {
    setSelectedDate((current) => addDays(current, amount));
    setDraft(null);
    setError("");
    setMessage("");
  };

  const renderBlock = (block) => {
    const labels = blockLabels(block, subjects);
    const start = () => {
      if (!labels.subjectExists || !onStart(block.subjectId, block.topicId ?? null)) {
        setMessage("The timer is unavailable. Finish or reset the current session, then try again.");
      }
    };
    return (
      <article
        key={block.id}
        aria-label={`${block.startTime} ${labels.subject}${labels.topic ? `, ${labels.topic}` : ""}`}
        style={{
          padding: "9px",
          borderRadius: "7px",
          border: `1px solid ${C.bdr2}`,
          borderLeft: `3px solid ${labels.color}`,
          background: C.s1,
          opacity: block.done ? 0.65 : 1,
          minWidth: 0,
        }}
      >
        <div style={{ fontSize: "11px", color: C.muted, fontVariantNumeric: "tabular-nums" }}>
          {block.startTime}–{endTime(block)}
        </div>
        <div style={{ fontWeight: 700, overflowWrap: "anywhere", marginTop: "3px" }}>
          {labels.subject}
        </div>
        {labels.topic && <div style={{ color: C.muted, overflowWrap: "anywhere" }}>{labels.topic}</div>}
        {!labels.subjectExists && (
          <div style={{ color: C.muted, fontSize: "11px", marginTop: "3px" }}>Linked subject was deleted</div>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "5px", marginTop: "8px" }}>
          <button type="button" className="nb" style={buttonStyle(C)} onClick={start} disabled={!labels.subjectExists}>
            Start
          </button>
          <button
            type="button"
            className="nb"
            style={buttonStyle(C)}
            aria-pressed={block.done}
            onClick={() => setPlan((current) => toggleBlockDone(current, block.id))}
          >
            {block.done ? "Mark incomplete" : "Mark complete"}
          </button>
          <button type="button" className="nb" style={buttonStyle(C)} onClick={() => openEdit(block)}>
            Edit
          </button>
          <button
            type="button"
            className="nb"
            style={{ ...buttonStyle(C), color: C.danger || "#f87171" }}
            aria-label={`Delete ${labels.subject} study block`}
            onClick={() => onDelete(block.id, `${labels.subject} block`)}
          >
            Delete
          </button>
        </div>
      </article>
    );
  };

  const renderDay = (date) => {
    const dayBlocks = blocksOn(plan, date);
    const isToday = date === todayKey();
    return (
      <section
        key={date}
        aria-label={dateLabel(date, { weekday: "long", day: "numeric", month: "long" })}
        style={{
          minWidth: 0,
          padding: "9px",
          borderRight: !narrow ? `1px solid ${C.bdr}` : undefined,
          borderBottom: `1px solid ${C.bdr}`,
          background: isToday ? C.s2 : "transparent",
        }}
      >
        <button
          type="button"
          className="nb"
          aria-current={isToday ? "date" : undefined}
          aria-label={`Show ${dateLabel(date, { weekday: "long", day: "numeric", month: "long" })}`}
          onClick={() => setSelectedDate(date)}
          style={{
            width: "100%",
            padding: "5px",
            marginBottom: "7px",
            border: "none",
            borderRadius: "5px",
            background: "transparent",
            color: C.txt,
            textAlign: "left",
            cursor: "pointer",
            font: "inherit",
            fontWeight: 700,
          }}
        >
          <span>{dateLabel(date, { weekday: "short" })}</span>
          <span style={{ display: "block", color: C.muted, fontSize: "11px" }}>
            {dateLabel(date, { day: "numeric", month: "short" })}
          </span>
        </button>
        {dayBlocks.length ? (
          <div style={{ display: "grid", gap: "7px" }}>{dayBlocks.map(renderBlock)}</div>
        ) : (
          <p style={{ color: C.muted, fontSize: "11px", padding: "4px" }}>No study planned</p>
        )}
      </section>
    );
  };

  return (
    <main
      className="timetable-root"
      aria-label={narrow ? "Study timetable daily agenda" : "Study timetable weekly calendar"}
      style={{ flex: "1 1 0", minHeight: 0, overflowY: "auto", padding: "16px", color: C.txt }}
    >
      <div style={{ maxWidth: "1280px", margin: "0 auto", width: "100%" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            marginBottom: "12px",
          }}
        >
          <div>
            <h1 style={{ fontSize: "20px", margin: 0 }}>Timetable</h1>
            <p style={{ color: C.muted, marginTop: "3px" }}>
              Planned study stays separate from your study log.
            </p>
          </div>
          <button
            type="button"
            className="nb"
            style={buttonStyle(C, true)}
            onClick={() => setSelectedDate(todayKey())}
          >
            Today
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
          <button type="button" className="nb" style={buttonStyle(C)} aria-label={`Previous ${narrow ? "day" : "week"}`} onClick={() => changeDay(narrow ? -1 : -7)}>
            ‹
          </button>
          <strong aria-live="polite" style={{ flex: 1, textAlign: "center" }}>
            {narrow
              ? dateLabel(selectedDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
              : `${dateLabel(dates[0], { day: "numeric", month: "short" })} – ${dateLabel(dates[6], { day: "numeric", month: "short", year: "numeric" })}`}
          </strong>
          <button type="button" className="nb" style={buttonStyle(C)} aria-label={`Next ${narrow ? "day" : "week"}`} onClick={() => changeDay(narrow ? 1 : 7)}>
            ›
          </button>
          <button type="button" className="nb" style={buttonStyle(C, true)} onClick={openNew} disabled={!subjects.length}>
            Plan a study block
          </button>
        </div>

        {message && <p role="status" style={{ color: C.muted, marginBottom: "10px" }}>{message}</p>}

        {draft && (
          <form
            onSubmit={saveDraft}
            aria-label={draft.id ? "Edit study block" : "Plan a study block"}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))",
              gap: "10px",
              padding: "12px",
              marginBottom: "12px",
              border: `1px solid ${C.bdr}`,
              borderRadius: "9px",
              background: C.s2,
            }}
          >
            <label style={{ display: "grid", gap: "5px" }}>
              Date
              <input
                type="date"
                required
                value={draft.date}
                onChange={(event) => changeDraft({ date: event.target.value })}
                style={fieldStyle(C)}
              />
            </label>
            <label style={{ display: "grid", gap: "5px" }}>
              Start time
              <input
                type="time"
                required
                value={draft.startTime}
                onChange={(event) => changeDraft({ startTime: event.target.value })}
                style={fieldStyle(C)}
              />
            </label>
            <label style={{ display: "grid", gap: "5px" }}>
              Duration (minutes)
              <input
                type="number"
                min="5"
                max="720"
                step="1"
                required
                value={draft.durationMinutes}
                onChange={(event) => changeDraft({ durationMinutes: event.target.value })}
                style={fieldStyle(C)}
              />
            </label>
            <label style={{ display: "grid", gap: "5px" }}>
              Subject
              <select
                required
                value={draft.subjectId}
                onChange={(event) => changeDraft({ subjectId: event.target.value, topicId: "" })}
                style={fieldStyle(C)}
              >
                {draft.id && !selectedSubject && (
                  <option value={draft.subjectId}>Deleted subject: {plan.find((block) => block.id === draft.id)?.subjectName}</option>
                )}
                {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
              </select>
            </label>
            <label style={{ display: "grid", gap: "5px" }}>
              Topic (optional)
              <select
                value={draft.topicId}
                onChange={(event) => changeDraft({ topicId: event.target.value })}
                style={fieldStyle(C)}
              >
                <option value="">No specific topic</option>
                {draft.topicId && !selectedTopic && (
                  <option value={draft.topicId}>Deleted topic: {plan.find((block) => block.id === draft.id)?.topicName}</option>
                )}
                {(selectedSubject?.topics || []).map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
              </select>
            </label>
            <div style={{ display: "flex", alignItems: "end", gap: "7px" }}>
              <button type="submit" className="nb" style={buttonStyle(C, true)}>Save block</button>
              <button type="button" className="nb" style={buttonStyle(C)} onClick={() => { setDraft(null); setError(""); }}>Cancel</button>
            </div>
            {error && <p role="alert" style={{ gridColumn: "1 / -1", color: "#f87171" }}>{error}</p>}
          </form>
        )}

        {!subjects.length && !plan.some((block) => blocksOn([block], selectedDate).length) && (
          <p style={{ color: C.muted, padding: "12px 0" }}>Add a subject before planning study.</p>
        )}

        <div
          className={narrow ? "timetable-agenda" : "timetable-week"}
          style={{
            display: "grid",
            gridTemplateColumns: narrow ? "minmax(0, 1fr)" : "repeat(7, minmax(0, 1fr))",
            borderTop: `1px solid ${C.bdr}`,
            borderLeft: `1px solid ${C.bdr}`,
            borderRadius: "8px",
            overflow: "hidden",
          }}
        >
          {visibleDates.map(renderDay)}
        </div>
      </div>
    </main>
  );
}
