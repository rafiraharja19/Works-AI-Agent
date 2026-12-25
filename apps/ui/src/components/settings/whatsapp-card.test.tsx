// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { WhatsAppCard, type WhatsAppStatus } from "@/components/settings/whatsapp-card";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption } from "@/test/pick-option";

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

const BASE: WhatsAppStatus = { enabled: false, acknowledged: false, allowed_numbers: [], progress: "detail", supported: true, unsupported_reason: null, component_installed: false, running: false, state: "stopped", qr: null, jid: "", error: null };

describe("WhatsApp channel card", () => {
  it("warns about the unofficial protocol and cannot be enabled before the risk is acknowledged and the component is installed", async () => {
    stubBackend({ "GET /api/whatsapp": BASE });
    renderWithApp(<WhatsAppCard />);
    expect(await screen.findByText(/not an official WhatsApp feature/)).toBeTruthy();
    expect((screen.getByLabelText("Enable the WhatsApp channel") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Install component" })).toBeTruthy();
  });

  it("acknowledging the risk is saved", async () => {
    const calls = stubBackend({ "GET /api/whatsapp": BASE, "PUT /api/whatsapp": { ...BASE, acknowledged: true } });
    renderWithApp(<WhatsAppCard />);
    fireEvent.click(await screen.findByLabelText("I understand the risk and will use a second number"));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/whatsapp")?.body).toEqual({ whatsapp_acknowledged: true }));
  });

  it("shows the link code only while waiting for it and lets the owner unlink once linked", async () => {
    const waiting: WhatsAppStatus = { ...BASE, enabled: true, acknowledged: true, component_installed: true, running: true, state: "qr", qr: "2@abcdef" };
    stubBackend({ "GET /api/whatsapp": waiting });
    renderWithApp(<WhatsAppCard />);
    expect(await screen.findByRole("img", { name: "WhatsApp link code" })).toBeTruthy();
    expect(screen.getByText(/Linked devices/)).toBeTruthy();
    cleanup();
    stubBackend({ "GET /api/whatsapp": { ...waiting, state: "connected", qr: null } });
    renderWithApp(<WhatsAppCard />);
    expect(await screen.findByRole("button", { name: "Unlink phone" })).toBeTruthy();
    expect(screen.queryByRole("img", { name: "WhatsApp link code" })).toBeNull();
  });

  it("adds a number in international format and lists and removes numbers", async () => {
    const withNumber: WhatsAppStatus = { ...BASE, allowed_numbers: ["628123456789"] };
    const calls = stubBackend({ "GET /api/whatsapp": withNumber, "PUT /api/whatsapp": { ...withNumber, allowed_numbers: [] } });
    renderWithApp(<WhatsAppCard />);
    expect(await screen.findByText("+628123456789")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Your phone number/), { target: { value: "+62 811 222 333" } });
    fireEvent.click(screen.getByRole("button", { name: "Add number" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/whatsapp")?.body).toEqual({ whatsapp_allowed_numbers: ["628123456789", "+62 811 222 333"] }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(calls.filter((call) => call.key === "PUT /api/whatsapp").at(-1)?.body).toEqual({ whatsapp_allowed_numbers: [] }));
  });

  it("shows the progress-updates control with its preview and saves a new level", async () => {
    const linked: WhatsAppStatus = { ...BASE, enabled: true, acknowledged: true, component_installed: true, running: true, state: "connected" };
    const calls = stubBackend({ "GET /api/whatsapp": linked, "PUT /api/whatsapp": { ...linked, progress: "off" } });
    renderWithApp(<WhatsAppCard />);
    expect((await screen.findByTestId("whatsapp-progress-preview")).textContent).toContain("Search src");
    pickOption("Progress updates", "Off");
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/whatsapp")?.body).toEqual({ whatsapp_progress: "off" }));
  });
});
