// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JobsTab } from "@/components/tasks/jobs-tab";
import { RemindersTab } from "@/components/tasks/reminders-tab";
import { WorkflowsTab } from "@/components/tasks/workflows-tab";
import { LIST_TOOLBAR_MIN, matchText } from "@/lib/list-filter";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const many = <T,>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i + 1));
const job = (i: number) => ({
  id: `j${i}`, name: i === 3 ? "Laporan mingguan" : `Tugas ${i}`, instruction: i === 5 ? "ringkas berita emas" : "kerjakan", schedule_kind: "daily", schedule_spec: { time: "09:00" }, status: i % 4 === 0 ? "paused" : "active",
  catch_up: "skip", max_seconds: 600, max_steps: 10, notify: {}, next_run_at: null, last_run_at: null,
});
const reminder = (i: number) => ({ id: `r${i}`, title: i === 2 ? "Bayar sewa" : `Pengingat ${i}`, detail: i === 7 ? "ke notaris" : null, category: null, due_at: null, is_completed: i % 3 === 0, completed_at: null, priority: "medium", recurrence: "none", tags: [], created_at: "2026-11-01T00:00:00Z" });
const wf = (i: number) => ({ id: `w${i}`, name: i === 4 ? "Riset emas" : `Alur ${i}`, steps: [{ id: "a", type: "agent", instruction: "x" }], created_at: "t", updated_at: "t" });
const run = (i: number) => ({ id: `ru${i}`, workflow_id: "w1", name: i === 2 ? "Riset emas" : `Alur ${i}`, status: i % 2 ? "completed" : "failed", current_step: 0, conversation_id: null, error: null, created_at: "2026-11-01T00:00:00Z", updated_at: "t", finished_at: null, steps: [], results: [] });

describe("matchText", () => {
  it("tanpa needle cocok; huruf kecil; null diabaikan", () => {
    expect(matchText("", "x")).toBe(true);
    expect(matchText("emas", "Berita EMAS".toLowerCase(), null)).toBe(true);
    expect(matchText("emas", "perak", undefined)).toBe(false);
  });
});

describe("Tasks › Scheduled: cari + status (L3.7c)", () => {
  it("tanpa kolom cari bila baris ≤ 10", async () => {
    stubBackend({ "GET /api/schedule/jobs": { jobs: many(LIST_TOOLBAR_MIN, job) }, "GET /api/schedule/notify-channels": { channels: [] } });
    renderWithApp(<JobsTab />);
    expect(await screen.findByText("Tugas 1")).toBeTruthy();
    expect(screen.queryByRole("searchbox", { name: "Search scheduled tasks" })).toBeNull();
  });

  it("> 10 baris: cari nama/instruksi, filter status, hitungan N of M, No results", async () => {
    stubBackend({ "GET /api/schedule/jobs": { jobs: many(12, job) }, "GET /api/schedule/notify-channels": { channels: [] } });
    renderWithApp(<JobsTab />);
    const box = await screen.findByRole("searchbox", { name: "Search scheduled tasks" });
    expect(screen.getByText("12 of 12")).toBeTruthy();
    fireEvent.change(box, { target: { value: "mingguan" } });
    expect(screen.getByText("1 of 12")).toBeTruthy();
    expect(screen.getByText("Laporan mingguan")).toBeTruthy();
    fireEvent.change(box, { target: { value: "berita emas" } }); // cocok di instruksi
    expect(screen.getByText("Tugas 5")).toBeTruthy();
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.pointerDown(screen.getByRole("button", { name: "Status" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Paused" }));
    expect(screen.getByText("3 of 12")).toBeTruthy(); // i = 4, 8, 12
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText("No results")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New scheduled task" })).toBeTruthy();
  });
});

describe("Tasks › Reminders: cari + status (L3.7c)", () => {
  it("> 10: cari judul/detail dan filter To do / Done", async () => {
    stubBackend({ "GET /api/reminders": { reminders: many(12, reminder), has_more: false } });
    renderWithApp(<RemindersTab />);
    const box = await screen.findByRole("searchbox", { name: "Search reminders" });
    expect(screen.getByText("12 of 12")).toBeTruthy();
    fireEvent.change(box, { target: { value: "notaris" } });
    expect(screen.getByText("1 of 12")).toBeTruthy();
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.pointerDown(screen.getByRole("button", { name: "Status" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Done" }));
    expect(screen.getByText("4 of 12")).toBeTruthy(); // i = 3, 6, 9, 12
    expect(screen.getByText("No open reminders.")).toBeTruthy();
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getAllByText("No results").length).toBeGreaterThan(0);
  });
});

describe("Tasks › Workflows: cari workflow dan run + status run (L3.7c)", () => {
  it("> 10 workflow: cari nama; > 10 run: cari + filter status", async () => {
    stubBackend({ "GET /api/workflows": { workflows: many(12, wf), max_steps: 20 }, "GET /api/workflows/runs": { runs: many(12, run) } });
    renderWithApp(<WorkflowsTab />);
    const wfBox = await screen.findByRole("searchbox", { name: "Search workflows" });
    fireEvent.change(wfBox, { target: { value: "riset" } });
    expect(screen.getAllByText("1 of 12").length).toBeGreaterThan(0);
    fireEvent.change(wfBox, { target: { value: "zzz" } });
    expect(screen.getAllByText("No results").length).toBeGreaterThan(0);
    const runBox = screen.getByRole("searchbox", { name: "Search runs" });
    fireEvent.pointerDown(screen.getAllByRole("button", { name: "Status" })[0]!, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Failed" }));
    expect(screen.getByText("6 of 12")).toBeTruthy(); // i genap
    fireEvent.change(runBox, { target: { value: "riset" } });
    expect(screen.getByText("1 of 12")).toBeTruthy();
  });
});
