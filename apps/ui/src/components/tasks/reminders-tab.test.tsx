// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RemindersTab } from "@/components/tasks/reminders-tab";
import { pickOption } from "@/test/pick-option";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const REMINDER = { id: "r1", title: "Pay rent", detail: null, due_at: null, priority: "medium", recurrence: "none", is_completed: false };

describe("RemindersTab", () => {
  it("creates a reminder with due date, priority and repeat from Works controls", async () => {
    const calls = stubBackend({ "GET /api/reminders": { reminders: [], has_more: false }, "POST /api/reminders": { reminder: REMINDER } });
    renderWithApp(<RemindersTab />);
    expect(screen.queryByLabelText("Title")).toBeNull(); // form tertutup sampai tombolnya ditekan (KU-1)
    fireEvent.click(await screen.findByRole("button", { name: "New reminder" }));
    fireEvent.change(await screen.findByLabelText("Title"), { target: { value: "Pay rent" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Due (optional)" }), { target: { value: "2026-11-05 09:30" } });
    fireEvent.blur(screen.getByRole("textbox", { name: "Due (optional)" }));
    pickOption("Priority", "High");
    pickOption("Repeat", "Every month");
    fireEvent.click(screen.getByRole("button", { name: "Add reminder" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/reminders")).toBe(true));
    const body = calls.find((call) => call.key === "POST /api/reminders")?.body as Record<string, unknown>;
    expect(body).toMatchObject({ title: "Pay rent", priority: "high", recurrence: "monthly" });
    expect(body.due_at).toBe(new Date("2026-11-05T09:30").toISOString());
  });

  it("marks a reminder done with the Works checkbox", async () => {
    const calls = stubBackend({ "GET /api/reminders": { reminders: [REMINDER], has_more: false }, "POST /api/reminders/r1/complete": {} });
    renderWithApp(<RemindersTab />);
    fireEvent.click(await screen.findByRole("checkbox", { name: 'Mark "Pay rent" as done' }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/reminders/r1/complete")?.body).toEqual({ is_completed: true }));
  });
});
