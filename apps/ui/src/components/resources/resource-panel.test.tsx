// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ResourcePanel } from "./resource-panel";
import { ResourceButton } from "./resource-button";
import type { PcData, ResourceRow, WorksData } from "@/lib/resources";

const api = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), apiJson: api.apiJson }));
const confirm = vi.hoisted(() => ({ confirmAction: vi.fn(async () => true) }));
vi.mock("@/lib/confirm", () => confirm);
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/lib/bot-teams-api", () => ({ useBotTeams: () => ({ teams: [] }) }));

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const row = (id: string, extra: Partial<ResourceRow> = {}): ResourceRow => ({
  id, group: "agents", kind: "process", name: id, cpu: null, memory: 100 * MB, processes: 1,
  team: { id: "t1", name: "Video" }, chat: { id: "c1", title: "Narrator setup" }, target: "c1",
  stoppable: true, confirm: false, unused: false, ...extra,
});
const works = (rows: ResourceRow[], extra: Partial<WorksData> = {}): WorksData => ({
  view: "works", desktop: true, total_memory: 10 * GB, memory: 2 * GB, committed_memory: 2 * GB, cpu: null, rows, ...extra,
});
const pc: PcData = {
  view: "pc", desktop: true, total: 10 * GB, used: 9.5 * GB, available: 0.5 * GB, percent: 95, works: 1 * GB, other_apps: 3 * GB, windows: 5.5 * GB, cpu: 12,
  rows: [
    { id: "w", name: "Works", section: "works", processes: 5, cpu: 4, memory: 1 * GB },
    { id: "a", name: "Big app", section: "apps", processes: 3, cpu: 2, memory: 900 * MB },
    { id: "s", name: "Tiny app", section: "apps", processes: 1, cpu: 0, memory: 20 * MB },
    { id: "o", name: "Other Windows memory", section: "windows", processes: 0, cpu: null, memory: 4 * GB },
  ],
};

let data: WorksData | PcData | Error;
const posts: { path: string; body: unknown }[] = [];

beforeEach(() => {
  localStorage.clear();
  posts.length = 0;
  confirm.confirmAction.mockClear();
  confirm.confirmAction.mockResolvedValue(true);
  data = works([]);
  api.apiJson.mockReset();
  api.apiJson.mockImplementation(async (path: string, init?: { json?: unknown; method?: string }) => {
    if (init?.method === "POST") {
      posts.push({ path, body: init.json });
      return path.endsWith("stop-unused") ? { stopped: 2, failed: 0 } : { stopped: true };
    }
    if (data instanceof Error) throw data;
    return path.includes("view=pc") ? pc : data;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const wrap = (node: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>
);
const open = () => render(wrap(<ResourcePanel onClose={() => undefined} />));

describe("Resource panel (36.10c)", () => {
  it("shows Team, chat and process, with a dash until CPU is measured", async () => {
    data = works([row("p1", { name: "npm run dev" })]);
    open();
    expect(await screen.findByText("npm run dev")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Video" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Narrator setup" }));
    expect(screen.queryByText("npm run dev")).toBeNull();
  });

  it("stops a busy row only after confirmation, and an idle row at once", async () => {
    data = works([row("aaaa", { name: "busy job", confirm: true }), row("bbbb", { name: "idle job" })]);
    confirm.confirmAction.mockResolvedValueOnce(false);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Stop busy job" }));
    await waitFor(() => expect(confirm.confirmAction).toHaveBeenCalledTimes(1));
    expect(posts).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Stop busy job" }));
    await waitFor(() => expect(posts).toEqual([{ path: "/api/resources/stop", body: { id: "aaaa", confirm: true } }]));
    fireEvent.click(screen.getByRole("button", { name: "Stop idle job" }));
    await waitFor(() => expect(posts[1]).toEqual({ path: "/api/resources/stop", body: { id: "bbbb", confirm: false } }));
    expect(confirm.confirmAction).toHaveBeenCalledTimes(2);
  });

  it("asks and retries when the server says a row became busy", async () => {
    const { ApiError } = await import("@/lib/api");
    data = works([row("aaaa", { name: "job" })]);
    let refused = false;
    api.apiJson.mockImplementation(async (_path: string, init?: { json?: unknown; method?: string }) => {
      if (init?.method !== "POST") return data;
      posts.push({ path: _path, body: init.json });
      if (!refused) {
        refused = true;
        throw new ApiError("http", "This is still working.", 409, "confirmation_required");
      }
      return { stopped: true };
    });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Stop job" }));
    await waitFor(() => expect(posts.map((p) => p.body)).toEqual([{ id: "aaaa", confirm: false }, { id: "aaaa", confirm: true }]));
  });

  it("offers Stop on a browser tab and never on rows Works cannot stop", async () => {
    data = works([
      row("tab1", { group: "browser", kind: "tab", name: "Browser tab", chat: null, team: null, target: "x", confirm: true }),
      row("mod1", { group: "models", kind: "model", name: "Ollama", chat: null, team: null, target: null, stoppable: false }),
    ]);
    open();
    expect(await screen.findByRole("button", { name: "Stop Browser tab" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop Ollama" })).toBeNull();
    expect(screen.getByText("Runs on its own")).toBeTruthy();
  });

  it("lists unused processes apart and stops them all after confirmation", async () => {
    data = works([row("u1", { name: "old preview", unused: true, chat: null, team: null }), row("u2", { name: "old server", unused: true, chat: null, team: null })]);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Stop all 2" }));
    await waitFor(() => expect(posts).toEqual([{ path: "/api/resources/stop-unused", body: { confirm: true, ids: ["u1", "u2"] } }]));
    expect(confirm.confirmAction).toHaveBeenCalledTimes(1);
  });

  it("names the current view next to the title", async () => {
    data = works([]);
    open();
    const title = screen.getByRole("heading", { level: 2 });
    expect(title.textContent).toBe("ResourcesWorks");
    fireEvent.click(screen.getByRole("switch", { name: "Show this PC" }));
    await waitFor(() => expect(title.textContent).toBe("ResourcesThis PCCPU 12%"));
  });

  it("says when nothing is running", async () => {
    data = works([row("svc", { group: "works", kind: "service", name: "Background service", chat: null, team: null, stoppable: false })]);
    open();
    expect(await screen.findByText("No agents or terminals are running")).toBeTruthy();
    expect(screen.queryByText("Not in use")).toBeNull();
  });

  it("shows the read failure and retries", async () => {
    data = new Error("boom");
    open();
    expect(await screen.findByText("Could not read running processes")).toBeTruthy();
    data = works([row("p1", { name: "back again" })]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("back again")).toBeTruthy();
  });

  it("warns about reserved memory at 60% and 80%", async () => {
    data = works([], { committed_memory: 8.5 * GB });
    open();
    expect((await screen.findByRole("status")).textContent).toContain("Memory is almost full. Works has reserved 8.5 GB of 10.0 GB");
  });

  it("switches to This PC with the header switch, folds small programs, and remembers the choice", async () => {
    open();
    const toggle = await screen.findByRole("switch", { name: "Show this PC" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(await screen.findByText("Big app")).toBeTruthy();
    expect(screen.queryByText("Tiny app")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show 1 smaller program" }));
    expect(screen.getByText("Tiny app")).toBeTruthy();
    expect(screen.getByText("Memory on this PC is almost full.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Stop/ })).toBeNull();
    expect(localStorage.getItem("works.resources.view")).toBe("pc");
    fireEvent.click(screen.getByRole("button", { name: "Works, show details" }));
    await waitFor(() => expect(localStorage.getItem("works.resources.view")).toBe("works"));
  });

  it("keeps row order between readings until the sort changes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    data = works([row("a", { name: "alpha", memory: 300 * MB }), row("b", { name: "beta", memory: 200 * MB })]);
    open();
    await screen.findByText("alpha");
    const order = () => screen.getAllByText(/^(alpha|beta)$/).map((n) => n.textContent);
    expect(order()).toEqual(["alpha", "beta"]);
    data = works([row("a", { name: "alpha", memory: 100 * MB, cpu: 1 }), row("b", { name: "beta", memory: 900 * MB, cpu: 2 })]);
    await act(async () => void (await vi.advanceTimersByTimeAsync(2100)));
    await waitFor(() => expect(screen.getByText("900 MB")).toBeTruthy());
    expect(order()).toEqual(["alpha", "beta"]);
    fireEvent.click(screen.getByRole("button", { name: "Sort by CPU" }));
    expect(order()).toEqual(["beta", "alpha"]);
  });
});

describe("Resource button (36.10c)", () => {
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const hide = (hidden: boolean) => vi.spyOn(document, "visibilityState", "get").mockReturnValue(hidden ? "hidden" : "visible");

  it("reads once a minute while closed, only while the window is visible, and every 2 s only while open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(wrap(<ResourceButton />));
    await advance(30_000);
    expect(api.apiJson).toHaveBeenCalledTimes(1);
    await advance(31_000);
    expect(api.apiJson).toHaveBeenCalledTimes(2);
    const visibility = hide(true);
    await advance(180_000);
    expect(api.apiJson).toHaveBeenCalledTimes(2);
    visibility.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Resources" }));
    const dialog = await screen.findByRole("dialog", { name: "Resources" });
    await advance(6000);
    expect(api.apiJson.mock.calls.length).toBeGreaterThanOrEqual(5);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await advance(100);
    const calls = api.apiJson.mock.calls.length;
    await advance(30_000);
    expect(api.apiJson.mock.calls.length).toBe(calls);
  });

  it.each([
    [6.5, "Resources, memory is high"],
    [8.5, "Resources, memory is almost full"],
  ])("marks the closed button when %s of 10 GB is reserved", async (gb, name) => {
    data = works([], { committed_memory: gb * GB });
    render(wrap(<ResourceButton />));
    expect(await screen.findByRole("button", { name })).toBeTruthy();
  });

  it("shows nothing when the closed reading fails", async () => {
    data = new Error("boom");
    render(wrap(<ResourceButton />));
    await waitFor(() => expect(api.apiJson).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.getByRole("button", { name: "Resources" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
