// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkflowsTab } from "@/components/tasks/workflows-tab";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const STEPS = [
  { id: "research", type: "agent", instruction: "Find articles." },
  { id: "check", type: "approval", message: "Continue?" },
];
const WORKFLOW = { id: "w1", name: "Weekly research", steps: STEPS, created_at: "2026-10-25T00:00:00+00:00", updated_at: "2026-10-25T00:00:00+00:00" };
const LIST = { workflows: [WORKFLOW], max_steps: 20 };
const run = (status: string, over: Record<string, unknown> = {}) => ({
  id: "r1", workflow_id: "w1", name: "Weekly research", status, current_step: 1, conversation_id: "c1", error: null, created_at: "2026-10-25T01:00:00+00:00", updated_at: "2026-10-25T01:00:00+00:00", finished_at: null, steps: STEPS,
  results: [{ id: "research", status: "completed" }, { id: "check", status: "waiting", message: "Continue to write the summary?" }], ...over,
});

describe("Workflows tab", () => {
  it("lists workflows and runs one with an input", async () => {
    const calls = stubBackend({ "GET /api/workflows": LIST, "GET /api/workflows/runs": { runs: [] }, "POST /api/workflows/w1/run": run("running") });
    renderWithApp(<WorkflowsTab />);
    expect(await screen.findByText("Weekly research")).toBeTruthy();
    expect(screen.getByText("2 steps")).toBeTruthy();
    expect(screen.getByText("Nothing has run yet.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Input for Weekly research"), { target: { value: "gold prices" } });
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/workflows/w1/run")?.body).toEqual({ input: "gold prices" }));
  });

  it("shows a run waiting for approval with its message and lets you approve or reject", async () => {
    const calls = stubBackend({ "GET /api/workflows": LIST, "GET /api/workflows/runs": { runs: [run("waiting")] }, "POST /api/workflows/runs/r1/approve": run("running") });
    renderWithApp(<WorkflowsTab />);
    expect(await screen.findByText("Waiting for you")).toBeTruthy();
    expect(screen.getByText("Continue to write the summary?")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open conversation" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/workflows/runs/r1/approve")).toBe(true));
  });

  it("explains a run paused by a restart and offers Resume", async () => {
    const calls = stubBackend({ "GET /api/workflows": LIST, "GET /api/workflows/runs": { runs: [run("paused", { error: "backend_restarted" })] }, "POST /api/workflows/runs/r1/resume": run("running") });
    renderWithApp(<WorkflowsTab />);
    expect(await screen.findByText(/Works was restarted while this was running/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/workflows/runs/r1/resume")).toBe(true));
  });

  it("offers no actions for a finished run", async () => {
    stubBackend({ "GET /api/workflows": LIST, "GET /api/workflows/runs": { runs: [run("completed")] } });
    renderWithApp(<WorkflowsTab />);
    expect(await screen.findByText("Finished")).toBeTruthy();
    for (const name of ["Approve", "Resume", "Cancel"]) expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("creates a workflow from structured steps (no JSON): validates first, then sends the steps", async () => {
    const calls = stubBackend({ "GET /api/workflows": { workflows: [], max_steps: 20 }, "GET /api/workflows/runs": { runs: [] }, "POST /api/workflows": WORKFLOW });
    renderWithApp(<WorkflowsTab />);
    fireEvent.click(await screen.findByRole("button", { name: "New workflow" }));
    expect(screen.queryByLabelText(/Steps \(JSON\)/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Weekly research" } });
    fireEvent.click(screen.getByRole("button", { name: "Create workflow" }));
    expect(await screen.findByText("Step 1: write an instruction.")).toBeTruthy(); // langkah kosong ditolak sebelum memanggil backend
    expect(calls.some((call) => call.key === "POST /api/workflows")).toBe(false);
    fireEvent.change(screen.getByLabelText("Step 1 instruction"), { target: { value: "Find articles." } });
    fireEvent.click(screen.getByRole("button", { name: "Add step" }));
    fireEvent.change(screen.getByLabelText("Step 2 instruction"), { target: { value: "Summarize {{steps.step-1.output}}" } });
    fireEvent.click(screen.getByRole("button", { name: "Create workflow" }));
    await waitFor(() =>
      expect(calls.find((call) => call.key === "POST /api/workflows")?.body).toEqual({
        name: "Weekly research",
        steps: [
          { id: "step-1", type: "agent", instruction: "Find articles." },
          { id: "step-2", type: "agent", instruction: "Summarize {{steps.step-1.output}}" },
        ],
      }),
    );
  });

  it("edits an existing workflow as rows: type, text, id; remove a step; duplicate ids are reported", async () => {
    const calls = stubBackend({ "GET /api/workflows": LIST, "GET /api/workflows/runs": { runs: [] }, "PUT /api/workflows/w1": WORKFLOW });
    renderWithApp(<WorkflowsTab />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect((screen.getByLabelText("Step 1 instruction") as HTMLInputElement).value).toBe("Find articles.");
    expect((screen.getByLabelText("Step 2 question") as HTMLInputElement).value).toBe("Continue?");
    fireEvent.change(screen.getByLabelText("Step 2 id"), { target: { value: "research" } });
    fireEvent.click(screen.getByRole("button", { name: "Save workflow" }));
    expect(await screen.findByText("Step 2: the id research is used twice.")).toBeTruthy();
    expect(calls.some((call) => call.key === "PUT /api/workflows/w1")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Remove step 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Save workflow" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/workflows/w1")?.body).toEqual({ name: "Weekly research", steps: [STEPS[0]] }));
  });

  it("steps can be reordered with the keyboard handle (Space, arrow, Space)", async () => {
    const calls = stubBackend({ "GET /api/workflows": LIST, "GET /api/workflows/runs": { runs: [] }, "PUT /api/workflows/w1": WORKFLOW });
    renderWithApp(<WorkflowsTab />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const handle = screen.getByRole("button", { name: "Reorder step 1" });
    fireEvent.keyDown(handle, { key: " " });
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    fireEvent.keyDown(handle, { key: " " });
    expect((screen.getByLabelText("Step 1 question") as HTMLInputElement).value).toBe("Continue?");
    fireEvent.click(screen.getByRole("button", { name: "Save workflow" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/workflows/w1")?.body).toEqual({ name: "Weekly research", steps: [STEPS[1], STEPS[0]] }));
  });
});
