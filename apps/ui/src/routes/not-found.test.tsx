// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RouteError } from "@/components/route-pages";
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

function renderAt(url: string) {
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe("L6.1 rute dan percakapan tak dikenal", () => {
  it("rute tak dikenal menampilkan NotFound dengan tombol Go to Chat", async () => {
    stubBackend({});
    renderAt("/tidak-ada");
    expect(await screen.findByText("Page not found")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to Chat" }).getAttribute("href")).toBe("/chat");
  });

  it("?c= tak dikenal: landing dan parameter c dibersihkan (replace)", { timeout: 40_000 }, async () => {
    stubBackend({});
    const router = renderAt("/chat?c=nope");
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty("c"), { timeout: 25_000 });
    expect(router.state.location.pathname).toBe("/chat");
    expect(screen.queryByText("Page not found")).toBeNull();
  });

  it("?c= dengan pesan tapi tanpa metadata (muat ulang) tidak dibersihkan", { timeout: 40_000 }, async () => {
    stubBackend({ "GET /api/conversations/ada/messages": { messages: [{ id: "u1", conversation_id: "ada", parent_id: null, role: "user", content: "hai", created_at: new Date().toISOString() }] } });
    const router = renderAt("/chat?c=ada");
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/conversations/ada/messages"), expect.anything()), { timeout: 25_000 });
    await new Promise((r) => setTimeout(r, 300));
    expect(router.state.location.search).toHaveProperty("c", "ada");
  });

  it("errorComponent per route menangkap galat render", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const root = createRootRoute();
    const boom = createRoute({ getParentRoute: () => root, path: "/", errorComponent: RouteError, component: () => { throw new Error("boom"); } });
    const router = createRouter({ routeTree: root.addChildren([boom]), history: createMemoryHistory({ initialEntries: ["/"] }) });
    render(<RouterProvider router={router} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Something went wrong");
    spy.mockRestore();
  });

  it("setiap route halaman memasang RouteError", () => {
    for (const f of ["chat", "inbox", "knowledge", "tasks.index", "tasks.activity", "tasks.audit", "tasks.$kind.$id", "settings"]) {
      expect(readFileSync(new NodeURL(`./${f}.tsx`, import.meta.url), "utf8")).toContain("errorComponent: RouteError");
    }
  });
});
