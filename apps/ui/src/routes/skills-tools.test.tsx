// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
const tool = { name: "web_fetch", source: "builtin", status: "available", description: "Fetch a page" };
const plugin = { name: "github-plugin", version: "1.2", description: "GitHub", license: null, origin: null, components: {} };

async function renderAt(url: string) {
  stubBackend({
    "GET /api/skills": { skills: [skill] },
    "GET /api/skills/deleted": [],
    "GET /api/tools-catalog": { items: [tool], counts: { builtin: 1, mcp: 0, authored: 0 } },
    "GET /api/plugins": { installed: [plugin], proposals: [{ ...plugin, name: "queued-plugin", kind: "new" }] },
    "GET /api/skill-proposals": { proposals: [{ name: "queued-skill", description: "Wait", kind: "new", proposed_by: "user", source: "folder", origin: null, requested_tools: [], warnings: [] }] },
    "GET /api/tools": { tools: [], waiting: [] },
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
    await renderAt("/skills-tools");
    for (const name of [/^Installed/, "Catalog", /^Waiting/, "Sources"]) expect(await screen.findByRole("radio", { name })).toBeTruthy();
    expect(await screen.findByText("pdf")).toBeTruthy();
    expect(await screen.findByText("web_fetch")).toBeTruthy();
    expect(await screen.findByText("github-plugin")).toBeTruthy();
  });

  it("search narrows all three sources", async () => {
    await renderAt("/skills-tools");
    await screen.findByText("github-plugin");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search skills and tools" }), { target: { value: "web" } });
    await waitFor(() => expect(screen.queryByText("pdf")).toBeNull());
    expect(screen.queryByText("github-plugin")).toBeNull();
    expect(screen.getByText("web_fetch")).toBeTruthy();
  });

  it("Waiting holds the approval queues and the install forms, not Installed", async () => {
    await renderAt("/skills-tools?tab=waiting");
    expect(await screen.findByText("queued-skill")).toBeTruthy();
    expect(await screen.findByText("queued-plugin")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Install a skill" })).toBeTruthy();
    expect(screen.getByText("Add a plugin")).toBeTruthy();
    expect(screen.queryByText("pdf")).toBeNull();
  });

  it("Installed no longer shows the queues", async () => {
    await renderAt("/skills-tools");
    await screen.findByText("pdf");
    expect(screen.queryByText("queued-skill")).toBeNull();
    expect(screen.queryByRole("button", { name: "Install a skill" })).toBeNull();
  });

  it("Catalog and Sources show their own cards", async () => {
    await renderAt("/skills-tools?tab=catalog");
    expect(await screen.findByText("Recommended")).toBeTruthy();
    cleanup();
    await renderAt("/skills-tools?tab=sources");
    expect(await screen.findByText("Your manifest folder")).toBeTruthy();
    expect(screen.getByText("Import from a repository")).toBeTruthy();
  });
});

describe("tab counts and Tools card link", () => {
  it("shows counts in the Installed and Waiting labels (skills + tools + plugins; queues)", async () => {
    await renderAt("/skills-tools");
    // 1 skill + 1 tool + 1 plugin installed; waiting: 1 skill + 1 plugin
    expect(await screen.findByRole("radio", { name: "Installed · 3" })).toBeTruthy();
    expect(await screen.findByRole("radio", { name: "Waiting · 2" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Catalog" })).toBeTruthy();
  });

  it("Tools card links to Settings › Access", async () => {
    await renderAt("/skills-tools");
    const link = await screen.findByRole("link", { name: "Manage MCP servers" });
    expect(link.getAttribute("href")).toContain("section=access");
  });
});

describe("old links redirect to Skills & tools", () => {
  it.each([
    ["/knowledge?tab=skills", "/skills-tools"],
    ["/settings?section=plugins", "/skills-tools"],
  ])("%s", async (from, to) => {
    const router = await renderAt(from);
    await waitFor(() => expect(router.state.location.pathname, JSON.stringify(router.state.location.search)).toBe(to));
    expect(router.state.location.search).toMatchObject({ tab: "installed" });
  });

  it("/knowledge?tab=catalog&item=github keeps the highlighted item", async () => {
    const router = await renderAt("/knowledge?tab=catalog&item=github");
    await waitFor(() => expect(router.state.location.pathname).toBe("/skills-tools"));
    expect(router.state.location.search).toMatchObject({ tab: "catalog", item: "github" });
  });

  it("Knowledge keeps Memory and links to the new page", async () => {
    const router = await renderAt("/knowledge?tab=memory");
    fireEvent.click(await screen.findByRole("radio", { name: "Skills & tools" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/skills-tools"));
  });
});

describe("install forms use PathPicker", () => {
  it("skill and plugin forms offer Browse on desktop for folder and zip, and plain text for a Git URL", async () => {
    (window as { works?: unknown }).works = { desktop: { pickFolder: async () => "E:/skills/x", pickFile: async () => "E:/skills/x.zip" } };
    await renderAt("/skills-tools?tab=waiting");
    fireEvent.click(await screen.findByRole("button", { name: "Install a skill" }));
    expect((await screen.findAllByRole("button", { name: "Browse…" })).length).toBe(2); // skill + plugin form
    fireEvent.click(screen.getAllByRole("button", { name: "Browse…" })[0]);
    await waitFor(() => expect((screen.getByLabelText("Folder path") as HTMLInputElement).value).toBe("E:/skills/x"));
    delete (window as { works?: unknown }).works;
  });
});
