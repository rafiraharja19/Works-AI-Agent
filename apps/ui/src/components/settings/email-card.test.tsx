// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { EmailCard, type EmailStatus } from "@/components/settings/email-card";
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

const BASE: EmailStatus = { enabled: false, allowed_senders: [], running: false, error: null, address: "", google: { client_configured: false, connected: false, login_in_progress: false, error: null } };

describe("Email channel card", () => {
  it("links to Models & keys > Google when no Google client is configured", async () => {
    stubBackend({ "GET /api/email": BASE });
    renderWithApp(<EmailCard />);
    const link = (await screen.findByRole("link", { name: /Set up in Models & keys › Google/ })) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toContain("/settings");
    expect(link.getAttribute("href")).toContain("section=models");
    expect(link.getAttribute("href")).toContain("seg=google");
    expect(screen.queryByLabelText(/^Google client secret/)).toBeNull();
  });

  it("cannot be enabled before Gmail is connected", async () => {
    stubBackend({ "GET /api/email": { ...BASE, google: { ...BASE.google, client_configured: true } } });
    renderWithApp(<EmailCard />);
    expect(await screen.findByText("Gmail not connected")).toBeTruthy();
    expect((screen.getByLabelText("Enable the Email channel") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Connect Gmail" })).toBeTruthy();
  });

  it("pairs a sender with a one-time code and lists and removes paired senders", async () => {
    const connected: EmailStatus = { ...BASE, enabled: true, running: true, address: "works@gmail.com", allowed_senders: ["me@example.com"], google: { ...BASE.google, client_configured: true, connected: true } };
    const calls = stubBackend({
      "GET /api/email": connected,
      "POST /api/email/pairing": { code: "ABCD2345", kind: "email", expires_at: new Date(Date.now() + 300_000).toISOString(), address: "works@gmail.com" },
      "PUT /api/email": { ...connected, allowed_senders: [] },
    });
    renderWithApp(<EmailCard />);
    expect(await screen.findByText("me@example.com")).toBeTruthy();
    expect(screen.getByText(/Approvals cannot be answered by email/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pair a sender" }));
    expect(await screen.findByText("/pair ABCD2345")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/email")?.body).toEqual({ email_allowed_senders: [] }));
  });
});
