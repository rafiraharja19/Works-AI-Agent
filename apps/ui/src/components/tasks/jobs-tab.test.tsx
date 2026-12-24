// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JobsTab } from "@/components/tasks/jobs-tab";
import { pickOption } from "@/test/pick-option";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BACKEND = { "GET /api/schedule/jobs": { jobs: [] }, "GET /api/schedule/notify-channels": { channels: [] } };

async function openForm() {
  const calls = stubBackend({ ...BACKEND, "POST /api/schedule/jobs": { id: "j1" } });
  renderWithApp(<JobsTab />);
  fireEvent.click(await screen.findByRole("button", { name: "New scheduled task" }));
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Morning" } });
  fireEvent.change(screen.getByLabelText(/What should Works do/), { target: { value: "Summarize" } });
  return calls;
}

describe("JobsTab schedule controls", () => {
  it("keeps Create disabled until the one-time date is filled", async () => {
    const calls = await openForm();
    pickOption("Repeat", "Once");
    const create = screen.getByRole("button", { name: "Create task" }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "When" }), { target: { value: "2026-11-05 09:30" } });
    fireEvent.blur(screen.getByRole("textbox", { name: "When" }));
    expect(create.disabled).toBe(false);
    fireEvent.click(create);
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/schedule/jobs")).toBe(true));
    expect(calls.find((call) => call.key === "POST /api/schedule/jobs")?.body).toMatchObject({ schedule_kind: "once" });
  });

  it("takes a daily time from the time field and a catch-up choice", async () => {
    const calls = await openForm();
    pickOption("Repeat", "Every day");
    fireEvent.change(screen.getByRole("textbox", { name: "Time" }), { target: { value: "07:15" } });
    fireEvent.blur(screen.getByRole("textbox", { name: "Time" }));
    pickOption("If the app was off at that time", "Skip it (only note it)");
    fireEvent.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/schedule/jobs")).toBe(true));
    expect(calls.find((call) => call.key === "POST /api/schedule/jobs")?.body).toMatchObject({ schedule_kind: "daily", catch_up: "skip" });
  });
});

describe("JobsTab row actions (T-01, KU-1)", () => {
  const JOB = { id: "j1", name: "Morning", instruction: "Summarize", schedule_kind: "daily", schedule_spec: { time: "09:00" }, status: "active", catch_up: "skip", max_seconds: 600, max_steps: 10, notify: {}, next_run_at: null, last_run_at: null };

  it("keeps Run now and Pause on the row; Edit, History and Delete live in the ⋯ menu", async () => {
    stubBackend({ "GET /api/schedule/jobs": { jobs: [JOB] }, "GET /api/schedule/notify-channels": { channels: [] } });
    renderWithApp(<JobsTab />);
    await screen.findByText("Morning");
    expect(screen.getByRole("button", { name: "Run now" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    for (const name of ["Edit", "History", "Delete"]) expect(screen.queryByRole("button", { name })).toBeNull();
    fireEvent.pointerDown(screen.getByRole("button", { name: "More actions for Morning" }), { button: 0, ctrlKey: false });
    for (const name of ["Edit…", "History", "Delete…"]) expect(await screen.findByRole("menuitem", { name })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit…" }));
    expect(await screen.findByLabelText("Name")).toBeTruthy();
  });

  it("has a single primary button", async () => {
    stubBackend({ "GET /api/schedule/jobs": { jobs: [JOB] }, "GET /api/schedule/notify-channels": { channels: [] } });
    renderWithApp(<JobsTab />);
    await screen.findByText("Morning");
    expect(screen.getAllByRole("button", { name: "New scheduled task" })).toHaveLength(1);
  });
});

describe("JobsTab Full access (31d.2)", () => {
  it("offers Full access, warns about it, and sends it with the new task", async () => {
    const calls = await openForm();
    pickOption("Repeat", "Every day");
    fireEvent.change(screen.getByRole("textbox", { name: "Time" }), { target: { value: "07:15" } });
    fireEvent.blur(screen.getByRole("textbox", { name: "Time" }));
    pickOption("How it works unattended", "Full access: never ask");
    expect(screen.getByText(/never asks before acting/)).toBeTruthy();
    expect(screen.queryByText(/wait for your approval/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/schedule/jobs")).toBe(true));
    expect(calls.find((call) => call.key === "POST /api/schedule/jobs")?.body).toMatchObject({ mode: "full_access" });
  });
});
