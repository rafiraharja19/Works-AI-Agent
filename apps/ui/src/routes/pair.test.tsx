// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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

describe("#/pair", () => {
  it("tanpa kode: keadaan kosong + tombol Back ke Chat", async () => {
    stubBackend({});
    const router = renderAt("/pair");
    expect(await screen.findByText(/Nothing to pair yet/)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Pair this device" })).toBeTruthy();
    expect(document.querySelector("[data-empty-tile]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/chat"));
  });

  it("dengan kode: menukar kode dan tidak menampilkan keadaan kosong", async () => {
    stubBackend({});
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ token: "t" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    renderAt("/pair?code=abc");
    expect(screen.queryByText(/Nothing to pair yet/)).toBeNull();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    vi.unstubAllGlobals();
  });
});
