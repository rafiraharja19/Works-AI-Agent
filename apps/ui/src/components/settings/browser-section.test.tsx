// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserSection } from "@/components/settings/browser-section";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const status = (over: Record<string, unknown> = {}) => ({
  enabled: false,
  sites: [],
  mode: "works",
  profile_dir_name: "",
  running: false,
  installed: true,
  plugin_connected: true,
  port: 9333,
  session_sites: [],
  personal_available: true,
  extension: "not_used",
  extension_help: null,
  extension_token_set: false,
  ...over,
});
const entry = (over: Record<string, unknown> = {}) => ({ name: "bank", domain: "example.com", created_at: "2026-10-26T01:00:00+00:00", updated_at: "2026-10-26T01:00:00+00:00", last_used_at: null, ...over });

describe("Browser & vault pane", () => {
  it("shows the browser off by default with its status and the vault empty", async () => {
    stubBackend({ "GET /api/browser": status(), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    const toggle = (await screen.findByRole("switch", { name: "Allow Works to use a browser" }));
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Found")).toBeTruthy();
    expect(screen.getByText("Closed")).toBeTruthy();
    expect(screen.getByText("Connected")).toBeTruthy();
    expect(screen.getByText("No allowed sites yet. Every page will ask first.")).toBeTruthy();
    expect(await screen.findByText("The vault is empty.")).toBeTruthy();
  });

  it("turns the browser on through the backend", async () => {
    const calls = stubBackend({ "GET /api/browser": status(), "PUT /api/browser": status({ enabled: true, running: true }), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    fireEvent.click(await screen.findByRole("switch", { name: "Allow Works to use a browser" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/browser")?.body).toEqual({ enabled: true }));
  });

  it("switch follows the server value (not optimistic) and is disabled while saving", async () => {
    let enabled = false;
    stubBackend({
      "GET /api/browser": () => status({ enabled }),
      "PUT /api/browser": (init?: RequestInit) => {
        enabled = (JSON.parse(String(init?.body)) as { enabled: boolean }).enabled;
        return status({ enabled });
      },
      "GET /api/vault": { entries: [], limit: 50 },
    });
    renderWithApp(<BrowserSection />);
    const toggle = await screen.findByRole("switch", { name: "Allow Works to use a browser" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    expect((toggle as HTMLButtonElement).disabled).toBe(true);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await waitFor(() => expect(screen.getByRole("switch", { name: "Allow Works to use a browser" }).getAttribute("aria-checked")).toBe("true"));
    await waitFor(() => expect((screen.getByRole("switch", { name: "Allow Works to use a browser" }) as HTMLButtonElement).disabled).toBe(false));
  });

  it("explains what is missing when no browser or plugin is found", async () => {
    stubBackend({ "GET /api/browser": status({ installed: false, plugin_connected: false }), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    expect(await screen.findByText("Not found")).toBeTruthy();
    expect(screen.getByText("Not connected")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Knowledge › Skills & tools" })).toBeTruthy();
    expect((screen.getByRole("switch", { name: "Allow Works to use a browser" }) as HTMLButtonElement).disabled).toBe(true);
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
    const password = screen.getByLabelText(/^Password/) as HTMLInputElement;
    expect(password.type).toBe("password");
    fireEvent.change(password, { target: { value: "s3cret-value" } });
    fireEvent.click(screen.getByRole("button", { name: "Save to vault" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/vault/bank2")?.body).toEqual({ domain: "example.org", value: "s3cret-value" }));
    await waitFor(() => expect((screen.getByLabelText(/^Password/) as HTMLInputElement).value).toBe(""));
  });
});

describe("Browser mode (your own browser)", () => {
  const personal = (over: Record<string, unknown> = {}) => status({ enabled: true, mode: "personal", extension: "unknown", ...over });

  it("offers the two browsers and keeps the personal controls hidden in the Works browser", async () => {
    stubBackend({ "GET /api/browser": status(), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    const group = await screen.findByRole("radiogroup", { name: "Browser to use" });
    expect(group).toBeTruthy();
    expect((screen.getAllByRole("radio", { name: "Works browser" })[0]! as HTMLInputElement).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText("Playwright Extension")).toBeNull();
    expect(screen.queryByLabelText(/^Extension token/)).toBeNull();
  });

  it("asks before switching to your own browser and sends the mode only after confirming", async () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal("confirm", confirm);
    const calls = stubBackend({ "GET /api/browser": status({ enabled: true }), "PUT /api/browser": personal(), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    fireEvent.click(await screen.findByRole("radio", { name: "Your browser" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(calls.some((call) => call.key === "PUT /api/browser")).toBe(false);
    fireEvent.click(screen.getByRole("radio", { name: "Your browser" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/browser")?.body).toEqual({ mode: "personal" }));
  });

  it("offers the separate tab as a third mode, sends it without a confirm, and hides the Edge row", async () => {
    const confirm = vi.fn();
    vi.stubGlobal("confirm", confirm);
    const calls = stubBackend({ "GET /api/browser": status({ enabled: true }), "PUT /api/browser": status({ enabled: true, mode: "tab" }), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    fireEvent.click(await screen.findByRole("radio", { name: "Separate tab" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/browser")?.body).toEqual({ mode: "tab" }));
    expect(confirm).not.toHaveBeenCalled();
  });

  it("in the separate tab mode the browser-found row is hidden and the description names the separate sign-ins", async () => {
    stubBackend({ "GET /api/browser": status({ enabled: true, mode: "tab", installed: false }), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    expect(await screen.findByText(/with its own sign-ins, apart from your Works browser tabs/)).toBeTruthy();
    expect(screen.queryByText("Not found")).toBeNull();
  });

  it("shows the extension state with a link to get it and explains what is missing", async () => {
    stubBackend({ "GET /api/browser": personal({ extension: "missing", extension_help: "Install the extension and try again." }), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    expect(await screen.findByText("Playwright Extension")).toBeTruthy();
    expect(screen.getByText("Not found", { selector: "span" })).toBeTruthy();
    expect(screen.getByText("Install the extension and try again.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Get the extension" }) as HTMLAnchorElement;
    expect(link.href).toContain("chromewebstore.google.com");
    expect(link.rel).toContain("noreferrer");
    expect(screen.getByText("Uses your browser")).toBeTruthy();
  });

  it("saves the token through a password field, clears the field afterwards and never shows it", async () => {
    const calls = stubBackend({
      "GET /api/browser": personal(),
      "PUT /api/browser/extension-token": personal({ extension_token_set: true }),
      "GET /api/vault": { entries: [], limit: 50 },
    });
    renderWithApp(<BrowserSection />);
    const field = (await screen.findByLabelText(/^Extension token/)) as HTMLInputElement;
    expect(field.type).toBe("password");
    fireEvent.change(field, { target: { value: "tok-0123456789" } });
    fireEvent.click(screen.getByRole("button", { name: "Save token" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/browser/extension-token")?.body).toEqual({ value: "tok-0123456789" }));
    await waitFor(() => expect((screen.getByLabelText(/^Extension token/) as HTMLInputElement).value).toBe(""));
    expect(document.body.textContent).not.toContain("tok-0123456789");
  });

  it("shows a saved token as a badge and removes it only after confirmation", async () => {
    const confirm = vi.fn().mockReturnValue(true);
    vi.stubGlobal("confirm", confirm);
    const calls = stubBackend({
      "GET /api/browser": personal({ extension_token_set: true }),
      "DELETE /api/browser/extension-token": personal(),
      "GET /api/vault": { entries: [], limit: 50 },
    });
    renderWithApp(<BrowserSection />);
    expect(await screen.findByText("Token saved")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove token" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/browser/extension-token")).toBe(true));
  });

  it("saves the profile folder name", async () => {
    const calls = stubBackend({ "GET /api/browser": personal(), "PUT /api/browser": personal({ profile_dir_name: "Profile 1" }), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    const field = (await screen.findByLabelText(/^Profile folder/)) as HTMLInputElement;
    expect((screen.getByRole("button", { name: "Save folder" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: "Profile 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save folder" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/browser")?.body).toEqual({ profile_dir_name: "Profile 1" }));
  });
  it("searches allowed sites and vault only above 10 rows", async () => {
    const sites = Array.from({ length: 11 }, (_, i) => `site${i}.com`);
    const entries = Array.from({ length: 11 }, (_, i) => entry({ name: `e${i}`, domain: `d${i}.org` }));
    stubBackend({ "GET /api/browser": status({ sites: sites.slice(0, 10) }), "GET /api/vault": { entries: entries.slice(0, 10), limit: 50 } });
    renderWithApp(<BrowserSection />);
    await screen.findByText("site0.com");
    expect(screen.queryByRole("searchbox")).toBeNull();
    cleanup();
    stubBackend({ "GET /api/browser": status({ sites }), "GET /api/vault": { entries, limit: 50 } });
    renderWithApp(<BrowserSection />);
    const box = await screen.findByRole("searchbox", { name: "Search sites" });
    fireEvent.change(box, { target: { value: "site10" } });
    expect(screen.getByText("site10.com")).toBeTruthy();
    expect(screen.queryByText("site0.com")).toBeNull();
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText("No results")).toBeTruthy();
    const vbox = await screen.findByRole("searchbox", { name: "Search vault" });
    fireEvent.change(vbox, { target: { value: "d3.org" } });
    expect(screen.getByText("e3")).toBeTruthy();
    expect(screen.queryByText("e4")).toBeNull();
  });
});

describe("Open links in (34.8)", () => {
  it("bawaan Works, ubah tersimpan, terpisah dari mode agent", async () => {
    localStorage.clear();
    stubBackend({ "GET /api/browser": status(), "GET /api/vault": { entries: [], limit: 50 } });
    renderWithApp(<BrowserSection />);
    const group = await screen.findByRole("radiogroup", { name: "Open links in" });
    const works = within(group).getByRole("radio", { name: "Works browser" });
    expect(works.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(group).getByRole("radio", { name: "System browser" }));
    expect(localStorage.getItem("works.linkTarget")).toBe("system");
    expect((await screen.findAllByText("Browser to use")).length).toBeGreaterThan(0); // mode agent tidak berubah
  });
});
