// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

afterEach(() => {
  cleanup();
  delete (window as { works?: unknown }).works;
});

const skill = { name: "pdf", description: "Read PDFs", revision: 1, enabled: true, tampered: false, source: "user", use_count: 0, success_count: 0, fail_count: 0, requested_tools: [] };
const tool = { name: "Web fetch", source: "builtin", status: "available", description: "Fetch a page" };
const plugin = { name: "github-plugin", version: "1.2", description: "GitHub", license: null, origin: null, components: {} };

async function renderAt(url: string) {
  stubBackend({
    "GET /api/skills": { skills: [skill] },
    "GET /api/skills/deleted": [],
    "GET /api/tools-catalog": { items: [tool], counts: { builtin: 1, mcp: 0, authored: 0 } },
    "GET /api/plugins": { installed: [plugin], proposals: [{ ...plugin, name: "queued-plugin", kind: "new" }] },
    "GET /api/skill-proposals": { proposals: [{ name: "queued-skill", description: "Wait", kind: "new", proposed_by: "user", source: "folder", origin: null, requested_tools: [], warnings: [] }] },
    "GET /api/supervisor/tools": { tools: [], waiting: [] },
    "GET /api/catalog/recommended": { items: [], manifest: undefined },
    "GET /api/catalog/auto-approve": { enabled: false, folder: "C:/cat", folder_exists: true, items: 0, errors: [], sync: { status: "idle", total: 0, done: 0, results: [], error: null } },
  });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe("Skills & tools page", () => {
  it("shows the four tabs and Installed lists skills, tools and plugins", async () => {
    await renderAt("/knowledge?tab=skills");
    for (const name of [/^Installed/, "Catalog", /^Waiting/, "Sources"]) expect(await screen.findByRole("radio", { name })).toBeTruthy();
    expect(await screen.findByText("pdf")).toBeTruthy();
    const builtinToggle = await screen.findByRole("button", { name: /^Built-in, 1 tools/ });
    expect(builtinToggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(builtinToggle);
    expect(await screen.findByText("Web fetch")).toBeTruthy();
    expect(await screen.findByText("github-plugin")).toBeTruthy();
  });

  it("search narrows all three sources", async () => {
    await renderAt("/knowledge?tab=skills");
    await screen.findByText("github-plugin");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search skills and tools" }), { target: { value: "web" } });
    await waitFor(() => expect(screen.queryByText("pdf")).toBeNull());
    expect(screen.queryByText("github-plugin")).toBeNull();
    expect(screen.getByText("Web fetch")).toBeTruthy();
  });

  it("Waiting is one queue with a kind label per row and a single primary (Add…)", async () => {
    await renderAt("/knowledge?tab=skills&view=waiting");
    expect(await screen.findByText("queued-skill")).toBeTruthy();
    expect(await screen.findByText("queued-plugin")).toBeTruthy();
    expect(screen.getByText("Waiting for your approval (2)")).toBeTruthy();
    expect(screen.getByText("Skill")).toBeTruthy();
    expect(screen.getByText("Plugin")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Install a skill" })).toBeNull();
    expect(screen.queryByText("Add a plugin")).toBeNull(); // forms live behind Add…
    expect(screen.queryByText("pdf")).toBeNull();
    const primaries = [...document.querySelectorAll("button")].filter((button) => button.className.includes("bg-primary"));
    expect(primaries.map((button) => button.textContent?.trim())).toEqual(["Add…"]);
  });

  it("Installed no longer shows the queues", async () => {
    await renderAt("/knowledge?tab=skills");
    await screen.findByText("pdf");
    expect(screen.queryByText("queued-skill")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add…" })).toBeNull();
  });

  it("Catalog and Sources show their own cards", async () => {
    await renderAt("/knowledge?tab=skills&view=catalog");
    expect(await screen.findByText("Recommended")).toBeTruthy();
    cleanup();
    await renderAt("/knowledge?tab=skills&view=sources");
    expect(await screen.findByText("Your manifest folder")).toBeTruthy();
    expect(screen.getByText("Import from a repository")).toBeTruthy();
  });
});

describe("tab counts and Tools card link", () => {
  it("counts only what the user installed (built-in tools excluded); Waiting counts the queues", async () => {
    await renderAt("/knowledge?tab=skills");
    // 1 skill + 1 plugin installed (the built-in tool is not counted); waiting: 1 skill + 1 plugin
    expect(await screen.findByRole("radio", { name: "Installed · 2" })).toBeTruthy();
    expect(await screen.findByRole("radio", { name: "Waiting · 2" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Catalog" })).toBeTruthy();
  });

  it("Tools card links to Settings › Access", async () => {
    await renderAt("/knowledge?tab=skills");
    const link = await screen.findByRole("link", { name: "Manage MCP servers" });
    expect(link.getAttribute("href")).toContain("section=access");
  });
});

describe("old links redirect to the Skills & tools sub-tabs of Knowledge", () => {
  it.each([
    ["/skills-tools", "installed"],
    ["/skills-tools?tab=waiting", "waiting"],
    ["/settings?section=plugins", "installed"],
  ])("%s", async (from, view) => {
    const router = await renderAt(from);
    await waitFor(() => expect(router.state.location.pathname, JSON.stringify(router.state.location.search)).toBe("/knowledge"));
    expect(router.state.location.search).toMatchObject({ tab: "skills", view });
  });

  it("/knowledge?tab=catalog&item=github keeps the highlighted item", async () => {
    const router = await renderAt("/knowledge?tab=catalog&item=github");
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: "skills", view: "catalog", item: "github" }));
    expect(router.state.location.pathname).toBe("/knowledge");
  });

  it("the segment goes from Skills & tools back to Memory and forth", async () => {
    const router = await renderAt("/knowledge?tab=skills&view=waiting");
    const group = await screen.findByRole("radiogroup", { name: "Knowledge sections" });
    fireEvent.click(within(group).getByRole("radio", { name: "Memory" }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: "memory" }));
    expect(router.state.location.pathname).toBe("/knowledge");
    expect(screen.queryByRole("radiogroup", { name: "Skills and tools sections" })).toBeNull();
    fireEvent.click(within(group).getByRole("radio", { name: "Skills & tools" }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: "skills" }));
    expect(await screen.findByRole("radiogroup", { name: "Skills and tools sections" })).toBeTruthy();
  });
});

describe("Add… forms use PathPicker", () => {
  it("skill form offers Browse on desktop for folder and zip", async () => {
    (window as { works?: unknown }).works = { desktop: { pickFolder: async () => "E:/skills/x", pickFile: async () => "E:/skills/x.zip" } };
    await renderAt("/knowledge?tab=skills&view=waiting");
    fireEvent.keyDown(await screen.findByRole("button", { name: "Add…" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Skill…" }));
    expect((await screen.findAllByRole("button", { name: "Browse…" })).length).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Browse…" }));
    await waitFor(() => expect((screen.getByLabelText("Folder path") as HTMLInputElement).value).toBe("E:/skills/x"));
    delete (window as { works?: unknown }).works;
  });

  it("Add… › Plugin… opens the plugin form", async () => {
    await renderAt("/knowledge?tab=skills&view=waiting");
    fireEvent.keyDown(await screen.findByRole("button", { name: "Add…" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Plugin…" }));
    expect(await screen.findByRole("button", { name: "Review plugin" })).toBeTruthy();
  });
});
