// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JobForm } from "@/components/tasks/jobs-tab";
import { pickOption } from "@/test/pick-option";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BACKEND = { "GET /api/schedule/jobs": { jobs: [] }, "GET /api/schedule/notify-channels": { channels: [] } };

async function openForm() {
  const calls = stubBackend({ ...BACKEND, "POST /api/schedule/jobs": { id: "j1" } });
  renderWithApp(<JobForm onDone={() => undefined} />);
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Morning" } });
  fireEvent.change(screen.getByLabelText(/What should Works do/), { target: { value: "Summarize" } });
  return calls;
}

describe("JobForm schedule controls", () => {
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

describe("JobForm Full access (31d.2)", () => {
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
