// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProvidersSection } from "@/components/settings/providers-section";
import type { ModelEntry } from "@/lib/settings-api";
import { fullBleedLines } from "@/test/card-lines";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption, selectedLabel } from "@/test/pick-option";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const provider = (id: string, name: string) => ({
  id,
  kind: "openai_compat",
  name,
  base_url: "https://x.test/v1",
  api_key_ref: `env:${id.toUpperCase()}`,
  extra_key_refs: [],
  key_strategy: "round_robin",
  enabled: true,
  daily_request_limit: null,
  builtin: false,
  has_key: true,
  usage_today: { requests: 0, input_tokens: 0, output_tokens: 0 },
  keys: [{ ref: `env:${id.toUpperCase()}`, primary: true, state: "active", reason: null, cooldown_seconds: 0, has_key: true }],
});
const PROVIDERS = [provider("alpha", "Alpha"), provider("beta", "Beta")];
const model = (model_id: string, provider_id: string, input: number | null = 1, output: number | null = 2): ModelEntry => ({ model_id, provider_id, remote_name: model_id, capabilities: {}, input_usd_per_mtok: input, output_usd_per_mtok: output });

/** `a` modelnya di Alpha (a-1…), `b` di Beta (b-1…). */
const models = (a: number, b: number) => [...Array.from({ length: a }, (_, i) => model(`a-${i + 1}`, "alpha")), ...Array.from({ length: b }, (_, i) => model(`b-${i + 1}`, "beta"))];

const CATALOG_FRESH = {
  auto_refresh: true,
  status: "fresh",
  updated_at: new Date().toISOString(),
  is_old: false,
  is_stale: false,
  last_attempt_at: new Date().toISOString(),
  last_error: null,
  sources: {
    models_dev: { available: true, from_snapshot: false, fetched_at: new Date().toISOString(), count: 100, last_status: "ok", last_error: null },
    openrouter: { available: true, from_snapshot: false, fetched_at: new Date().toISOString(), count: 50, last_status: "ok", last_error: null },
  },
};

const backend = (list: ModelEntry[], roles: Record<string, string[]> = {}, extra: Record<string, unknown> = {}) =>
  stubBackend({
    "GET /api/providers": { providers: PROVIDERS },
    "GET /api/models": { models: list },
    "GET /api/roles": { roles },
    "GET /api/providers/catalog": CATALOG_FRESH,
    "POST /api/providers/catalog/refresh": CATALOG_FRESH,
    "PUT /api/providers/catalog/settings": { ...CATALOG_FRESH, auto_refresh: false },
    "PUT /api/providers/catalog/price-source": { model: list[0] ?? {} },
    "PUT /api/models/a-1": {},
    "DELETE /api/models/a-1": {},
    ...extra,
  });

const group = (name: string) => screen.getByRole("group", { name });
const header = (name: string) => within(group(name)).getAllByRole("button")[0] as HTMLElement;

describe("one page (T4: no segments)", () => {
  it("shows roles, providers, models, other keys and the catalog on one page, without a segment bar", async () => {
    backend(models(2, 0));
    renderWithApp(<ProvidersSection />);
    await screen.findByRole("heading", { name: "Other keys" });
    expect(screen.queryByRole("radiogroup", { name: "Models and keys" })).toBeNull();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    const order = ["Roles", "Providers", "Models", "Other keys", "Model catalog"];
    expect(headings.filter((h) => order.includes(h ?? ""))).toEqual(order);
  });

  it.each([["keys", "Other keys"]] as const)("at=%s scrolls to %s", async (at, heading) => {
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this); };
    backend([]);
    renderWithApp(<ProvidersSection at={at} />);
    await waitFor(() => expect(scrolled).toHaveLength(1));
    await waitFor(() => expect(within(scrolled[0] as HTMLElement).getByRole("heading", { name: heading })).toBeTruthy());
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("Add provider is the only primary action and opens no form by default", async () => {
    backend(models(2, 0));
    renderWithApp(<ProvidersSection />);
    await screen.findByRole("button", { name: "Add provider" });
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.queryByLabelText("ID")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add provider" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.queryByLabelText("ID")).toBeNull(); // form lama hanya di balik "Advanced…"
  });
});

describe("Models card: search, groups, Show all", () => {
  it("shows the count and keeps Search available with zero models (disabled)", async () => {
    backend([]);
    renderWithApp(<ProvidersSection />);
    const search = (await screen.findByRole("searchbox", { name: "Search models" })) as HTMLInputElement;
    expect(search.disabled).toBe(true);
    expect(screen.getByText("0 models")).toBeTruthy();
    expect(screen.getByText("No models yet. Add a provider to get its models, or add one by hand.")).toBeTruthy();
  });

  it("starts every group collapsed even when the total is 8 or fewer (KC-5)", async () => {
    backend(models(5, 3));
    renderWithApp(<ProvidersSection />);
    await screen.findByText("8 models");
    expect(header("Alpha").getAttribute("aria-expanded")).toBe("false");
    expect(header("Beta").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("a-1")).toBeNull();
    expect(screen.queryByText("b-1")).toBeNull();
  });

  it("starts all groups collapsed when there are more than 8 models and toggles on click", async () => {
    backend(models(5, 5));
    renderWithApp(<ProvidersSection />);
    await screen.findByText("10 models");
    expect(header("Alpha").getAttribute("aria-expanded")).toBe("false");
    expect(header("Beta").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("a-1")).toBeNull();
    expect(screen.queryByText("b-1")).toBeNull();
    expect(within(header("Beta")).getByText("5 models")).toBeTruthy();
    fireEvent.click(header("Beta"));
    expect(await screen.findByText("b-1")).toBeTruthy();
    fireEvent.click(header("Alpha"));
    expect(await screen.findByText("a-1")).toBeTruthy();
    fireEvent.click(header("Alpha"));
    await waitFor(() => expect(screen.queryByText("a-1")).toBeNull());
  });

  it("shows 8 rows then Show all N models, per group", async () => {
    backend(models(12, 3));
    renderWithApp(<ProvidersSection />);
    await screen.findByText("15 models");
    fireEvent.click(header("Alpha"));
    await screen.findByText("a-1");
    expect(within(group("Alpha")).getAllByRole("listitem")).toHaveLength(8);
    fireEvent.click(within(group("Alpha")).getByRole("button", { name: /Show all 12 models/ }));
    expect(within(group("Alpha")).getAllByRole("listitem")).toHaveLength(12);
    expect(within(group("Alpha")).getByRole("button", { name: /Show fewer/ })).toBeTruthy();
    expect(within(group("Beta")).queryByRole("button", { name: /Show all/ })).toBeNull();
  });

  it("search crosses groups, opens the groups that match, and shows N of M", async () => {
    backend(models(5, 5));
    renderWithApp(<ProvidersSection />);
    await screen.findByText("10 models");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search models" }), { target: { value: "b-3" } });
    expect(await screen.findByText("b-3")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Alpha" })).toBeNull();
    expect(header("Beta").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("1 of 10")).toBeTruthy();
    expect(within(header("Beta")).getByText("1 of 5")).toBeTruthy();
  });

  it("search also matches the provider name, and an empty result offers Clear search", async () => {
    backend(models(5, 5));
    renderWithApp(<ProvidersSection />);
    await screen.findByText("10 models");
    const search = screen.getByRole("searchbox", { name: "Search models" });
    fireEvent.change(search, { target: { value: "beta" } });
    expect((await screen.findAllByText(/^b-\d$/)).length).toBe(5);
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(await screen.findByText("No model matches “zzz”.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect((search as HTMLInputElement).value).toBe("");
    expect(header("Alpha").getAttribute("aria-expanded")).toBe("false");
    expect(header("Beta").getAttribute("aria-expanded")).toBe("false");
  });
});

describe("Models card: accordion", () => {
  it("opens one model at a time, in place, with the used-by text", async () => {
    backend(models(3, 0), { agent_step: ["a-1"], light: ["a-1"] });
    renderWithApp(<ProvidersSection />);
    await screen.findByRole("group", { name: "Alpha" });
    fireEvent.click(header("Alpha"));
    const first = await screen.findByRole("button", { name: /a-1/ });
    expect(within(first).getByText("Chat · Fast tasks")).toBeTruthy();
    fireEvent.click(first);
    expect(first.getAttribute("aria-expanded")).toBe("true");
    expect(within(screen.getByRole("group", { name: "Details of a-1" })).getByText("Used by: Chat, Fast tasks")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^a-2/ }));
    expect(screen.queryByRole("group", { name: "Details of a-1" })).toBeNull();
    expect(screen.getByRole("group", { name: "Details of a-2" })).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Details of a-2" })).getByText("Used by: Not used by any role yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^a-2/ }));
    expect(screen.queryByRole("group", { name: "Details of a-2" })).toBeNull();
  });

  it("saves changes and deletes from the ⋯ menu with a confirmation", async () => {
    const calls = backend(models(2, 0));
    renderWithApp(<ProvidersSection />);
    await screen.findByRole("group", { name: "Alpha" });
    fireEvent.click(header("Alpha"));
    fireEvent.click(await screen.findByRole("button", { name: /a-1/ }));
    fireEvent.change(screen.getByLabelText("Price in, USD per M tokens"), { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/models/a-1")?.body).toMatchObject({ input_usd_per_mtok: 0.5, provider_id: "alpha" }));
    fireEvent.click(await screen.findByRole("button", { name: /a-1/ })); // Save changes menutup baris; buka lagi untuk menu ⋯
    fireEvent.keyDown(await screen.findByRole("button", { name: "More actions for a-1" }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Delete model…" })).toBeTruthy();
  });

  it("Add model (secondary) opens a new-model form above the list and Cancel closes it", async () => {
    backend(models(2, 0));
    renderWithApp(<ProvidersSection />);
    await screen.findByRole("group", { name: "Alpha" });
    expect(screen.queryByRole("group", { name: "New model" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add model" }));
    const form = await screen.findByRole("group", { name: "New model" });
    expect(within(form).getByLabelText("Model ID")).toBeTruthy();
    fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: "New model" })).toBeNull();
  });
});

describe("Providers card and catalog frame", () => {
  it("puts Enabled switch at the top of the provider settings and states up to 49 extra keys (25c.1)", async () => {
    backend([]);
    renderWithApp(<ProvidersSection providerId="alpha" />);
    const enabledSwitch = await screen.findByRole("switch", { name: "Enabled" });
    const idInput = screen.getByLabelText("ID");
    expect((enabledSwitch.compareDocumentPosition(idInput) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
    expect(screen.getByText(/up to 49/)).toBeTruthy();
    expect(screen.queryByText(/up to 7/)).toBeNull();
  });

  it("shows live Model catalog card: fresh, refresh, auto-refresh toggle, failed fallback, and Old badge", async () => {
    const calls = backend([]);
    renderWithApp(<ProvidersSection />);
    expect(await screen.findByRole("heading", { name: "Model catalog" })).toBeTruthy();
    expect(await screen.findByText(/models\.dev and OpenRouter/)).toBeTruthy();
    expect(screen.getByText(/OpenRouter prices are what OpenRouter charges/)).toBeTruthy();
    const refreshBtn = screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement;
    expect(refreshBtn.disabled).toBe(false);
    fireEvent.click(refreshBtn);
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/providers/catalog/refresh")).toBe(true));

    const toggle = screen.getByRole("switch", { name: "Refresh automatically" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/providers/catalog/settings")?.body).toEqual({ auto_refresh: false }));

    cleanup();
    const oldTime = "2026-09-01T00:00:00Z";
    backend([], {}, {
      "GET /api/providers/catalog": {
        ...CATALOG_FRESH,
        status: "failed",
        updated_at: oldTime,
        is_old: true,
        last_error: "not_reachable",
      },
    });
    renderWithApp(<ProvidersSection />);
    expect(await screen.findByText(/Could not reach the catalog\. Works keeps using the last copy from/)).toBeTruthy();
    expect(screen.getByText("Old")).toBeTruthy();
  });

  it("shows Price source selector in model details with only available catalog sources and updates choice", async () => {
    const entry: ModelEntry = {
      model_id: "a-1",
      provider_id: "alpha",
      remote_name: "a-1",
      capabilities: {},
      input_usd_per_mtok: null,
      output_usd_per_mtok: null,
      effective_input_usd_per_mtok: 0.15,
      effective_output_usd_per_mtok: 0.6,
      price_source: "openrouter",
      price_source_choice: null,
      catalog_prices: { models_dev: { input: 0.2, output: 0.8 }, openrouter: { input: 0.15, output: 0.6 } },
    };
    const noOrEntry: ModelEntry = {
      model_id: "a-2",
      provider_id: "alpha",
      remote_name: "a-2",
      capabilities: {},
      input_usd_per_mtok: null,
      output_usd_per_mtok: null,
      effective_input_usd_per_mtok: 0.59,
      effective_output_usd_per_mtok: 0.79,
      price_source: "models_dev",
      price_source_choice: null,
      catalog_prices: { models_dev: { input: 0.59, output: 0.79 } },
    };
    const calls = backend([entry, noOrEntry]);
    renderWithApp(<ProvidersSection />);
    await screen.findByRole("group", { name: "Alpha" });
    fireEvent.click(header("Alpha"));
    expect(await screen.findByText("$0.15 / $0.60")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^a-1/ }));
    await screen.findByRole("combobox", { name: "Price source" });
    expect(selectedLabel("Price source")).toBe("OpenRouter");
    fireEvent.click(screen.getByRole("combobox", { name: "Price source" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Manual", "models.dev", "OpenRouter"]);
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    expect(screen.getByText("OpenRouter price, not direct. Buying from the provider can cost less.")).toBeTruthy();
    pickOption("Price source", "models.dev");
    await waitFor(() =>
      expect(calls.find((call) => call.key === "PUT /api/providers/catalog/price-source")?.body).toEqual({
        provider_id: "alpha",
        model_id: "a-1",
        source: "models_dev",
      }),
    );

    // Model tanpa entri OpenRouter hanya menawarkan Manual dan models.dev
    fireEvent.click(screen.getByRole("button", { name: /^a-2/ }));
    await screen.findByRole("combobox", { name: "Price source" });
    fireEvent.click(screen.getByRole("combobox", { name: "Price source" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Manual", "models.dev"]);
  });
});

describe("card separators are inset (K1)", () => {
  it("has no full-width line on the list page, with roles, a model and Advanced open", async () => {
    backend(models(10, 1), {}, { "GET /api/secrets": { secrets: [{ name: "tavily_api_key", label: "Tavily", known: true, stored: false, decryptable: true, source: "none", env_name: "TAVILY_API_KEY", last4: null }], storage: "test" } });
    const { container } = renderWithApp(<ProvidersSection />);
    await screen.findByRole("button", { name: "Add key for Tavily" });
    fireEvent.click((await screen.findAllByRole("button", { name: "Fallbacks" }))[0]!);
    fireEvent.click(header("Alpha"));
    fireEvent.click(screen.getByRole("button", { name: /^a-1/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Advanced/ }));
    expect(fullBleedLines(container)).toEqual([]);
  });

  it("has no full-width line on a provider page", async () => {
    backend(models(2, 0));
    const { container } = renderWithApp(<ProvidersSection providerId="alpha" />);
    fireEvent.click(await screen.findByRole("button", { name: /^a-1/ }));
    expect(fullBleedLines(container)).toEqual([]);
  });
});

describe("Roles card", () => {
  it("does not repeat a role's title in its description", async () => {
    backend([]);
    renderWithApp(<ProvidersSection />);
    expect(await screen.findByText("Fast tasks")).toBeTruthy();
    expect(screen.getByText("Titles, summaries, next-message suggestions, and the Auto mode risk check")).toBeTruthy();
    expect(screen.queryByText(/Cheap, fast tasks/)).toBeNull();
  });
});
