// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProvidersSection } from "@/components/settings/providers-section";
import type { ModelEntry } from "@/lib/settings-api";
import { renderWithApp, stubBackend } from "@/test/render";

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

const backend = (list: ModelEntry[], roles: Record<string, string[]> = {}) =>
  stubBackend({ "GET /api/providers": { providers: PROVIDERS }, "GET /api/models": { models: list }, "GET /api/roles": { roles }, "PUT /api/models/a-1": {}, "DELETE /api/models/a-1": {} });

const group = (name: string) => screen.getByRole("group", { name });
const header = (name: string) => within(group(name)).getAllByRole("button")[0] as HTMLElement;

describe("segments", () => {
  it("shows the three segments, Providers & models first, and one segment at a time", async () => {
    backend(models(2, 0));
    renderWithApp(<ProvidersSection />);
    const bar = await screen.findByRole("radiogroup", { name: "Models and keys" });
    expect(within(bar).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Providers & models", "Roles", "API keys"]);
    expect(await screen.findByRole("heading", { name: "Providers" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Models" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Model catalog" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Roles" })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Roles" }));
    expect(await screen.findByRole("heading", { name: "Roles" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Providers" })).toBeNull();
  });

  it("starts on the requested segment", async () => {
    backend([]);
    stubBackend({ "GET /api/secrets": { secrets: [], storage: "x" } });
    renderWithApp(<ProvidersSection initialSegment="keys" />);
    expect(await screen.findByRole("heading", { name: "API keys" })).toBeTruthy();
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

  it("opens every group when the total is 8 or fewer", async () => {
    backend(models(5, 3));
    renderWithApp(<ProvidersSection />);
    await screen.findByText("a-1");
    expect(header("Alpha").getAttribute("aria-expanded")).toBe("true");
    expect(header("Beta").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("8 models")).toBeTruthy();
  });

  it("opens only the first group when there are more than 8 models, in Providers order", async () => {
    backend(models(5, 5));
    renderWithApp(<ProvidersSection />);
    await screen.findByText("a-1");
    expect(header("Alpha").getAttribute("aria-expanded")).toBe("true");
    expect(header("Beta").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("b-1")).toBeNull();
    expect(within(header("Beta")).getByText("5 models")).toBeTruthy();
    fireEvent.click(header("Beta"));
    expect(await screen.findByText("b-1")).toBeTruthy();
    fireEvent.click(header("Alpha"));
    await waitFor(() => expect(screen.queryByText("a-1")).toBeNull());
  });

  it("shows 8 rows then Show all N models, per group", async () => {
    backend(models(12, 3));
    renderWithApp(<ProvidersSection />);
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
    await screen.findByText("a-1");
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
    await screen.findByText("a-1");
    const search = screen.getByRole("searchbox", { name: "Search models" });
    fireEvent.change(search, { target: { value: "beta" } });
    expect((await screen.findAllByText(/^b-\d$/)).length).toBe(5);
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(await screen.findByText("No model matches “zzz”.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect((search as HTMLInputElement).value).toBe("");
    expect(await screen.findByText("a-1")).toBeTruthy();
  });
});

describe("Models card: accordion", () => {
  it("opens one model at a time, in place, with the used-by text", async () => {
    backend(models(3, 0), { agent_step: ["a-1"], light: ["a-1"] });
    renderWithApp(<ProvidersSection />);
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
    await screen.findByText("a-1");
    expect(screen.queryByRole("group", { name: "New model" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add model" }));
    const form = await screen.findByRole("group", { name: "New model" });
    expect(within(form).getByLabelText("Model ID")).toBeTruthy();
    fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: "New model" })).toBeNull();
  });
});

describe("Providers card and catalog frame", () => {
  it("keeps provider rows to two buttons and Delete… in the ⋯ menu", async () => {
    backend([]);
    renderWithApp(<ProvidersSection />);
    const row = (await screen.findByText("Alpha")).closest("li") as HTMLElement;
    expect(within(row).getAllByRole("button").length).toBeLessThanOrEqual(2);
    fireEvent.keyDown(within(row).getByRole("button", { name: "More actions for Alpha" }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Delete…" })).toBeTruthy();
  });

  it("shows the Model catalog frame without live controls (logic arrives in 22.2-e)", async () => {
    backend([]);
    renderWithApp(<ProvidersSection />);
    expect(await screen.findByRole("heading", { name: "Model catalog" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("switch", { name: "Refresh automatically" }).hasAttribute("disabled")).toBe(true);
  });
});

describe("Roles segment", () => {
  it("does not repeat a role's title in its description", async () => {
    backend([]);
    renderWithApp(<ProvidersSection initialSegment="roles" />);
    expect(await screen.findByText("Fast tasks")).toBeTruthy();
    expect(screen.getByText("Titles and the Auto mode risk check")).toBeTruthy();
    expect(screen.queryByText(/Cheap, fast tasks/)).toBeNull();
  });
});
