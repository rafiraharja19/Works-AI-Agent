// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsSection } from "@/components/settings/notifications-section";
import type { DesktopSettings } from "@/lib/api";
import { stubBackend } from "@/test/render";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";

const EVENTS = { completed: true, failed: true, needs_approval: true, missed: true, response_done: true, needs_answer: true, background_done: true, reminder: true, inbox: false, update: true };

function setup(overrides: Partial<DesktopSettings> = {}) {
  let telegram = true;
  const calls = stubBackend({
    "GET /api/ui-settings": () => ({ notify_telegram: telegram }),
    "PUT /api/ui-settings": (init?: RequestInit) => ((telegram = JSON.parse(String(init?.body)).notify_telegram), { notify_telegram: telegram }),
  });
  let settings: DesktopSettings = {
    autostart: false, startInTray: true, keepRunningOnClose: true, notifications: true, notifyEvents: { ...EVENTS }, allowRemoteImages: false,
    notifyOnlyUnfocused: true, notifySound: false, quietHours: { enabled: false, from: "22:00", to: "07:00" }, keepAwake: false, ...overrides,
  };
  const setSettings = vi.fn(async (patch: Record<string, unknown>) => {
    const { notifyEvents, quietHours, ...rest } = patch as { notifyEvents?: object; quietHours?: object };
    settings = { ...settings, ...rest, notifyEvents: { ...settings.notifyEvents, ...notifyEvents }, quietHours: { ...settings.quietHours, ...quietHours } } as DesktopSettings;
    return { settings, startup: "off", packaged: false, version: "1", platform: "win32" };
  });
  const getSettings = vi.fn(async () => ({ settings, startup: "off", packaged: false, version: "1", platform: "win32" }));
  (window as unknown as { works: unknown }).works = { desktop: { getSettings, setSettings } };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NotificationsSection />
    </QueryClientProvider>,
  );
  return { setSettings, calls };
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
});

describe("NotificationsSection", () => {
  it("saves the Telegram switch to the backend automatically with a toast", async () => {
    const { setSettings, calls } = setup();
    fireEvent.click(await screen.findByRole("switch", { name: "Telegram notifications" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/ui-settings")?.body).toEqual({ notify_telegram: false }));
    expect(setSettings).not.toHaveBeenCalled(); // saklar Telegram ada di backend, bukan di pengaturan desktop
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Saved"));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Telegram notifications" }).getAttribute("aria-checked")).toBe("false"));
  });

  it("hides From/To until quiet hours is on, then saves the range", async () => {
    const { setSettings } = setup();
    expect((await screen.findByRole("switch", { name: "Quiet hours" })).getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByRole("combobox", { name: "Quiet hours from" })).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Quiet hours" }));
    expect(setSettings).toHaveBeenCalledWith({ quietHours: { enabled: true } });
    const from = await screen.findByRole("combobox", { name: "Quiet hours from" });
    expect(from.textContent).toContain("22:00");
    expect(screen.getByRole("combobox", { name: "Quiet hours to" }).textContent).toContain("07:00");
    fireEvent.click(from);
    fireEvent.click(await screen.findByRole("option", { name: "23:30" }));
    expect(setSettings).toHaveBeenLastCalledWith({ quietHours: { from: "23:30" } });
  });

  it("saves a category switch under notifyEvents", async () => {
    const { setSettings } = setup();
    fireEvent.click(await screen.findByRole("switch", { name: "Finished responses" }));
    expect(setSettings).toHaveBeenCalledWith({ notifyEvents: { response_done: false } });
  });

  it("dims dependent groups when desktop notifications are off but keeps the master and Telegram usable", async () => {
    setup({ notifications: false });
    const master = await screen.findByRole("switch", { name: "Desktop notifications" });
    await waitFor(() => expect((screen.getByRole("switch", { name: "Telegram notifications" }) as HTMLButtonElement).disabled).toBe(false));
    expect(master.getAttribute("aria-checked")).toBe("false");
    expect(master.closest("[data-off]")!.getAttribute("data-off")).toBe("true");
    expect((screen.getByRole("switch", { name: "Telegram notifications" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
