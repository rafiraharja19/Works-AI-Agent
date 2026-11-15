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

afterEach(cleanup);

const skill = { name: "pdf", description: "Read PDFs", revision: 1, enabled: true, tampered: false, source: "user", use_count: 0, success_count: 0, fail_count: 0, requested_tools: [] };
const tool = { name: "web_fetch", source: "builtin", status: "available", description: "Fetch a page" };
const plugin = { name: "github-plugin", version: "1.2", description: "GitHub", license: null, origin: null, components: {} };

async function renderAt(url: string) {
  stubBackend({
    "GET /api/skills": { skills: [skill] },
    "GET /api/skill-proposals": { proposals: [] },
    "GET /api/skills/deleted": [],
    "GET /api/tools-catalog": { items: [tool], counts: { builtin: 1, mcp: 0, authored: 0 } },
    "GET /api/plugins": { installed: [plugin], proposals: [] },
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
    for (const name of ["Installed", "Catalog", "Waiting", "Sources"]) expect(await screen.findByRole("radio", { name })).toBeTruthy();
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

  it("other tabs are empty frames without the installed lists", async () => {
    const router = await renderAt("/skills-tools?tab=catalog");
    await waitFor(() => expect(document.querySelector("[data-empty-tile]")).toBeTruthy());
    expect(screen.queryByText("pdf")).toBeNull();
    expect(router.state.location.search).toMatchObject({ tab: "catalog" });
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

  it("Knowledge keeps Memory and links to the new page", async () => {
    const router = await renderAt("/knowledge?tab=memory");
    fireEvent.click(await screen.findByRole("radio", { name: "Skills & tools" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/skills-tools"));
  });
});
