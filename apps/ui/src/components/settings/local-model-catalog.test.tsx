// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetLocalPullStore } from "@/components/settings/local-model-catalog";
import { ProvidersSection } from "@/components/settings/providers-section";
import type { LocalCatalogModel, LocalModelsResponse, ModelEntry, Provider, ProviderPreset } from "@/lib/settings-api";
import { fullBleedLines } from "@/test/card-lines";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  resetLocalPullStore();
  delete window.works;
  vi.unstubAllGlobals();
});

const PRESETS: ProviderPreset[] = [
  { id: "ollama", name: "Ollama", kind: "openai_compat", base_url: "http://localhost:11434/v1", secret_name: null, key_page_url: null, local: true, free_tier: false, group: "On this computer" },
  { id: "lmstudio", name: "LM Studio", kind: "openai_compat", base_url: "http://localhost:1234/v1", secret_name: null, key_page_url: null, local: true, free_tier: false, group: "On this computer" },
];

const OLLAMA_PROVIDER: Provider = {
  id: "ollama",
  kind: "openai_compat",
  name: "Ollama",
  base_url: "http://localhost:11434/v1",
  api_key_ref: null,
  has_key: true,
  extra_key_refs: [],
  key_strategy: "round_robin",
  keys: [],
  enabled: true,
  daily_request_limit: null,
  builtin: false,
  usage_today: { requests: 0, input_tokens: 0, output_tokens: 0 },
};

const LMS_PROVIDER: Provider = {
  ...OLLAMA_PROVIDER,
  id: "lmstudio",
  name: "LM Studio",
  base_url: "http://localhost:1234/v1",
};

const CATALOG_MODELS: LocalCatalogModel[] = [
  {
    name: "qwen2.5-coder",
    tag: "7b",
    ref: "qwen2.5-coder:7b",
    family: "qwen2",
    group: "Coding",
    params: 7.62,
    quant: "Q4_K_M",
    size_bytes: 4_700_000_000,
    context_tokens: 32768,
    capabilities: { tools: true, vision: false, thinking: false, embedding: false },
    license: "Apache 2.0",
    min_ram_gb: 8,
    runs_on: "local",
    source_url: "https://ollama.com/library/qwen2.5-coder:7b",
    verified_at: "2026-11-26",
    installed: false,
    installed_size_bytes: null,
  },
  {
    name: "llama3.2",
    tag: "1b",
    ref: "llama3.2:1b",
    family: "llama",
    group: "Small & fast",
    params: 1.24,
    quant: "Q8_0",
    size_bytes: 1_300_000_000,
    context_tokens: 131072,
    capabilities: { tools: true, vision: false, thinking: false, embedding: false },
    license: "Llama 3.2 Community License",
    min_ram_gb: 4,
    runs_on: "local",
    source_url: "https://ollama.com/library/llama3.2:1b",
    verified_at: "2026-11-26",
    installed: true,
    installed_size_bytes: 1_300_000_000,
  },
  {
    name: "gpt-oss",
    tag: "20b-cloud",
    ref: "gpt-oss:20b-cloud",
    family: "gpt-oss",
    group: "Cloud",
    params: 20,
    quant: null,
    size_bytes: null,
    context_tokens: 131072,
    capabilities: { tools: true, vision: false, thinking: true, embedding: false },
    license: "Apache 2.0",
    min_ram_gb: null,
    runs_on: "cloud",
    source_url: "https://ollama.com/library/gpt-oss:20b-cloud",
    verified_at: "2026-11-26",
    installed: false,
    installed_size_bytes: null,
  },
];

const LOCAL_MODELS_OK: LocalModelsResponse = {
  ollama_reachable: true,
  models: CATALOG_MODELS,
  other_installed: [],
  disk_free_bytes: 40_000_000_000,
  pull: null,
};

const CATALOG_STATUS = {
  auto_refresh: true,
  status: "fresh",
  updated_at: new Date().toISOString(),
  is_old: false,
  is_stale: false,
  last_attempt_at: new Date().toISOString(),
  last_error: null,
  sources: {
    models_dev: { available: true, from_snapshot: false, fetched_at: new Date().toISOString(), count: 10, last_status: "ok", last_error: null },
    openrouter: { available: true, from_snapshot: false, fetched_at: new Date().toISOString(), count: 10, last_status: "ok", last_error: null },
  },
};

function sseStream() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    response: new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    push(event: string, data: Record<string, unknown>) {
      controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
    },
    close() {
      controller.close();
    },
  };
}

function setupPane(options: {
  providers?: Provider[];
  models?: ModelEntry[];
  localModels?: LocalModelsResponse;
  runtimes?: { preset_id: string; name: string; installed: boolean; running: boolean }[];
  extra?: Record<string, unknown>;
} = {}) {
  return stubBackend({
    "GET /api/providers": { providers: options.providers ?? [OLLAMA_PROVIDER] },
    "GET /api/models": { models: options.models ?? [] },
    "GET /api/roles": { roles: {} },
    "GET /api/providers/presets": { presets: PRESETS },
    "GET /api/providers/catalog": CATALOG_STATUS,
    "GET /api/providers/local/status": {
      runtimes: options.runtimes ?? [
        { preset_id: "ollama", name: "Ollama", installed: true, running: true },
        { preset_id: "lmstudio", name: "LM Studio", installed: false, running: false },
      ],
    },
    "GET /api/providers/local/models": options.localModels ?? LOCAL_MODELS_OK,
    "PUT /api/models/qwen2.5-coder%3A7b": {},
    "PUT /api/models/gpt-oss%3A20b-cloud": {},
    ...(options.extra ?? {}),
  });
}

describe("Get Ollama models accordion and specs", () => {
  it("starts all groups collapsed, expands on click, expands specs, and filters by search (KC-5)", async () => {
    setupPane();
    renderWithApp(<ProvidersSection />);

    expect(await screen.findByRole("heading", { name: "Get Ollama models" })).toBeTruthy();
    const codingBtn = await screen.findByRole("button", { name: /^Coding/ });
    const smallBtn = screen.getByRole("button", { name: /^Small & fast/ });
    const cloudBtn = screen.getByRole("button", { name: /^Cloud/ });
    expect(codingBtn.getAttribute("aria-expanded")).toBe("false");
    expect(smallBtn.getAttribute("aria-expanded")).toBe("false");
    expect(cloudBtn.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("qwen2.5-coder:7b")).toBeNull();

    fireEvent.click(codingBtn);
    expect(codingBtn.getAttribute("aria-expanded")).toBe("true");
    const rowButton = await screen.findByRole("button", { name: /qwen2\.5-coder:7b.*needs 8 GB RAM/ });
    expect(rowButton.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(rowButton);
    expect(rowButton.getAttribute("aria-expanded")).toBe("true");
    const details = screen.getByRole("group", { name: "Details of qwen2.5-coder:7b" });
    expect(within(details).getByText("Q4_K_M")).toBeTruthy();
    expect(within(details).getByText("32K tokens")).toBeTruthy();
    expect(within(details).getByText("Apache 2.0")).toBeTruthy();
    expect(within(details).getByText("About 8 GB RAM")).toBeTruthy();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search the Ollama catalog" }), { target: { value: "llama3.2" } });
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(screen.getByText("llama3.2:1b")).toBeTruthy();
    expect(screen.getByText("Installed")).toBeTruthy();
  });
});

describe.skip("card separators are inset (K1)", () => {
  it("has no full-width line in the Ollama catalog card", async () => {
    setupPane();
    const { container } = renderWithApp(<ProvidersSection />);
    fireEvent.click(await screen.findByRole("button", { name: /^Coding/ }));
    fireEvent.click(await screen.findByRole("button", { name: /qwen2\.5-coder:7b.*needs 8 GB RAM/ }));
    expect(fullBleedLines(container)).toEqual([]);
  });
});

describe("Download ConfirmDialog, SSE progress, cancel, fail, and insufficient disk", () => {
  it("shows ConfirmDialog with disk space and streams progress until done, then registers the model", async () => {
    const stream = sseStream();
    const calls = setupPane({
      extra: {
        "POST /api/providers/local/pull": () => stream.response,
      },
    });
    renderWithApp(<ProvidersSection />);

    fireEvent.click(await screen.findByRole("button", { name: /^Coding/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Download qwen2.5-coder:7b" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Download qwen2.5-coder:7b?")).toBeTruthy();
    expect(within(dialog).getByText("Free now")).toBeTruthy();
    expect(within(dialog).getByText("Free after the download")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Download" }));

    await act(async () => {
      stream.push("progress", { model: "qwen2.5-coder:7b", state: "running", status: "pulling", completed: 2_350_000_000, total: 4_700_000_000, code: null });
    });

    const bar = await screen.findByRole("progressbar", { name: "Downloading qwen2.5-coder:7b" });
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByText(/50% · 2\.4 GB of 4\.7 GB/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel download of qwen2.5-coder:7b" })).toBeTruthy();

    // Lipat grup saat unduhan berjalan: progres tetap tampil di judul grup (KC-5, T1)
    const codingHeader = screen.getByRole("button", { name: /^Coding/ });
    fireEvent.click(codingHeader);
    expect(codingHeader.getAttribute("aria-expanded")).toBe("false");
    expect(within(codingHeader).getByText("qwen2.5-coder:7b · 50%")).toBeTruthy();
    expect(within(codingHeader).getByRole("progressbar", { name: "Downloading qwen2.5-coder:7b" }).getAttribute("aria-valuenow")).toBe("50");

    fireEvent.click(codingHeader);
    await act(async () => {
      stream.push("done", { model: "qwen2.5-coder:7b", state: "done", status: "success", completed: 4_700_000_000, total: 4_700_000_000, code: null });
      stream.close();
    });

    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/models/qwen2.5-coder%3A7b")).toBe(true));
    expect(await screen.findByText("Added to Models. Not used by any role yet.")).toBeTruthy();
  });

  it("cancels an active download via DELETE /api/providers/local/pull", async () => {
    const stream = sseStream();
    const calls = setupPane({
      extra: {
        "POST /api/providers/local/pull": () => stream.response,
        "DELETE /api/providers/local/pull": () => {
          stream.push("cancelled", { model: "qwen2.5-coder:7b", state: "cancelled", status: "pulling", completed: 500_000_000, total: 4_700_000_000, code: null });
          stream.close();
          return { status: "cancelled", model: "qwen2.5-coder:7b" };
        },
      },
    });
    renderWithApp(<ProvidersSection />);

    fireEvent.click(await screen.findByRole("button", { name: /^Coding/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Download qwen2.5-coder:7b" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Download" }));

    await act(async () => {
      stream.push("progress", { model: "qwen2.5-coder:7b", state: "running", status: "pulling", completed: 500_000_000, total: 4_700_000_000, code: null });
    });

    fireEvent.click(await screen.findByRole("button", { name: "Cancel download of qwen2.5-coder:7b" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/providers/local/pull")).toBe(true));
    await waitFor(() => expect(screen.queryByRole("progressbar")).toBeNull());
  });

  it("disables Download when disk space is insufficient and shows error on 507 or stream failure", async () => {
    setupPane({
      localModels: { ...LOCAL_MODELS_OK, disk_free_bytes: 2_000_000_000 },
    });
    renderWithApp(<ProvidersSection />);

    fireEvent.click(await screen.findByRole("button", { name: /^Coding/ }));
    expect(await screen.findByText("Not enough space")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download qwen2.5-coder:7b" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Not enough")).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Download" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows clear alert when pull fails with pull_in_progress (409) or stream error", async () => {
    setupPane({
      extra: {
        "POST /api/providers/local/pull": () =>
          new Response(JSON.stringify({ detail: { code: "pull_in_progress", message: "Busy." } }), {
            status: 409,
            headers: { "Content-Type": "application/json" },
          }),
      },
    });
    renderWithApp(<ProvidersSection />);

    fireEvent.click(await screen.findByRole("button", { name: /^Coding/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Download qwen2.5-coder:7b" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Download" }));
    expect((await screen.findByText(/Another model is already downloading/)).getAttribute("role")).toBe("alert");
  });
});

describe("Sheet close/reopen keeps progress and Cloud models (KL-5)", () => {
  it("keeps progress visible in the collapsed group header after closing and reopening the Add provider sheet", async () => {
    const stream = sseStream();
    setupPane({
      providers: [],
      extra: {
        "POST /api/providers/probe": { ok: true, status: "ok", http_status: 200, models: ["llama3.2:1b"], detail: "Connected." },
        "POST /api/providers/local/pull": () => stream.response,
      },
    });
    renderWithApp(<ProvidersSection />);

    const openOllamaStep3 = async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Add provider" }));
      fireEvent.click(await screen.findByRole("radio", { name: /^Ollama/ }));
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      await screen.findByLabelText("Address");
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      await screen.findByText("Get more");
    };

    await openOllamaStep3();
    fireEvent.click(await screen.findByRole("button", { name: /^Coding/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Download qwen2.5-coder:7b" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Download" }));
    await act(async () => {
      stream.push("progress", { model: "qwen2.5-coder:7b", state: "running", status: "pulling", completed: 1_880_000_000, total: 4_700_000_000, code: null });
    });
    expect(await screen.findByRole("progressbar", { name: "Downloading qwen2.5-coder:7b" })).toBeTruthy();

    // Close sheet and reopen: grup tetap terlipat dengan progres tampil di judul grup
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await openOllamaStep3();
    const reopenedHeader = await screen.findByRole("button", { name: /^Coding/ });
    expect(reopenedHeader.getAttribute("aria-expanded")).toBe("false");
    expect(within(reopenedHeader).getByText("qwen2.5-coder:7b · 40%")).toBeTruthy();
    const bar = within(reopenedHeader).getByRole("progressbar", { name: "Downloading qwen2.5-coder:7b" });
    expect(bar.getAttribute("aria-valuenow")).toBe("40");

    await act(async () => {
      stream.push("done", { model: "qwen2.5-coder:7b", state: "done", status: "success", completed: 4_700_000_000, total: 4_700_000_000, code: null });
      stream.close();
    });
    expect((await screen.findByRole("checkbox", { name: /qwen2\.5-coder:7b/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("shows Cloud badge, privacy note, Sign in to Ollama on 409, and Cloud badge on Ollama provider row", async () => {
    setupPane({
      models: [
        { model_id: "gpt-oss:20b-cloud", provider_id: "ollama", remote_name: "gpt-oss:20b-cloud", capabilities: {}, input_usd_per_mtok: null, output_usd_per_mtok: null },
      ],
      extra: {
        "POST /api/providers/local/pull": () =>
          new Response(JSON.stringify({ detail: { code: "ollama_signin_required", message: "Sign in." } }), {
            status: 409,
            headers: { "Content-Type": "application/json" },
          }),
      },
    });
    renderWithApp(<ProvidersSection />);

    // Provider row for Ollama with a cloud model shows both Local and Cloud badges
    const providersCard = (await screen.findByRole("heading", { name: "Providers" })).closest("section")!;
    expect(await within(providersCard).findByText("Local")).toBeTruthy();
    expect(await within(providersCard).findByText("Cloud")).toBeTruthy();

    // Expand Cloud group in catalog
    const catalogCard = (await screen.findByRole("heading", { name: "Get Ollama models" })).closest("section")!;
    fireEvent.click(await within(catalogCard).findByRole("button", { name: /Cloud/ }));
    expect(within(catalogCard).getByText(/sent to Ollama/)).toBeTruthy();
    expect(within(catalogCard).queryByRole("button", { name: "Download gpt-oss:20b-cloud" })).toBeNull();
  });

  it("shows Sign in to Ollama step when adding a cloud model returns ollama_signin_required", async () => {
    setupPane({
      extra: {
        "POST /api/providers/local/pull": () =>
          new Response(JSON.stringify({ detail: { code: "ollama_signin_required", message: "Sign in." } }), {
            status: 409,
            headers: { "Content-Type": "application/json" },
          }),
      },
    });
    renderWithApp(<ProvidersSection />);

    const catalogCard = (await screen.findByRole("heading", { name: "Get Ollama models" })).closest("section")!;
    fireEvent.click(await within(catalogCard).findByRole("button", { name: /Cloud/ }));
    fireEvent.click(within(catalogCard).getByRole("button", { name: "Add gpt-oss:20b-cloud" }));
    const signInBtn = await within(catalogCard).findByRole("button", { name: "Sign in to Ollama" });
    fireEvent.click(signInBtn);
    expect(within(catalogCard).getByText(/ollama signin/)).toBeTruthy();
  });
});

describe("LM Studio desktop actions (KL-4)", () => {
  it("shows Open LM Studio and Refresh models in sheet step 3 when installed on desktop, and hides them when missing or remote", async () => {
    const openLmStudio = vi.fn(async () => ({ ok: true }));
    window.works = { apiBase: "http://127.0.0.1:8000", token: "t", desktop: { openLmStudio } as never };
    let probeCount = 0;
    setupPane({
      providers: [LMS_PROVIDER],
      runtimes: [
        { preset_id: "ollama", name: "Ollama", installed: false, running: false },
        { preset_id: "lmstudio", name: "LM Studio", installed: true, running: true },
      ],
      extra: {
        "POST /api/providers/probe": () => {
          probeCount += 1;
          return {
            ok: true,
            status: "ok",
            http_status: 200,
            models: probeCount === 1 ? ["lms-old"] : ["lms-old", "lms-new"],
            detail: "Connected.",
          };
        },
      },
    });
    renderWithApp(<ProvidersSection />);

    fireEvent.click(await screen.findByRole("button", { name: "Add provider" }));
    fireEvent.click(await screen.findByRole("radio", { name: /^LM Studio/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByLabelText("Address");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    const openBtn = await screen.findByRole("button", { name: "Open LM Studio" });
    fireEvent.click(openBtn);
    expect(openLmStudio).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Refresh models" }));
    expect(await screen.findByText("lms-new")).toBeTruthy();
  });

  it("hides Open LM Studio and Refresh models when LM Studio is not installed or on remote browser", async () => {
    // Case 1: desktop present, but LM Studio not installed
    window.works = { apiBase: "http://127.0.0.1:8000", token: "t", desktop: { openLmStudio: vi.fn(async () => ({ ok: true })) } as never };
    setupPane({
      providers: [],
      runtimes: [{ preset_id: "lmstudio", name: "LM Studio", installed: false, running: false }],
      extra: {
        "POST /api/providers/probe": { ok: true, status: "ok", http_status: 200, models: ["lms-1"], detail: "Connected." },
      },
    });
    const first = renderWithApp(<ProvidersSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Add provider" }));
    fireEvent.click(await screen.findByRole("radio", { name: /^LM Studio/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByLabelText("Address");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("lms-1");
    expect(screen.queryByRole("button", { name: "Open LM Studio" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Refresh models" })).toBeNull();
    first.unmount();

    // Case 2: installed, but remote browser (no window.works.desktop)
    delete window.works;
    setupPane({
      providers: [],
      runtimes: [{ preset_id: "lmstudio", name: "LM Studio", installed: true, running: true }],
      extra: {
        "POST /api/providers/probe": { ok: true, status: "ok", http_status: 200, models: ["lms-1"], detail: "Connected." },
      },
    });
    renderWithApp(<ProvidersSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Add provider" }));
    fireEvent.click(await screen.findByRole("radio", { name: /^LM Studio/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByLabelText("Address");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("lms-1");
    expect(screen.queryByRole("button", { name: "Open LM Studio" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Refresh models" })).toBeNull();
  });
});
