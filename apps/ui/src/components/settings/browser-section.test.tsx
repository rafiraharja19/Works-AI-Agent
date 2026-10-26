// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserSection } from "@/components/settings/browser-section";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const status = (over: Record<string, unknown> = {}) => ({ enabled: false, sites: [], running: false, installed: true, plugin_connected: true, port: 9333, session_sites: [], ...over });
const entry = (over: Record<string, unknown> = {}) => ({ name: "bank", domain: "example.com", created_at: "2026-10-26T01:00:00+00:00", updated_at: "2026-10-26T01:00:00+00:00", last_used_at: null, ...over });

describe("Browser & vault pane", () => {
  it("shows the browser off by default with its status and the vault empty", async () => {
    stubBackend({ "GET /api/browser": status(), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    const toggle = (await screen.findByRole("checkbox", { name: "Allow the assistant to use a browser" })) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.getByText("Found")).toBeTruthy();
    expect(screen.getByText("Closed")).toBeTruthy();
    expect(screen.getByText("Connected")).toBeTruthy();
    expect(screen.getByText("No allowed sites yet. Every page will ask first.")).toBeTruthy();
    expect(await screen.findByText("The vault is empty.")).toBeTruthy();
  });

  it("turns the browser on through the backend", async () => {
    const calls = stubBackend({ "GET /api/browser": status(), "PUT /api/browser": status({ enabled: true, running: true }), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Allow the assistant to use a browser" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/browser")?.body).toEqual({ enabled: true }));
  });

  it("explains what is missing when no browser or plugin is found", async () => {
    stubBackend({ "GET /api/browser": status({ installed: false, plugin_connected: false }), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    expect(await screen.findByText("Not found")).toBeTruthy();
    expect(screen.getByText("Not connected")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Plugins & skills" })).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: "Allow the assistant to use a browser" }) as HTMLInputElement).disabled).toBe(true);
  });

  it("adds and removes allowed sites", async () => {
    const calls = stubBackend({ "GET /api/browser": status({ sites: ["a.com"] }), "PUT /api/browser": status({ sites: ["a.com", "b.com"] }), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    expect(await screen.findByText("a.com")).toBeTruthy();
    fireEvent.change(screen.getAllByPlaceholderText("example.com")[0], { target: { value: "b.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Add site" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/browser")?.body).toEqual({ sites: ["a.com", "b.com"] }));
    fireEvent.click(screen.getByRole("button", { name: "Remove a.com" }));
    await waitFor(() => expect(calls.filter((call) => call.key === "PUT /api/browser").at(-1)?.body).toEqual({ sites: [] }));
  });

  it("lists vault entries without any value and saves a new one", async () => {
    const calls = stubBackend({ "GET /api/browser": status(), "GET /api/vault": { entries: [entry()], limit: 50 }, "PUT /api/vault/bank2": entry({ name: "bank2" }) });
    renderWithApp(<BrowserSection />);
    expect(await screen.findByText("example.com")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("bank"), { target: { value: "bank2" } });
    fireEvent.change(screen.getAllByPlaceholderText("example.com")[1], { target: { value: "example.org" } });
    const password = document.querySelector("input[type=password]") as HTMLInputElement;
    expect(password.type).toBe("password");
    fireEvent.change(password, { target: { value: "s3cret-value" } });
    fireEvent.click(screen.getByRole("button", { name: "Save to vault" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/vault/bank2")?.body).toEqual({ domain: "example.org", value: "s3cret-value" }));
    await waitFor(() => expect((document.querySelector("input[type=password]") as HTMLInputElement).value).toBe(""));
  });
});
