// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCAL_APPS_STORAGE_KEY } from "@/lib/local-apps";
import { LocalAppsList } from "./local-apps-section";

const api = { setEnabled: vi.fn(), list: vi.fn(), stop: vi.fn() };
const base = { supported: true, enabled: true, others: [] as { name: string; port: number }[] };
const app = { id: "a1", name: "node.exe", port: 5173, url: "http://localhost:5173", title: "My app", favicon: null };

beforeEach(() => {
  window.localStorage.clear();
  (window as unknown as { works: unknown }).works = { desktop: { localApps: api } };
  api.list.mockResolvedValue({ ...base, apps: [app] });
  api.stop.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  delete (window as unknown as { works?: unknown }).works;
});

describe("LocalAppsList (34.7b)", () => {
  it("lists apps with title and address; clicking opens the url", async () => {
    const onOpen = vi.fn();
    render(<LocalAppsList onOpen={onOpen} />);
    fireEvent.click(await screen.findByRole("button", { name: /Open My app on port 5173/ }));
    expect(onOpen).toHaveBeenCalledWith("http://localhost:5173");
    expect(screen.getByText("localhost:5173")).toBeTruthy();
  });

  it("renders a hostile title as text, not markup", async () => {
    api.list.mockResolvedValue({ ...base, apps: [{ ...app, title: '<img src=x onerror="alert(1)"><script>x()</script>' }] });
    const { container } = render(<LocalAppsList onOpen={vi.fn()} />);
    await screen.findByText(/<script>x\(\)<\/script>/);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img[onerror]")).toBeNull();
  });

  it("shows the other-workspaces count and names only after expanding", async () => {
    api.list.mockResolvedValue({ ...base, apps: [], others: [{ name: "python.exe", port: 8000 }, { name: "node.exe", port: 3000 }] });
    render(<LocalAppsList onOpen={vi.fn()} />);
    const toggle = await screen.findByRole("button", { name: /2 running in other workspaces/ });
    expect(screen.queryByText(/python\.exe/)).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByText(/python\.exe · port 8000/)).toBeTruthy();
  });

  it("Stop asks main (which shows the native confirmation) with the entry id only, and cancel shows no error", async () => {
    api.stop.mockResolvedValue({ ok: false, cancelled: true });
    render(<LocalAppsList onOpen={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Stop node.exe on port 5173" }));
    await waitFor(() => expect(api.stop).toHaveBeenCalledWith("a1"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the refusal reason from main", async () => {
    api.stop.mockResolvedValue({ ok: false, reason: "System processes cannot be stopped." });
    render(<LocalAppsList onOpen={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: /Stop node.exe/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("System processes");
  });

  it("renders nothing and never scans when the setting is off or the platform is unsupported", async () => {
    window.localStorage.setItem(LOCAL_APPS_STORAGE_KEY, "off");
    const { container } = render(<LocalAppsList onOpen={vi.fn()} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(api.list).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe("");
    cleanup();
    window.localStorage.clear();
    api.list.mockResolvedValue({ supported: false, enabled: true, apps: [], others: [] });
    const second = render(<LocalAppsList onOpen={vi.fn()} />);
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    expect(second.container.innerHTML).toBe("");
  });

  it("does not scan while the page is hidden", async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    render(<LocalAppsList onOpen={vi.fn()} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(api.list).not.toHaveBeenCalled();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });
});
