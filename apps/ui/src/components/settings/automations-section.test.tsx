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
    expect(screen.getByText(/Also in the tray menu, and as \/pause in Telegram and WhatsApp/)).toBeTruthy();
    await waitFor(() => expect((box as HTMLButtonElement).disabled).toBe(false)); // sampai setelan terbaca
    fireEvent.click(box);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/ui-settings")?.body).toEqual({ automation_paused: true }));
    expect(await screen.findByText(/Tasks that are already running continue/)).toBeTruthy();
    expect((await screen.findByRole("switch", { name: "Pause automations" })).getAttribute("aria-checked")).toBe("true");
  });

  it("keeps the forms closed and has no 'moved from' notes", async () => {
    stubBackend({ ...BACKEND, "GET /api/ui-settings": { automation_paused: false } });
    renderWithApp(<AutomationsSection />);
    await screen.findByRole("switch", { name: "Pause automations" });
    await screen.findByRole("switch", { name: "Check in the background" });
    expect(screen.queryByText(/moved from/)).toBeNull();
    for (const label of ["Name", "Check every (minutes)", "Command", "What should the agent do?"]) expect(screen.queryByLabelText(label)).toBeNull();
    for (const name of ["Add webhook", "Customize", "Add hook"]) expect(screen.getByRole("button", { name }).getAttribute("aria-expanded")).toBe("false");
  });
});
