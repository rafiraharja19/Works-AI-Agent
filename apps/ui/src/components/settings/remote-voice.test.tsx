// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RemoteSection } from "@/components/settings/remote-section";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption, selectedLabel } from "@/test/pick-option";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TELEGRAM = { enabled: true, token_set: true, allowed_ids: [111], running: true, error: null, voice_replies: "off", progress: "detail" };
const REMOTE = { enabled: false, hostname: "", new_devices_can_approve: true, listener: { running: false, port: 0, error: null, ui_available: true }, devices: [], tailscale: { installed: false }, url: null };

describe("Telegram voice replies setting", () => {
  it("shows the current mode and saves a new one", async () => {
    const calls = stubBackend({ "GET /api/telegram": TELEGRAM, "PUT /api/telegram": { ...TELEGRAM, voice_replies: "voice_notes" }, "GET /api/remote": REMOTE, "GET /api/remote/devices": { devices: [] } });
    renderWithApp(<RemoteSection />);
    await screen.findByRole("combobox", { name: "Voice replies" });
    expect(selectedLabel("Voice replies")).toBe("Off");
    pickOption("Voice replies", "Only when I send a voice message");
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/telegram")?.body).toEqual({ telegram_voice_replies: "voice_notes" }));
  });
});

describe("Telegram progress updates setting", () => {
  it("defaults to Detailed, shows a preview and saves a new level", async () => {
    const calls = stubBackend({ "GET /api/telegram": TELEGRAM, "PUT /api/telegram": { ...TELEGRAM, progress: "off" }, "GET /api/remote": REMOTE, "GET /api/remote/devices": { devices: [] } });
    renderWithApp(<RemoteSection />);
    const detailed = await screen.findByRole("radio", { name: "Detailed" });
    expect(detailed.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("telegram-progress-preview").textContent).toContain("Search src");
    fireEvent.click(screen.getByRole("radio", { name: "Off" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/telegram")?.body).toEqual({ telegram_progress: "off" }));
  });

  it("hides the preview when progress is Off", async () => {
    stubBackend({ "GET /api/telegram": { ...TELEGRAM, progress: "off" }, "GET /api/remote": REMOTE, "GET /api/remote/devices": { devices: [] } });
    renderWithApp(<RemoteSection />);
    await screen.findByText("No progress message. Works only sends the final answer.");
    expect(screen.queryByTestId("telegram-progress-preview")).toBeNull();
  });
});
