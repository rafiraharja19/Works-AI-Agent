// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RemoteSection } from "@/components/settings/remote-section";
import { renderWithApp, stubBackend } from "@/test/render";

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

const TELEGRAM = { enabled: true, token_set: true, allowed_ids: [111], running: true, error: null, voice_replies: "off" };
const REMOTE = { enabled: false, hostname: "", devices: [], tailscale: { installed: false }, url: null };

describe("Telegram voice replies setting", () => {
  it("shows the current mode and saves a new one", async () => {
    const calls = stubBackend({ "GET /api/telegram": TELEGRAM, "PUT /api/telegram": { ...TELEGRAM, voice_replies: "voice_notes" }, "GET /api/remote": REMOTE, "GET /api/remote/devices": { devices: [] } });
    renderWithApp(<RemoteSection />);
    const select = (await screen.findByLabelText(/Voice replies/)) as HTMLSelectElement;
    expect(select.value).toBe("off");
    expect(Array.from(select.options).map((option) => option.value)).toEqual(["off", "voice_notes", "always"]);
    fireEvent.change(select, { target: { value: "voice_notes" } });
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/telegram")?.body).toEqual({ telegram_voice_replies: "voice_notes" }));
  });
});
