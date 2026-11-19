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
  const testNotification = vi.fn(async () => true);
  (window as unknown as { works: unknown }).works = { desktop: { getSettings, setSettings, testNotification } };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NotificationsSection />
    </QueryClientProvider>,
  );
  return { setSettings, calls, testNotification };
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
    fireEvent.click(await screen.findByRole("button", { name: "Customize" }));
    expect((await screen.findByRole("switch", { name: "Quiet hours" })).getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByRole("combobox", { name: "Quiet hours from" })).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Quiet hours" }));
    expect(setSettings).toHaveBeenCalledWith({ quietHours: { enabled: true } });
    const from = await screen.findByRole("combobox", { name: "Quiet hours from" });
    expect(from.textContent).toContain("10:00 PM");
    expect(screen.getByRole("combobox", { name: "Quiet hours to" }).textContent).toContain("7:00 AM");
    fireEvent.click(from);
    fireEvent.click(await screen.findByRole("option", { name: "11:30 PM" }));
    expect(setSettings).toHaveBeenLastCalledWith({ quietHours: { from: "23:30" } });
  });

  it("saves a category switch under notifyEvents", async () => {
    const { setSettings } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Customize" }));
    fireEvent.click(await screen.findByRole("switch", { name: "Finished responses" }));
    expect(setSettings).toHaveBeenCalledWith({ notifyEvents: { response_done: false } });
  });

  it("keeps the detail switches behind Customize, collapsed by default", async () => {
    setup();
    await screen.findByRole("switch", { name: "Desktop notifications" });
    expect(screen.queryByRole("switch", { name: "Play sound" })).toBeNull();
    const toggle = screen.getByRole("button", { name: "Customize" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("switch").length).toBeGreaterThan(12);
  });

  it("disables every dependent switch and the time pickers when desktop notifications are off, but not the master or Telegram", async () => {
    const { setSettings } = setup({ notifications: false, quietHours: { enabled: true, from: "22:00", to: "07:00" } });
    fireEvent.click(await screen.findByRole("button", { name: "Customize" }));
    const master = await screen.findByRole("switch", { name: "Desktop notifications" });
    await waitFor(() => expect((screen.getByRole("switch", { name: "Telegram notifications" }) as HTMLButtonElement).disabled).toBe(false));
    expect(master.getAttribute("aria-checked")).toBe("false");
    expect((master as HTMLButtonElement).disabled).toBe(false);
    expect(master.closest("[data-off]")!.getAttribute("data-off")).toBe("true");
    const dependent = ["Only when Works is in the background", "Play sound", "Quiet hours", "Finished responses", "Needs your answer", "Update ready"];
    for (const name of dependent) expect((screen.getByRole("switch", { name }) as HTMLButtonElement).disabled, name).toBe(true);
    expect((screen.getByRole("combobox", { name: "Quiet hours from" }) as HTMLButtonElement).disabled).toBe(true);
    // keyboard: Space/Enter on a disabled switch is a no-op, and a disabled button cannot take focus
    const sound = screen.getByRole("switch", { name: "Play sound" }) as HTMLButtonElement;
    sound.focus();
    expect(document.activeElement).not.toBe(sound);
    fireEvent.keyDown(sound, { key: " " });
    fireEvent.keyUp(sound, { key: " " });
    fireEvent.click(sound);
    expect(setSettings).not.toHaveBeenCalled();
    fireEvent.click(master);
    expect(setSettings).toHaveBeenCalledWith({ notifications: true });
  });

  it("sends the test notification from this pane", async () => {
    const { testNotification } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Send a test notification" }));
    await waitFor(() => expect(testNotification).toHaveBeenCalledOnce());
  });
});
