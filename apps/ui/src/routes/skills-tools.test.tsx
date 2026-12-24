// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (window as { works?: unknown }).works;
});

const skill = (name: string, extra: Record<string, unknown> = {}) => ({ name, description: `About ${name}`, revision: 1, enabled: true, tampered: false, source: "user", origin: null, license: null, use_count: 0, success_count: 0, fail_count: 0, requested_tools: [], approved_at: null, ...extra });
const SKILLS = ["pdf", "s2", "s3", "s4", "s5", "s6", "s7"].map((name) => skill(name));
const plugin = { name: "kitchen-pack", version: "1.2", description: "Kitchen work", license: "MIT", origin: null, components: { commands: [{ name: "waste", description: "Log waste" }] } };
const queuedPlugin = { ...plugin, name: "queued-plugin", kind: "new" };
const skillProposal = { name: "queued-skill", description: "Wait", kind: "new", proposed_by: "user", source: "folder", origin: null, requested_tools: ["read_file"], warnings: ["Mentions a folder outside your work folder."], diff: null, created_at: "" };
const toolCard = {
  name: "rounder", version: 1, description: "Round totals", active_version: null, runs_now: true, unsupported: null, env_set: {}, blockers: [] as string[], tests: [{ stage: "static", passed: true, detail: "" }],
  permissions: { network: ["api.example.com"], mounts: [], env: [], limits: {}, functions: ["round"] },
  changes: { is_new: true, widens: false, has_rw_mount: false, network_added: [], network_removed: [], mounts_added: [], env_added: [], limits_increased: {} },
};
const lesson = { id: 10, kind: "skill", trigger_kind: "success", status: "pending", payload: { name: "label-allergens", description: "Add allergens", instructions: "Add the allergen line." } };

function backend(extra: Record<string, unknown> = {}) {
  return {
    "GET /api/skills": { skills: SKILLS },
    "GET /api/tools-catalog": { items: [{ name: "web_fetch", source: "builtin", status: "available", description: "Fetch a page" }, { name: "github__list_issues", source: "mcp", status: "available", description: "List issues" }], counts: { builtin: 1, mcp: 1, authored: 0 } },
    "GET /api/plugins": { installed: [plugin], proposals: [queuedPlugin] },
    "GET /api/skill-proposals": { proposals: [skillProposal] },
    "GET /api/skill-proposals/queued-skill": { ...skillProposal, content: "# Queued skill", files: [{ path: "SKILL.md", size: 14 }] },
    "GET /api/supervisor/tools": { tools: [{ name: "csv-merge", kind: "tool", versions: [{ version: 1, status: "aktif" }] }], waiting: [toolCard] },
    "GET /api/catalog": { items: [] },
    "GET /api/learning/proposals": { proposals: [lesson] },
    "GET /api/catalog/recommended": { items: [], manifest: undefined },
    "GET /api/catalog/auto-approve": { enabled: false, folder: "C:/cat", folder_exists: true, items: 0, errors: [], sync: { status: "idle", total: 0, done: 0, results: [], error: null } },
    ...extra,
  };
}

async function renderAt(url: string, extra: Record<string, unknown> = {}) {
  const calls = stubBackend(backend(extra));
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, calls };
}

const path = (router: Awaited<ReturnType<typeof renderAt>>["router"]) => router.state.location.pathname;
const card = (name: RegExp) => screen.getByRole("heading", { level: 2, name }).closest("section") as HTMLElement;
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("Skills & tools page", () => {
  it("has no tabs: waiting on top, then Skills, Plugins, Tools, Connectors; five rows with Show all", async () => {
    await renderAt("/skills-tools");
    await screen.findByText("kitchen-pack");
    await screen.findByText("queued-plugin");
    await screen.findByText("label-allergens");
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent);
    expect(headings).toEqual(["Waiting for your approval", "Skills", "Plugins", "Tools", "Connectors"]);
    expect(screen.queryByText("s7")).toBeNull();
    fireEvent.click(within(card(/^Skills/)).getByRole("button", { name: "Show all 7" }));
    expect(screen.getByText("s7")).toBeTruthy();
    expect(within(card(/^Connectors/)).getByText("github")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("a skill suggested by Learning: Review opens its page, Reject rejects it", async () => {
    const { router, calls } = await renderAt("/skills-tools", { "POST /api/learning/proposals/10/reject": {} });
    fireEvent.click(await screen.findByRole("button", { name: "Reject label-allergens" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/learning/proposals/10/reject")).toBe(true));
    fireEvent.click(button("Review label-allergens"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/skills-tools/review/lesson/10"));
  });

  it("hides the waiting card when nothing waits", async () => {
    await renderAt("/skills-tools", { "GET /api/plugins": { installed: [plugin], proposals: [] }, "GET /api/skill-proposals": { proposals: [] }, "GET /api/supervisor/tools": { tools: [], waiting: [] }, "GET /api/learning/proposals": { proposals: [] } });
    await screen.findByText("kitchen-pack");
    expect(screen.queryByRole("heading", { name: /Waiting for your approval/ })).toBeNull();
  });

  it("one search box for every group; a menu filters by type", async () => {
    await renderAt("/skills-tools");
    await screen.findByText("kitchen-pack");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search skills and tools" }), { target: { value: "s7" } });
    expect(screen.getByText("s7")).toBeTruthy();
    expect(screen.queryByText("kitchen-pack")).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: /^Plugins/ })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.keyDown(button("Type"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Plugins/ }));
    await waitFor(() => expect(screen.queryByRole("heading", { level: 2, name: /^Skills/ })).toBeNull());
    expect(screen.getByText("kitchen-pack")).toBeTruthy();
  });
});

describe("item pages", () => {
  it("skill: opens from the list, shows tampered warning, toggles, Delete last and confirmed", async () => {
    const tampered = skill("pdf", { tampered: true, revision: 2, requested_tools: ["read_file"], use_count: 3 });
    const { router, calls } = await renderAt("/skills-tools", { "GET /api/skills": { skills: [tampered] }, "GET /api/skills/pdf": { ...tampered, versions: [{ revision: 1 }], content: { instructions: "Read it." } }, "POST /api/skills/pdf/enabled": {}, "DELETE /api/skills/pdf": {} });
    fireEvent.click(await screen.findByRole("button", { name: /pdf/ }));
    await waitFor(() => expect(path(router)).toBe("/skills-tools/skill/pdf"));
    expect((await screen.findByRole("alert")).textContent).toContain("no longer match");
    expect(screen.getByText(/Used 3×/)).toBeTruthy();
    expect(await screen.findByText("Revision 1 (kept for roll back)")).toBeTruthy();
    expect(button("Roll back").disabled).toBe(false);
    fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/skills/pdf/enabled")?.body).toEqual({ enabled: false }));
    const buttons = screen.getAllByRole("button");
    expect(buttons[buttons.length - 1]!.textContent).toBe("Delete skill");
    fireEvent.click(button("Delete skill"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(path(router)).toBe("/skills-tools"));
    expect(calls.some((call) => call.key === "DELETE /api/skills/pdf")).toBe(true);
  });

  it("plugin: components and Remove at the bottom", async () => {
    await renderAt("/skills-tools/plugin/kitchen-pack");
    expect(await screen.findByText("/waste")).toBeTruthy();
    const buttons = screen.getAllByRole("button");
    expect(buttons[buttons.length - 1]!.textContent).toBe("Remove plugin");
  });

  it("made tool: Withdraw at the bottom", async () => {
    await renderAt("/skills-tools/tool/csv-merge");
    expect((await screen.findByRole("button", { name: "Withdraw tool" })).textContent).toBe("Withdraw tool");
    expect(screen.getByText("v1")).toBeTruthy();
  });

  it("adds a skill and a plugin from their own pages", async () => {
    await renderAt("/skills-tools/add/skill");
    expect(await screen.findByRole("button", { name: "Check and queue" })).toBeTruthy();
    cleanup();
    await renderAt("/skills-tools/add/plugin");
    expect(await screen.findByRole("button", { name: "Review plugin" })).toBeTruthy();
  });
});

describe("review pages", () => {
  it("a waiting row only reviews or rejects; Approve lives on the review page", async () => {
    const { router, calls } = await renderAt("/skills-tools", { "POST /api/skill-proposals/queued-skill/approve": {} });
    fireEvent.click(await screen.findByRole("button", { name: "Review queued-skill" }));
    await waitFor(() => expect(path(router)).toBe("/skills-tools/review/skill/queued-skill"));
    expect(await screen.findByText(/asks for tools: read_file/i)).toBeTruthy();
    expect(screen.getByText(/outside your work folder/)).toBeTruthy();
    await waitFor(() => expect(button("Approve").disabled).toBe(false));
    fireEvent.click(button("Approve"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/skill-proposals/queued-skill/approve")).toBe(true));
    await waitFor(() => expect(path(router)).toBe("/skills-tools"));
  });

  it("skill: Approve stays off when the contents fail to load", async () => {
    await renderAt("/skills-tools/review/skill/queued-skill", { "GET /api/skill-proposals/queued-skill": new Response("{}", { status: 500 }) });
    expect(await screen.findByRole("button", { name: /retry/i })).toBeTruthy();
    expect(button("Approve").disabled).toBe(true);
  });

  it("tool: permissions and checks shown; a blocked tool cannot be approved", async () => {
    await renderAt("/skills-tools/review/tool/rounder", { "GET /api/supervisor/tools": { tools: [], waiting: [{ ...toolCard, blockers: ["review"] }] } });
    expect(await screen.findByText("api.example.com")).toBeTruthy();
    expect(screen.getByText(/missing or failed checks: review/)).toBeTruthy();
    expect(button("Approve").disabled).toBe(true);
  });

  it("plugin: components, then confirm before install", async () => {
    const { calls } = await renderAt("/skills-tools/review/plugin/queued-plugin", { "POST /api/plugins/queued-plugin/approve": {} });
    expect(await screen.findByText("/waste")).toBeTruthy();
    fireEvent.click(button("Approve and install"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/plugins/queued-plugin/approve")).toBe(true));
  });

  it("Learning suggestion: full instructions, sends to safety checks only", async () => {
    const { calls } = await renderAt("/skills-tools/review/lesson/10", { "POST /api/learning/proposals/10/approve": {} });
    expect(await screen.findByText("Add the allergen line.")).toBeTruthy();
    fireEvent.click(button("Send to safety checks"));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/learning/proposals/10/approve")).toBe(true));
  });

  it("says so when the item is no longer waiting", async () => {
    await renderAt("/skills-tools/review/tool/gone");
    expect(await screen.findByText("This item is no longer waiting.")).toBeTruthy();
  });
});

describe("old addresses", () => {
  it.each([
    ["/skills-tools?tab=installed", "/skills-tools", {}],
    ["/skills-tools?tab=waiting", "/skills-tools", { section: "waiting" }],
    ["/skills-tools?tab=catalog", "/skills-tools/catalog", {}],
    ["/skills-tools?tab=catalog&item=github", "/skills-tools/catalog/github", {}],
    ["/skills-tools?tab=sources", "/skills-tools/catalog/sources", {}],
    ["/knowledge?tab=skills", "/skills-tools", {}],
    ["/knowledge?tab=skills&view=waiting", "/skills-tools", { section: "waiting" }],
    ["/knowledge?tab=skills&view=sources", "/skills-tools/catalog/sources", {}],
    ["/knowledge?tab=catalog&item=github", "/skills-tools/catalog/github", {}],
    ["/settings?section=plugins", "/skills-tools", { type: "plugin" }],
  ])("%s", async (from, to, search) => {
    const { router } = await renderAt(from);
    await waitFor(() => expect(path(router)).toBe(to));
    expect(router.state.location.search).toEqual(search);
  });

  it("Catalog and Sources keep their cards, with a trail back", async () => {
    const { router } = await renderAt("/skills-tools/catalog");
    expect(await screen.findByText("Recommended")).toBeTruthy();
    const trail = screen.getByRole("navigation", { name: "Breadcrumb" });
    fireEvent.click(within(trail).getByRole("button", { name: "Skills & tools" }));
    await waitFor(() => expect(path(router)).toBe("/skills-tools"));
    cleanup();
    await renderAt("/skills-tools/catalog/sources");
    expect(await screen.findByText("Your manifest folder")).toBeTruthy();
    expect(screen.getByText("Import from a repository")).toBeTruthy();
  });
});
