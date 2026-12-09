// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProvidersSection } from "@/components/settings/providers-section";
import { KeysSection } from "@/components/settings/keys-section";
import type { ProviderPreset } from "@/lib/settings-api";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const preset = (id: string, name: string, extra: Partial<ProviderPreset> = {}): ProviderPreset => ({
  id,
  name,
  kind: "openai_compat",
  base_url: `https://${id}.test/v1`,
  secret_name: `${id}_api_key`,
  key_page_url: `https://${id}.test/keys`,
  local: false,
  free_tier: false,
  group: "Cloud",
  ...extra,
});
const PRESETS = [
  preset("ollama", "Ollama", { local: true, base_url: "http://localhost:11434/v1", secret_name: null, key_page_url: null, group: "On this computer" }),
  preset("groq", "Groq", { free_tier: true }),
  preset("mistral", "Mistral"),
];
const OK = { ok: true, status: "ok", http_status: 200, models: ["m-1", "m-2", "m-3", "m-4"], detail: "Connected." };

function setup(extra: Record<string, unknown> = {}) {
  const calls = stubBackend({
    "GET /api/providers": { providers: [] },
    "GET /api/models": { models: [] },
    "GET /api/roles": { roles: {} },
    "GET /api/providers/presets": { presets: PRESETS },
    "POST /api/providers/probe": OK,
    "POST /api/providers/quick-add": { provider: {}, models: [] },
    ...extra,
  });
  const rendered = renderWithApp(<ProvidersSection />);
  return Object.assign(calls, { client: rendered.client });
}

const openSheet = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Add provider" }));
  return screen.findByRole("dialog");
};
const pickPreset = async (name: string) => {
  fireEvent.click(await screen.findByRole("radio", { name: new RegExp(`^${name}`) }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
};

describe("step 1: choose a provider", () => {
  it("groups presets (On this computer first), shows badges and the N of M count, and filters", async () => {
    setup();
    const dialog = await openSheet();
    expect(within(dialog).getByText("Step 1 of 3 · Choose where the models run")).toBeTruthy();
    await within(dialog).findByRole("radio", { name: /Ollama/ });
    expect(within(dialog).getAllByRole("radiogroup").map((group) => group.getAttribute("aria-label"))).toEqual(["On this computer", "Cloud"]);
    expect(within(dialog).getByText("Local")).toBeTruthy();
    expect(within(dialog).getByText("Free tier")).toBeTruthy();
    expect(within(dialog).getByText("3 of 3")).toBeTruthy();
    // 30.5b: logo di kiri nama tiap preset, tersembunyi dari pembaca layar
    const ollamaRow = within(dialog).getByRole("radio", { name: /Ollama/ });
    expect(ollamaRow.querySelector('[data-provider-logo="ollama"][aria-hidden="true"]')).not.toBeNull();
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search providers" }), { target: { value: "gro" } });
    expect(within(dialog).getByText("1 of 3")).toBeTruthy();
    expect(within(dialog).queryByRole("radio", { name: /Ollama/ })).toBeNull();
  });

  it("keeps Continue off until a provider is picked, and Advanced opens the old form", async () => {
    setup();
    const dialog = await openSheet();
    await within(dialog).findByRole("radio", { name: /Groq/ });
    expect((within(dialog).getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Advanced…" }));
    expect(await screen.findByLabelText("ID")).toBeTruthy();
    expect(screen.getByText("Add a provider by hand")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("searchbox", { name: "Search providers" })).toBeTruthy();
  });
});

describe("Ollama and Groq without typing an id, a URL or secret:", () => {
  it("adds Ollama: address prefilled, no key, local models priced free", async () => {
    const calls = setup();
    const invalidate = vi.spyOn(calls.client, "invalidateQueries");
    await openSheet();
    await pickPreset("Ollama");
    const address = (await screen.findByLabelText("Address")) as HTMLInputElement;
    expect(address.value).toBe("http://localhost:11434/v1");
    expect(screen.getByText("No key is needed. Models stay on this computer.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Step 3 of 3 · Ollama offers 4 models")).toBeTruthy();
    // tiga pertama tercentang
    expect((screen.getByRole("checkbox", { name: /m-1/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: /m-4/ }) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Add 3 models" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const add = calls.find((call) => call.key === "POST /api/providers/quick-add")!.body as { preset_id: string; models: { model_id: string; input_usd_per_mtok: number }[] };
    expect(add.preset_id).toBe("ollama");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["setup-status"] });
    expect(add.models.map((m) => m.model_id)).toEqual(["m-1", "m-2", "m-3"]);
    expect(add.models[0].input_usd_per_mtok).toBe(0);
    expect(calls.find((call) => call.key === "POST /api/providers/probe")!.body).toMatchObject({ base_url: "http://localhost:11434/v1", api_key: null });
  });

  it("adds Groq: pastes a key, sends it once to probe and quick-add, models show No price", async () => {
    const calls = setup();
    await openSheet();
    await pickPreset("Groq");
    expect(await screen.findByText("Step 2 of 3 · Paste your API key")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Get a key from Groq" }).getAttribute("href")).toBe("https://groq.test/keys");
    const key = screen.getByLabelText("API key") as HTMLInputElement;
    expect(key.type).toBe("password");
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(key, { target: { value: "gsk_test_key" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Step 3 of 3 · Groq offers 4 models");
    expect(screen.getAllByText("No price")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Add 3 models" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.find((call) => call.key === "POST /api/providers/probe")!.body).toMatchObject({ api_key: "gsk_test_key" });
    expect(calls.find((call) => call.key === "POST /api/providers/quick-add")!.body).toMatchObject({ preset_id: "groq", api_key: "gsk_test_key" });
  });

  it("shows catalog prices in step 3 without writing them as manual prices to quick-add", async () => {
    const calls = setup({
      "POST /api/providers/probe": {
        ...OK,
        catalog: {
          "m-1": { input_usd_per_mtok: 0.59, output_usd_per_mtok: 0.79, price_source: "models_dev", capabilities: { vision: true, max_output_tokens: 8192 } },
        },
      },
    });
    await openSheet();
    await pickPreset("Groq");
    fireEvent.change(await screen.findByLabelText("API key"), { target: { value: "gsk_test_key" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("$0.59 / $0.79")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add 3 models" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const add = calls.find((call) => call.key === "POST /api/providers/quick-add")!.body as { models: { model_id: string; input_usd_per_mtok?: number; capabilities?: Record<string, unknown> }[] };
    expect(add.models[0].input_usd_per_mtok).toBeUndefined();
    expect(add.models[0].capabilities).toEqual({ vision: true, max_output_tokens: 8192 });
  });

  it("sends a changed local address as a custom provider", async () => {
    const calls = setup();
    await openSheet();
    await pickPreset("Ollama");
    fireEvent.change(await screen.findByLabelText("Address"), { target: { value: "http://localhost:9999/v1" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText(/Step 3 of 3/);
    fireEvent.click(screen.getByRole("button", { name: "Add 3 models" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/providers/quick-add")).toBe(true));
    expect(calls.find((call) => call.key === "POST /api/providers/quick-add")!.body).toMatchObject({ provider_id: "ollama", kind: "openai_compat", name: "Ollama", base_url: "http://localhost:9999/v1" });
  });
});

describe("probe errors, cancel and Esc", () => {
  it("shows a rejected key inline and stays on step 2", async () => {
    setup({ "POST /api/providers/probe": { ok: false, status: "key_rejected", http_status: 401, models: [], detail: "The provider rejected the key." } });
    await openSheet();
    await pickPreset("Groq");
    fireEvent.change(await screen.findByLabelText("API key"), { target: { value: "bad-key-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect((await screen.findByRole("alert")).textContent).toBe("The provider rejected the key. Check that you copied all of it.");
    expect(screen.getByText("Step 2 of 3 · Paste your API key")).toBeTruthy();
  });

  it("tells the owner to start a local provider that does not answer", async () => {
    setup({ "POST /api/providers/probe": { ok: false, status: "not_reachable", http_status: null, models: [], detail: "Could not reach the provider." } });
    await openSheet();
    await pickPreset("Ollama");
    await screen.findByLabelText("Address");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Nothing is answering at this address. Start Ollama and try again.");
  });

  describe("Start button for a local provider (25.2)", () => {
    const DOWN = { ok: false, status: "not_reachable", http_status: null, models: [], detail: "Could not reach the provider." };
    const status = (installed: boolean, running = false) => ({ runtimes: [{ preset_id: "ollama", name: "Ollama", installed, running }] });
    const reach = async () => {
      await openSheet();
      await pickPreset("Ollama");
      await screen.findByLabelText("Address");
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      await screen.findByText("Nothing is answering at this address. Start Ollama and try again.");
    };

    it("starts Ollama once with only its preset id, then probes again and moves on", async () => {
      let probes = 0;
      const calls = setup({
        "GET /api/providers/local/status": status(true),
        "POST /api/providers/local/start": { status: "started", preset_id: "ollama", name: "Ollama", spawned: true },
        "POST /api/providers/probe": () => (++probes === 1 ? DOWN : OK),
      });
      await reach();
      fireEvent.click(await screen.findByRole("button", { name: "Start Ollama" }));
      expect(await screen.findByText("Step 3 of 3 · Ollama offers 4 models")).toBeTruthy();
      const starts = calls.filter((call) => call.key === "POST /api/providers/local/start");
      expect(starts.map((call) => call.body)).toEqual([{ preset_id: "ollama" }]);
      expect(probes).toBe(2);
    });

    it("shows no button when the program is not installed", async () => {
      setup({ "GET /api/providers/local/status": status(false), "POST /api/providers/probe": DOWN });
      await reach();
      await waitFor(() => expect(screen.queryByRole("button", { name: "Start Ollama" })).toBeNull());
    });

    it("shows no button when the server is already running", async () => {
      setup({ "GET /api/providers/local/status": status(true, true), "POST /api/providers/probe": DOWN });
      await reach();
      await waitFor(() => expect(screen.queryByRole("button", { name: "Start Ollama" })).toBeNull());
    });

    it("keeps the sheet on step 2 and explains a start that timed out", async () => {
      setup({
        "GET /api/providers/local/status": status(true),
        "POST /api/providers/local/start": { status: "timeout", preset_id: "ollama", name: "Ollama", spawned: true },
        "POST /api/providers/probe": DOWN,
      });
      await reach();
      fireEvent.click(await screen.findByRole("button", { name: "Start Ollama" }));
      expect(await screen.findByText("Ollama did not answer within 20 seconds. Start it yourself, then try again.")).toBeTruthy();
      expect(screen.getByText("Step 2 of 3 · Check the address")).toBeTruthy();
    });
  });

  it("shows a refused address (HTTP error) inline", async () => {
    setup({ "POST /api/providers/probe": () => new Response(JSON.stringify({ detail: { code: "bad_request", message: "That address is not allowed." } }), { status: 400, headers: { "Content-Type": "application/json" } }) });
    await openSheet();
    await pickPreset("Ollama");
    await screen.findByLabelText("Address");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect((await screen.findByRole("alert")).textContent).toContain("That address is not allowed.");
  });

  it("continues with a typed model name when the provider has no model list", async () => {
    const calls = setup({ "POST /api/providers/probe": { ok: true, status: "no_model_list", http_status: 404, models: [], detail: "x" } });
    await openSheet();
    await pickPreset("Ollama");
    await screen.findByLabelText("Address");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const name = await screen.findByLabelText("Model name");
    expect((screen.getByRole("button", { name: "Add models" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(name, { target: { value: "my-model" } });
    fireEvent.click(screen.getByRole("button", { name: "Add 1 model" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/providers/quick-add")).toBe(true));
    expect((calls.find((call) => call.key === "POST /api/providers/quick-add")!.body as { models: { model_id: string }[] }).models[0].model_id).toBe("my-model");
  });

  it("shows a quick-add conflict inline and keeps the sheet open", async () => {
    setup({ "POST /api/providers/quick-add": () => new Response(JSON.stringify({ detail: { code: "conflict", message: "A provider with id 'ollama' already exists." } }), { status: 409, headers: { "Content-Type": "application/json" } }) });
    await openSheet();
    await pickPreset("Ollama");
    await screen.findByLabelText("Address");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText(/Step 3 of 3/);
    fireEvent.click(screen.getByRole("button", { name: "Add 3 models" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already exists");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("Cancel and Esc close the sheet without saving", async () => {
    const calls = setup();
    await openSheet();
    await screen.findByRole("radio", { name: /Groq/ });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await openSheet();
    await pickPreset("Groq");
    await screen.findByLabelText("API key");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.some((call) => call.key === "POST /api/providers/quick-add")).toBe(false);
  });

  it("Step 3 error stays visible outside scroll area and Google Gemini preset submits quick-add", async () => {
    const geminiPreset = { id: "gemini", name: "Google Gemini", kind: "gemini", base_url: "", secret_name: "gemini_api_key", key_page_url: "https://aistudio.google.com/apikey", local: false, free_tier: true, group: "Cloud" };
    let failOnce = true;
    const calls = setup({
      "GET /api/providers/presets": { presets: [geminiPreset] },
      "POST /api/providers/probe": { ok: true, status: "ok", http_status: 200, models: ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"], detail: "" },
      "POST /api/providers/quick-add": () =>
        failOnce
          ? ((failOnce = false), new Response(JSON.stringify({ detail: "Temporary failure" }), { status: 400, headers: { "Content-Type": "application/json" } }))
          : { provider: { id: "gemini" }, models: [{ model_id: "gemini-3.1-flash-lite" }, { model_id: "gemini-3.5-flash-lite" }] },
    });
    await openSheet();
    await pickPreset("Google Gemini");
    fireEvent.change(await screen.findByLabelText("API key"), { target: { value: "AIzaFakeKey1234567890" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Step 3 of 3 · Google Gemini offers 2 models");

    fireEvent.click(screen.getByRole("button", { name: "Add 2 models" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Temporary failure");

    fireEvent.click(screen.getByRole("button", { name: "Add 2 models" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const submitted = calls.filter((call) => call.key === "POST /api/providers/quick-add");
    expect(submitted).toHaveLength(2);
    expect(submitted[1].body).toEqual({
      preset_id: "gemini",
      api_key: "AIzaFakeKey1234567890",
      models: [{ model_id: "gemini-3.1-flash-lite" }, { model_id: "gemini-3.5-flash-lite" }],
    });
  });
});

describe("Edit provider", () => {
  it("opens the by-hand sheet already filled in", async () => {
    stubBackend({
      "GET /api/providers": {
        providers: [{ id: "alpha", kind: "openai_compat", name: "Alpha", base_url: "https://a.test/v1", api_key_ref: "secret:alpha_key", extra_key_refs: [], key_strategy: "round_robin", enabled: true, daily_request_limit: null, builtin: false, has_key: true, usage_today: { requests: 0, input_tokens: 0, output_tokens: 0 }, keys: [{ ref: "secret:alpha_key", primary: true, state: "active", reason: null, cooldown_seconds: 0, has_key: true }] }],
      },
      "GET /api/models": { models: [] },
      "GET /api/roles": { roles: {} },
    });
    renderWithApp(<ProvidersSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Edit Alpha")).toBeTruthy();
    expect((within(dialog).getByLabelText("ID") as HTMLInputElement).value).toBe("alpha");
    expect((within(dialog).getByLabelText("Base URL") as HTMLInputElement).value).toBe("https://a.test/v1");
  });
});

describe("API keys: Telegram token", () => {
  it("is not listed", async () => {
    stubBackend({
      "GET /api/secrets": {
        storage: "x",
        secrets: [
          { name: "telegram_bot_token", label: "Telegram bot token", known: true, env_name: null, source: "gui", stored: true, decryptable: true, last4: "abcd", updated_at: null, env_present: false },
          { name: "groq_api_key", label: "Groq API key", known: true, env_name: null, source: "gui", stored: true, decryptable: true, last4: "wxyz", updated_at: null, env_present: false },
        ],
      },
    });
    renderWithApp(<KeysSection />);
    await screen.findByText("Groq");
    expect(screen.queryByText(/Telegram/)).toBeNull();
  });
});
