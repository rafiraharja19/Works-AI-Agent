// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ConfirmHost } from "@/lib/confirm";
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

const GROQ = {
  id: "groq",
  kind: "openai_compat",
  name: "Groq",
  base_url: "https://x.test/v1",
  api_key_ref: "secret:groq_api_key",
  extra_key_refs: [],
  key_strategy: "round_robin",
  enabled: true,
  daily_request_limit: null,
  builtin: false,
  has_key: true,
  usage_today: { requests: 0, input_tokens: 0, output_tokens: 0 },
  keys: [{ ref: "secret:groq_api_key", primary: true, state: "active", reason: null, cooldown_seconds: 0, has_key: true, hint: "…9f2a" }],
};
const EMPTY = { ...GROQ, id: "empty", name: "Empty", api_key_ref: "secret:empty_key", has_key: false, keys: [{ ref: "secret:empty_key", primary: true, state: "active", reason: null, cooldown_seconds: 0, has_key: false }] };
const MODEL = { model_id: "llama-x", provider_id: "groq", remote_name: "llama-x", capabilities: {}, input_usd_per_mtok: 1, output_usd_per_mtok: 2 };

async function renderAt(url: string, providers: unknown[] = [GROQ]) {
  const calls = stubBackend({
    "GET /api/providers": { providers },
    "GET /api/models": { models: [MODEL] },
    "GET /api/roles": { roles: {} },
    "PUT /api/secrets/groq_api_key": {},
    "DELETE /api/providers/groq": { ok: true },
  });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConfirmHost />
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, calls };
}

const crumbs = () => screen.getByRole("navigation", { name: "Breadcrumb" });

describe("Settings › Models & keys › provider", () => {
  it("opens from the provider row and keeps key, models and settings on one page", async () => {
    const { router } = await renderAt("/settings?section=models");
    fireEvent.click(await screen.findByRole("button", { name: /Groq.*1 key/ }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ section: "models", provider: "groq" }));
    expect(within(crumbs()).getByText("Groq").getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("region", { name: "Keys for Groq" }).textContent).toContain("…9f2a");
    expect(screen.getByRole("button", { name: /llama-x/ })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Base URL" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Models and keys" })).toBeNull();
    fireEvent.click(within(crumbs()).getByRole("button", { name: "Models & keys" }));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty("provider"));
  });

  it("replaces a key without ever showing the saved one", async () => {
    const { calls } = await renderAt("/settings?section=models&provider=groq");
    fireEvent.click(await screen.findByRole("button", { name: "Replace key …9f2a" }));
    const input = screen.getByLabelText("New value for key …9f2a") as HTMLInputElement;
    expect(input.type).toBe("password");
    expect(input.value).toBe("");
    fireEvent.change(input, { target: { value: "fake-new-value" } });
    fireEvent.click(screen.getByRole("button", { name: "Save key" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/secrets/groq_api_key")?.body).toMatchObject({ value: "fake-new-value" }));
    await waitFor(() => expect(screen.queryByLabelText("New value for key …9f2a")).toBeNull());
  });

  it("offers Add key when the provider has none saved", async () => {
    await renderAt("/settings?section=models&provider=empty", [EMPTY]);
    expect(await screen.findByRole("button", { name: "Add key Key 1" })).toBeTruthy();
  });

  it("removes the provider from the bottom of the page after a confirmation", async () => {
    const { router, calls } = await renderAt("/settings?section=models&provider=groq");
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Remove provider?")).toBeTruthy();
    expect(calls.some((call) => call.key === "DELETE /api/providers/groq")).toBe(false);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/providers/groq")).toBe(true));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty("provider"));
  });
});
