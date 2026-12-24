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
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PROFILE = { id: "peneliti", name: "Researcher", description: "", instruction: "Research.", model: null, tools: [], skills: [], max_seconds: 120, max_steps: 6, max_result_chars: 2000, builtin: true, enabled: true, warnings: [], availability_warnings: [] };

describe("Settings › Subagents › profile", () => {
  it("drops the old segment address, shows a trail on the profile page and Escape goes back to the list", async () => {
    stubBackend({
      "GET /api/subagents/settings": { enabled: true, max_parallel: 3, max_per_task: 6, max_items_per_call: 5, default_profile: "peneliti", max_tokens_per_subagent: 0, max_tokens_per_task: 0, skill_char_budget: 0 },
      "GET /api/subagents/profiles": { profiles: [PROFILE] },
      "GET /api/subagents/tools": { tools: [] },
    });
    const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/settings?section=subagents&seg=settings"] }) });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /^Researcher/ }));
    expect(router.state.location.search).toEqual({ section: "subagents", profile: "peneliti" });
    const crumbs = await screen.findByRole("navigation", { name: "Breadcrumb" });
    expect(within(crumbs).getByText("Researcher")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(await screen.findByRole("heading", { name: "How they run" })).toBeTruthy();
    await waitFor(() => expect(router.state.location.search).toEqual({ section: "subagents" }));
  });
});
