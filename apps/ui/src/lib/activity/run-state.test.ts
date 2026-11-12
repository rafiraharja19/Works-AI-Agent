import { describe, expect, it } from "vitest";
import type { ToolActivityItem } from "@/lib/activity/model";
import { parseBackgroundUpdate, parseGoalUpdate, parseTodoItems, taskStatusPatch, upsertBackground } from "@/lib/activity/run-state";

const running: ToolActivityItem = { id: "a", name: "run_shell", kind: "shell", summary: "Run ls", status: "running" };

describe("frame keadaan giliran (14b.9a)", () => {
  it("todo: butir rusak dibuang dan bukan daftar menghasilkan null", () => {
    expect(parseTodoItems([{ content: "a", status: "pending" }, { content: "", status: "pending" }, { content: "b", status: "weird" }, 3])).toEqual([{ content: "a", status: "pending" }]);
    expect(parseTodoItems([])).toEqual([]);
    expect(parseTodoItems("x")).toBeNull();
  });

  it("goal: field wajib phase; angka bawaan 0", () => {
    expect(parseGoalUpdate({ phase: "active", step: 2, max_steps: 5, reason: "r" })).toEqual({ phase: "active", step: 2, maxSteps: 5, reason: "r" });
    expect(parseGoalUpdate({ phase: "active" })).toEqual({ phase: "active", step: 0, maxSteps: 0, reason: "" });
    expect(parseGoalUpdate({ step: 1 })).toBeNull();
  });

  it("background: id sama memperbarui di tempat, id baru ditambahkan", () => {
    const first = parseBackgroundUpdate({ id: "b", title: "t", status: "running" });
    expect(first).toEqual({ id: "b", title: "t", status: "running" });
    expect(parseBackgroundUpdate({ title: "tanpa id" })).toBeNull();
    const list = upsertBackground([first!], { id: "b", title: "t", status: "completed" });
    expect(list).toEqual([{ id: "b", title: "t", status: "completed" }]);
    expect(upsertBackground(list, { id: "c", title: "", status: "running" })).toHaveLength(2);
  });
});

describe("taskStatusPatch", () => {
  it("cancelled → cancelled + aktivitas yang berjalan ditutup", () => {
    expect(taskStatusPatch({ status: "cancelled" }, { text: "", toolActivity: [running] })).toMatchObject({
      streaming: false,
      cancelled: true,
      streamStatus: "cancelled",
      toolActivity: [{ id: "a", status: "cancelled" }],
    });
  });

  it("budget_exceeded dan interrupted → interrupted dengan catatan server", () => {
    expect(taskStatusPatch({ status: "budget_exceeded", message: "limit" }, { text: "sebagian" })).toMatchObject({ streamStatus: "interrupted", errorMessage: "limit" });
    expect(taskStatusPatch({ status: "interrupted" }, { text: "" })).toMatchObject({ streamStatus: "interrupted" });
  });

  it("status tak dikenal menutup giliran dengan aman (N14b-85)", () => {
    const patch = taskStatusPatch({ status: "teleported" }, { text: "sebagian", toolActivity: [running] });
    expect(patch).toMatchObject({ streaming: false, reconnecting: false, streamStatus: "interrupted", toolActivity: [{ id: "a", status: "cancelled" }] });
    expect(taskStatusPatch({}, undefined)).toMatchObject({ streaming: false, streamStatus: "interrupted" });
  });

  it("failed: teks parsial dipertahankan; tanpa parsial pesan menjadi galat", () => {
    expect(taskStatusPatch({ status: "failed", message: "boom" }, { text: "sebagian" })).toMatchObject({ streamStatus: "failed", errorMessage: "boom" });
    const bare = taskStatusPatch({ status: "failed", message: "boom" }, { text: "  " });
    expect(bare).toMatchObject({ streamStatus: "failed", error: true, text: "boom" });
    expect(bare).not.toHaveProperty("errorMessage");
  });

});

describe("subagent_activity (9c)", () => {
  it("diurai dengan bawaan aman dan di-upsert per run_id", async () => {
    const { parseSubagentActivity, upsertSubagent } = await import("@/lib/activity/run-state");
    const first = parseSubagentActivity({ run_id: "r1", profile: "coder", status: "running", tokens: 10 });
    expect(first).toEqual({ runId: "r1", profile: "coder", status: "running", tokens: 10 });
    expect(parseSubagentActivity({ run_id: "r2" })).toEqual({ runId: "r2", profile: "subagent", status: "completed", tokens: null });
    expect(parseSubagentActivity({ profile: "x" })).toBeNull();
    const list = upsertSubagent([first!], { runId: "r1", profile: "coder", status: "completed", tokens: 99 });
    expect(list).toEqual([{ runId: "r1", profile: "coder", status: "completed", tokens: 99 }]);
    expect(upsertSubagent(list, { runId: "r2", profile: "x", status: "running", tokens: null })).toHaveLength(2);
  });
});
