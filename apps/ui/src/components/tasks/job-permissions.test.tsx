// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JobPermissions } from "@/components/tasks/job-permissions";
import type { ScheduleJob } from "@/lib/tasks-api";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const JOB = { id: "j1", name: "Sort", instruction: "sort", mode: "manual" } as unknown as ScheduleJob;
const ENVELOPE = { read_folders: ["d:\\downloads"], write_folders: ["d:\\downloads", "d:\\sorted"], tools: ["list_dir", "move_files"], shell_patterns: [], max_actions: 200 };
const HASH = "a".repeat(64);

describe("Job permissions", () => {
  it("starts empty with a clear explanation and no approve button", async () => {
    stubBackend({ "GET /api/schedule/jobs/j1/envelope": { envelope: null, hash: null, approved: false, approved_at: null, summary: null } });
    renderWithApp(<JobPermissions job={JOB} />);
    expect(await screen.findByText("Not set")).toBeTruthy();
    expect(screen.getByText(/Approve once, in advance/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve permissions" })).toBeNull();
  });

  it("saves the draft for review, then approves exactly the hash it was shown", async () => {
    let saved = false;
    const calls = stubBackend({
      "GET /api/schedule/jobs/j1/envelope": () => (saved ? { envelope: ENVELOPE, hash: HASH, approved: false, approved_at: null, summary: "This job may read d:\\downloads; at most 200 actions per run." } : { envelope: null, hash: null, approved: false, approved_at: null, summary: null }),
      "PUT /api/schedule/jobs/j1/envelope": () => {
        saved = true;
        return { envelope: ENVELOPE, hash: HASH, approved: false, approved_at: null, summary: "x" };
      },
      "POST /api/schedule/jobs/j1/envelope/approve": { envelope: ENVELOPE, hash: HASH, approved: true, approved_at: "2026-10-28T00:00:00+00:00", summary: "x" },
    });
    renderWithApp(<JobPermissions job={JOB} />);
    fireEvent.click(await screen.findByRole("button", { name: "Use “Sort files” template" }));
    fireEvent.change(screen.getByPlaceholderText("D:\\Downloads"), { target: { value: "d:\\downloads" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/schedule/jobs/j1/envelope")).toBe(true));
    expect(await screen.findByText("Waiting for your approval")).toBeTruthy();
    expect(screen.getByTestId("envelope-summary").textContent).toMatch(/at most 200 actions per run/);
    fireEvent.click(screen.getByRole("button", { name: "Approve permissions" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/schedule/jobs/j1/envelope/approve" && (call.body as { hash: string }).hash === HASH)).toBe(true));
  });

  it("shows Approved when the stored approval still matches", async () => {
    stubBackend({ "GET /api/schedule/jobs/j1/envelope": { envelope: ENVELOPE, hash: HASH, approved: true, approved_at: "2026-10-28T00:00:00+00:00", summary: "ok" } });
    renderWithApp(<JobPermissions job={JOB} />);
    expect(await screen.findByText("Approved")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve permissions" })).toBeNull();
  });

  it("offers the command box only when running commands is selected", async () => {
    stubBackend({ "GET /api/schedule/jobs/j1/envelope": { envelope: ENVELOPE, hash: HASH, approved: false, approved_at: null, summary: "ok" } });
    renderWithApp(<JobPermissions job={JOB} />);
    expect(screen.queryByText("Commands it may run")).toBeNull();
    fireEvent.click(await screen.findByLabelText("Run commands"));
    expect(screen.getByText("Commands it may run")).toBeTruthy();
  });

  it("adds a typed folder as a new line on Enter (L3.13a); approval still needs Review", async () => {
    stubBackend({ "GET /api/schedule/jobs/j1/envelope": { envelope: null, hash: null, approved: false, approved_at: null, summary: null } });
    renderWithApp(<JobPermissions job={JOB} />);
    const add = (await screen.findByLabelText("Add a folder it may read")) as HTMLInputElement;
    add.focus();
    fireEvent.change(add, { target: { value: "d:/docs" } });
    fireEvent.keyDown(add, { key: "Enter" });
    await waitFor(() => expect((screen.getByLabelText(/^Folders it may read/) as HTMLTextAreaElement).value).toBe("d:/docs"));
    expect(add.value).toBe("");
    expect(screen.queryByRole("button", { name: "Approve permissions" })).toBeNull();
  });
});
