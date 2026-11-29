import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { goTo, renderApp } from "./test/helpers.jsx";
import { defaultSubjects } from "./utils/subjects.js";

vi.mock("./utils/specImport.js", () => ({
  extractPdfText: vi.fn(),
  inferExamBoard: vi.fn(),
  inferSubjectName: vi.fn(),
  generateSubjectDraftFromPdfText: vi.fn(),
}));

describe("timetable app integration", () => {
  it("persists planned blocks without changing sessions or game, including when started on the timer", async () => {
    localStorage.setItem("sb-subjects", JSON.stringify(defaultSubjects()));
    localStorage.setItem("sb-sessions", JSON.stringify([]));
    localStorage.setItem("sb-game", JSON.stringify({ currentStreak: 0, longestStreak: 0, totalXP: 0 }));
    const user = userEvent.setup();
    renderApp();

    await waitFor(() => expect(localStorage.getItem("sb-game")).not.toBeNull());
    const sessionsBefore = localStorage.getItem("sb-sessions");
    const gameBefore = localStorage.getItem("sb-game");

    await goTo(user, "Timetable");
    await user.click(screen.getByRole("button", { name: "Plan a study block" }));
    await user.click(screen.getByRole("button", { name: "Save block" }));
    expect(await screen.findByText("Study block added.")).toBeTruthy();

    const plan = JSON.parse(localStorage.getItem("sb-study-plan"));
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ subjectId: defaultSubjects()[0].id, done: false });

    const block = screen.getByRole("article", { name: new RegExp(defaultSubjects()[0].name) });
    await user.click(within(block).getByRole("button", { name: "Mark complete" }));
    expect(JSON.parse(localStorage.getItem("sb-study-plan"))[0].done).toBe(true);

    await user.click(within(block).getByRole("button", { name: "Start" }));
    expect(JSON.parse(localStorage.getItem("sb-study-plan"))[0].done).toBe(true);
    expect(localStorage.getItem("sb-sessions")).toBe(sessionsBefore);
    expect(localStorage.getItem("sb-game")).toBe(gameBefore);
  });
});
