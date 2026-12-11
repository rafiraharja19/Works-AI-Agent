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

const DEVICE = { created_at: "2026-12-01T00:00:00Z", expires_at: "2027-01-01T00:00:00Z", last_seen_at: null, revoked_at: null };
const REMOTE = {
  enabled: true,
  hostname: "laptop.tailnet.ts.net",
  new_devices_can_approve: true,
  listener: { running: true, port: 8765, error: null, ui_available: true },
  serve_command: "tailscale serve --bg --https=443 http://127.0.0.1:8765",
  url: "https://laptop.tailnet.ts.net/",
  devices: [
    { ...DEVICE, id: "d1", name: "Pixel 8", can_approve: true },
    { ...DEVICE, id: "d2", name: "iPad", can_approve: false },
  ],
};
const TELEGRAM = { enabled: false, token_set: false, allowed_ids: [], running: false, error: null, voice_replies: "off", progress: "detail" };

function setup() {
  return stubBackend({
    "GET /api/remote": REMOTE,
    "GET /api/telegram": TELEGRAM,
    "PATCH /api/remote/devices/d1": { device_id: "d1", can_approve: false },
    "DELETE /api/remote/devices/d2": { revoked: true },
    "PUT /api/remote": REMOTE,
  });
}

describe("Per-device approval permission", () => {
  it("shows View only for a device that cannot approve and toggles the permission", async () => {
    const calls = setup();
    renderWithApp(<RemoteSection />);
    await screen.findByText("Pixel 8");
    expect(screen.getAllByText("View only")).toHaveLength(1);
    fireEvent.click(screen.getByRole("switch", { name: "Can approve, Pixel 8" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/remote/devices/d1")?.body).toEqual({ can_approve: false }));
  });

  it("asks for confirmation before revoking from the ⋯ menu", async () => {
    const calls = setup();
    renderWithApp(<RemoteSection />);
    await screen.findByText("iPad");
    const trigger = screen.getByRole("button", { name: "More actions for iPad" });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: /Revoke/ }));
    expect(calls.some((call) => call.key === "DELETE /api/remote/devices/d2")).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/remote/devices/d2")).toBe(true));
  });

  it("saves the new-device default", async () => {
    const calls = setup();
    renderWithApp(<RemoteSection />);
    fireEvent.click(await screen.findByRole("switch", { name: "New devices can approve actions" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/remote")?.body).toEqual({ new_devices_can_approve: false }));
  });

  it("keeps technical details under Advanced and shows channel status badges", async () => {
    setup();
    renderWithApp(<RemoteSection />);
    await screen.findByText("Pixel 8");
    expect(screen.queryByText("Listener")).toBeNull();
    for (const button of screen.getAllByRole("button", { name: "Advanced" })) fireEvent.click(button);
    expect(await screen.findByText("Listener")).toBeTruthy();
    expect(screen.getByText("Running")).toBeTruthy();
  });
});
