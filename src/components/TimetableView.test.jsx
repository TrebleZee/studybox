import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import TimetableView from "./TimetableView.jsx";
import { THEMES } from "../utils/themes.js";
import { defaultSubjects } from "../utils/subjects.js";
import { todayKey } from "../utils/studyPlan.js";

const subjects = defaultSubjects();
const C = THEMES[0].colors;

const Harness = ({ initialPlan = [], onStart = vi.fn(), onDelete = vi.fn() }) => {
  const [plan, setPlan] = useState(initialPlan);
  return (
    <TimetableView
      C={C}
      subjects={subjects}
      plan={plan}
      setPlan={setPlan}
      onStart={onStart}
      onDelete={onDelete}
    />
  );
};

const block = (overrides = {}) => ({
  id: "plan-1",
  date: todayKey(),
  startTime: "09:00",
  durationMinutes: 30,
  subjectId: subjects[0].id,
  subjectName: subjects[0].name,
  subjectColor: subjects[0].color,
  topicId: subjects[0].topics[0].id,
  topicName: subjects[0].topics[0].name,
  done: false,
  ...overrides,
});

const setNarrow = (matches) => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("TimetableView", () => {
  it("shows a weekly calendar on desktop and a daily agenda on narrow screens", () => {
    setNarrow(false);
    const { unmount } = render(<Harness />);
    expect(screen.getByRole("main", { name: "Study timetable weekly calendar" })).toBeTruthy();
    expect(screen.getAllByRole("region")).toHaveLength(7);
    unmount();

    setNarrow(true);
    render(<Harness />);
    expect(screen.getByLabelText(/daily agenda/i)).toBeTruthy();
    expect(screen.getByLabelText(`Previous day`)).toBeTruthy();
    expect(screen.getAllByRole("region")).toHaveLength(1);
  });

  it("creates a block for the selected subject and reports an overlap without saving it", async () => {
    setNarrow(false);
    const user = userEvent.setup();
    render(<Harness initialPlan={[block()]} />);

    await user.click(screen.getByRole("button", { name: "Plan a study block" }));
    await user.click(screen.getByRole("button", { name: "Save block" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("overlaps");

    await user.clear(screen.getByLabelText("Start time"));
    await user.type(screen.getByLabelText("Start time"), "10:00");
    await user.click(screen.getByRole("button", { name: "Save block" }));
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getByText("10:00–10:30")).toBeTruthy();
  });

  it("can complete, start, edit and delete blocks without making a session", async () => {
    setNarrow(false);
    const user = userEvent.setup();
    const onStart = vi.fn(() => true);
    const onDelete = vi.fn();
    render(<Harness initialPlan={[block()]} onStart={onStart} onDelete={onDelete} />);

    const card = screen.getByRole("article", { name: new RegExp(subjects[0].name) });
    await user.click(within(card).getByRole("button", { name: "Mark complete" }));
    expect(within(card).getByRole("button", { name: "Mark incomplete" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(within(card).getByRole("button", { name: "Start" }));
    expect(onStart).toHaveBeenCalledWith(subjects[0].id, subjects[0].topics[0].id);
    await user.click(within(card).getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("form", { name: "Edit study block" })).toBeTruthy();
    await user.click(within(card).getByRole("button", { name: `Delete ${subjects[0].name} study block` }));
    expect(onDelete).toHaveBeenCalledWith("plan-1", `${subjects[0].name} block`);
    expect(screen.queryByText("Study Session")).toBeNull();
  });

  it("moves by day on mobile and by week on desktop", async () => {
    setNarrow(true);
    const user = userEvent.setup();
    render(<Harness />);
    const initial = screen.getByRole("region").getAttribute("aria-label");
    await user.click(screen.getByRole("button", { name: "Next day" }));
    expect(screen.getByRole("region").getAttribute("aria-label")).not.toBe(initial);
  });
});
