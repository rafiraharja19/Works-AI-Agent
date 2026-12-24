// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutomationsSection } from "@/components/settings/automations-section";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BACKEND = {
  "GET /api/hooks": { hooks: [], rate_limit_per_minute: 30 },
  "GET /api/proactive": { enabled: false, interval_minutes: 60, start_hour: 8, end_hour: 21, last_check: null, last_result: null },
  "GET /api/tool-hooks": { enabled: false, hooks: [] },
  "GET /api/schedule/jobs": { jobs: [] },
};

describe("Automations pane (22.6-b)", () => {
  it("shows the pause switch first, off by default, and pauses with one call", async () => {
    let paused = false;
    const calls = stubBackend({
      ...BACKEND,
      "GET /api/ui-settings": () => ({ automation_paused: paused, automation_paused_since: null }),
      "PUT /api/ui-settings": () => ((paused = true), { automation_paused: true }),
    });
    renderWithApp(<AutomationsSection />);
    const box = await screen.findByRole("switch", { name: "Pause automations" });
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/and background programs started in Full access, in one step\. Also in the tray menu, and as \/pause in Telegram and WhatsApp/)).toBeTruthy();
    await waitFor(() => expect((box as HTMLButtonElement).disabled).toBe(false)); // sampai setelan terbaca
    fireEvent.click(box);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/ui-settings")?.body).toEqual({ automation_paused: true }));
    expect(await screen.findByText(/Running Full access tasks are stopped, and so are background programs started in Full access\./)).toBeTruthy();
    expect((await screen.findByRole("switch", { name: "Pause automations" })).getAttribute("aria-checked")).toBe("true");
  });

  it("keeps the forms closed and has no 'moved from' notes", async () => {
    stubBackend({ ...BACKEND, "GET /api/ui-settings": { automation_paused: false } });
    renderWithApp(<AutomationsSection />);
    await screen.findByRole("switch", { name: "Pause automations" });
    await screen.findByRole("switch", { name: "Check in the background" });
    expect(screen.queryByText(/moved from/)).toBeNull();
    for (const label of ["Name", "Check every (minutes)", "Command", "What should Works do?"]) expect(screen.queryByLabelText(label)).toBeNull();
    for (const name of ["Add app trigger", "Customize", "Add hook"]) expect(screen.getByRole("button", { name }).getAttribute("aria-expanded")).toBe("false");
  });

  it("while paused: 'Paused since' with the time, a Paused badge on affected rows, and overdue schedules say they run once after resume", async () => {
    const hour = 3_600_000;
    stubBackend({
      ...BACKEND,
      "GET /api/ui-settings": { automation_paused: true, automation_paused_since: new Date(Date.now() - 2 * hour).toISOString() },
      "GET /api/schedule/jobs": { jobs: [{ id: "j1", name: "Morning brief", status: "active", catch_up: "run_once", schedule_kind: "interval", schedule_spec: { every_minutes: 60 }, next_run_at: new Date(Date.now() - hour).toISOString() }] },
      "GET /api/hooks": { hooks: [{ id: "abcdEFGH12", name: "GitHub issues", instruction: "x", enabled: true, last_triggered_at: null, last_status: null, trigger_count: 0, path: "/api/hooks/abcdEFGH12" }], rate_limit_per_minute: 30 },
    });
    renderWithApp(<AutomationsSection />);
    expect(await screen.findByText(/Paused since /)).toBeTruthy();
    expect(await screen.findByText(/runs once after you resume/)).toBeTruthy();
    expect(await screen.findByText(/Callers get “Works is paused”/)).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText("Paused").length).toBe(3)); // jadwal, webhook, proactive
  });

  it("shows no Paused badges while running", async () => {
    stubBackend({ ...BACKEND, "GET /api/ui-settings": { automation_paused: false, automation_paused_since: null } });
    renderWithApp(<AutomationsSection />);
    await screen.findByRole("switch", { name: "Check in the background" });
    expect(screen.queryByText("Paused")).toBeNull();
  });
});
