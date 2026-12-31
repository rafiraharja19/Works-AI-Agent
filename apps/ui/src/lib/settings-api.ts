/** Klien tipis untuk endpoint pengaturan backend (provider, kunci API, izin folder, MCP, subagent, anggaran, backup). */

import { ApiError, apiJson, apiUrl, authHeaders } from "@/lib/api";

const enc = encodeURIComponent;

// --- provider, model, peran -------------------------------------------------------------------------------------------

export type ProviderKind = "gemini" | "openai_compat" | "anthropic";

export type ProviderKey = {
  ref: string;
  primary: boolean;
  state: "active" | "cooldown" | "disabled";
  reason: string | null;
  cooldown_seconds: number;
  has_key: boolean;
  hint?: string | null;
  cooldown_until?: string | null;
  calls?: number;
  tokens?: number;
  last_error_code?: number | null;
};

export type KeyImportCounts = {
  found: number;
  duplicates: number;
  invalid: number;
  total: number;
};

export type KeyImportResult = KeyImportCounts & {
  provider: Provider;
};

export class KeyLimitError extends ApiError {
  constructor(message: string, readonly counts: KeyImportCounts) {
    super("http", message, 409, "key_limit");
    this.name = "KeyLimitError";
  }
}

export type KeyStrategy = "round_robin" | "priority";

export type Provider = {
  id: string;
  kind: ProviderKind;
  name: string;
  base_url: string | null;
  api_key_ref: string | null;
  has_key: boolean;
  /** Kunci tambahan pool (15.3-e) dan status tiap kunci; tanpa nilai kunci. */
  extra_key_refs: string[];
  /** Urutan pemakaian kunci (15.10-d): bergiliran atau kunci utama dulu. */
  key_strategy?: KeyStrategy;
  keys: ProviderKey[];
  enabled: boolean;
  daily_request_limit: number | null;
  builtin: boolean;
  usage_today: { requests: number; input_tokens: number; output_tokens: number };
};

export type ProviderInput = {
  kind: ProviderKind;
  name: string;
  base_url: string | null;
  api_key_ref: string | null;
  enabled: boolean;
  daily_request_limit: number | null;
  /** Tidak dikirim = tidak berubah; daftar (juga kosong) menggantikan pool. */
  extra_key_refs?: string[];
  /** Tidak dikirim = tidak berubah. */
  key_strategy?: KeyStrategy;
};

export type PriceSource = "manual" | "models_dev" | "openrouter" | "none";
export type PriceSourceChoice = "manual" | "models_dev" | "openrouter";

export type ModelEntry = {
  model_id: string;
  provider_id: string;
  remote_name: string;
  capabilities: Record<string, unknown>;
  input_usd_per_mtok: number | null;
  output_usd_per_mtok: number | null;
  /** Harga efektif setelah digabung dengan katalog (25.4, D-4); harga manual selalu menang dan katalog tidak ditulis ke provider_models. */
  effective_input_usd_per_mtok?: number | null;
  effective_output_usd_per_mtok?: number | null;
  price_source?: PriceSource;
  price_source_choice?: PriceSourceChoice | null;
  catalog_prices?: Partial<Record<"models_dev" | "openrouter", { input: number; output: number }>>;
  /** Turunan harga di backend (15.10-c): free, cheap (input ≤ $1 per juta token), paid, unpriced, atau default (model bawaan tanpa harga). */
  cost_label?: "free" | "cheap" | "paid" | "unpriced" | "default";
};

export type ModelInput = {
  provider_id: string;
  remote_name: string | null;
  capabilities: Record<string, unknown>;
  input_usd_per_mtok: number | null;
  output_usd_per_mtok: number | null;
};

/** Preset bawaan untuk sheet Add provider (22.2-a). */
export type ProviderPreset = {
  id: string;
  name: string;
  kind: ProviderKind;
  base_url: string;
  secret_name: string | null;
  key_page_url: string | null;
  local: boolean;
  free_tier: boolean;
  group: string;
};

/** Hasil uji sambungan (22.2-b): `ok`, `no_model_list`, dan `rate_limited` boleh lanjut; kunci tidak pernah dikembalikan. */
export type ProbeCatalogEntry = {
  input_usd_per_mtok: number | null;
  output_usd_per_mtok: number | null;
  price_source: PriceSource;
  capabilities: Record<string, unknown>;
};

export type ProbeResult = {
  ok: boolean;
  status: "ok" | "key_rejected" | "not_reachable" | "no_model_list" | "rate_limited" | "http_error" | "bad_response";
  http_status: number | null;
  models: string[];
  catalog?: Record<string, ProbeCatalogEntry>;
  detail: string;
};

/** Status katalog harga dan kapabilitas model (25.4, ADR §9). */
export type ModelCatalogError = "not_reachable" | "key_rejected" | "rate_limited" | "invalid_catalog";
export type ModelCatalogSourceStatus = {
  available: boolean;
  from_snapshot: boolean;
  fetched_at: string | null;
  count: number;
  last_status: string;
  last_error: ModelCatalogError | null;
};
export type ModelCatalogStatus = {
  auto_refresh: boolean;
  status: "fresh" | "stale" | "old" | "partial" | "failed" | "empty";
  updated_at: string | null;
  is_old: boolean;
  is_stale: boolean;
  last_attempt_at: string | null;
  last_error: ModelCatalogError | null;
  sources: { models_dev: ModelCatalogSourceStatus; openrouter: ModelCatalogSourceStatus };
};

/** Server lokal yang bisa dinyalakan Works (25.2): hanya Ollama dan LM Studio; `installed` = ada di lokasi pasang resmi. */
export type LocalRuntime = { preset_id: string; name: string; installed: boolean; running: boolean };
export type LocalStartStatus = "already_running" | "not_installed" | "started" | "timeout" | "failed";
export type LocalStartResult = { status: LocalStartStatus; preset_id: string; name: string; spawned: boolean };

/** Katalog dan unduh model Ollama (25.5 / 25.8, KL-5). */
export type LocalCatalogGroup = "Coding" | "General" | "Small & fast" | "Vision" | "Embeddings" | "Cloud";
export type LocalModelCapabilities = { tools: boolean; vision: boolean; thinking: boolean; embedding: boolean };
export type LocalPullSnapshot = {
  model: string;
  state: "running" | "done" | "cancelled" | "failed";
  status: string;
  completed: number;
  total: number;
  code: string | null;
};
export type LocalCatalogModel = {
  name: string;
  tag: string;
  ref: string;
  family: string;
  group: LocalCatalogGroup;
  params: number;
  quant: string | null;
  size_bytes: number | null;
  context_tokens: number;
  capabilities: LocalModelCapabilities;
  license: string;
  min_ram_gb: number | null;
  runs_on: "local" | "cloud";
  source_url: string;
  verified_at: string;
  installed: boolean;
  installed_size_bytes: number | null;
};
export type LocalModelsResponse = {
  ollama_reachable: boolean;
  models: LocalCatalogModel[];
  other_installed: { name: string; size_bytes: number | null }[];
  disk_free_bytes: number | null;
  pull: LocalPullSnapshot | null;
};

export class LocalPullError extends ApiError {
  constructor(
    message: string,
    status: number,
    code: string,
    readonly requiredBytes?: number,
    readonly freeBytes?: number,
  ) {
    super("http", message, status, code);
    this.name = "LocalPullError";
  }
}

async function pullLocalModelStream(
  model: string,
  onEvent: (kind: "progress" | "done" | "cancelled" | "error", data: LocalPullSnapshot) => void,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(apiUrl("/api/providers/local/pull"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...authHeaders() },
      body: JSON.stringify({ model }),
      signal,
    });
  } catch {
    throw new ApiError("offline", "Works could not reach the local backend.");
  }
  if (!response.ok) {
    let code = "ollama_error";
    let message = `Request failed (${response.status})`;
    let requiredBytes: number | undefined;
    let freeBytes: number | undefined;
    try {
      const body = (await response.json()) as { detail?: { code?: string; message?: string; required_bytes?: number; free_bytes?: number } | string };
      if (typeof body.detail === "string") {
        message = body.detail;
      } else if (body.detail && typeof body.detail === "object") {
        if (typeof body.detail.code === "string") code = body.detail.code;
        if (typeof body.detail.message === "string") message = body.detail.message;
        if (typeof body.detail.required_bytes === "number") requiredBytes = body.detail.required_bytes;
        if (typeof body.detail.free_bytes === "number") freeBytes = body.detail.free_bytes;
      }
    } catch {
      // gunakan nilai bawaan
    }
    throw new LocalPullError(message, response.status, code, requiredBytes, freeBytes);
  }
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = "";
  let eventName = "progress";
  let dataLines: string[] = [];
  const flush = () => {
    if (!dataLines.length) return;
    const raw = dataLines.join("\n");
    dataLines = [];
    const kind = eventName;
    eventName = "progress";
    if (kind !== "progress" && kind !== "done" && kind !== "cancelled" && kind !== "error") return;
    try {
      const parsed = JSON.parse(raw) as LocalPullSnapshot;
      onEvent(kind, parsed);
    } catch {
      // abaikan bingkai rusak
    }
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line === "") {
          flush();
        } else if (line.startsWith(":")) {
          // keepalive
        } else if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
    }
    if (buffer.trim()) {
      if (buffer.startsWith("data:")) dataLines.push(buffer.slice(5).trimStart());
    }
    flush();
  } finally {
    reader.releaseLock();
  }
}

export type QuickAddInput = {
  preset_id?: string;
  provider_id?: string;
  kind?: ProviderKind;
  name?: string;
  base_url?: string | null;
  secret_name?: string | null;
  api_key?: string | null;
  models: { model_id: string; remote_name?: string | null; capabilities?: Record<string, unknown>; input_usd_per_mtok?: number | null; output_usd_per_mtok?: number | null }[];
};

async function importProviderKeys(id: string, text: string): Promise<KeyImportResult> {
  let response: Response;
  try {
    response = await fetch(apiUrl(`/api/providers/${enc(id)}/keys/import`), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ text }),
    });
  } catch {
    throw new ApiError("offline", "Works could not reach the local backend.");
  }
  if (response.status === 401) {
    throw new ApiError("unauthorized", "Session token rejected.", 401, "session_rejected");
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const detail = payload && typeof payload === "object" && "detail" in payload ? (payload as { detail?: unknown }).detail : null;
    if (response.status === 409 && detail && typeof detail === "object") {
      const obj = detail as Record<string, unknown>;
      if (
        obj.code === "key_limit" &&
        typeof obj.found === "number" &&
        typeof obj.duplicates === "number" &&
        typeof obj.invalid === "number" &&
        typeof obj.total === "number"
      ) {
        throw new KeyLimitError(typeof obj.message === "string" ? obj.message : "Key limit reached.", {
          found: obj.found,
          duplicates: obj.duplicates,
          invalid: obj.invalid,
          total: obj.total,
        });
      }
    }
    const code = detail && typeof detail === "object" && typeof (detail as { code?: unknown }).code === "string"
      ? (detail as { code: string }).code
      : response.status === 413
        ? "body_too_large"
        : response.status === 422
          ? "validation_error"
          : `http_${response.status}`;
    const message = typeof detail === "string"
      ? detail
      : detail && typeof detail === "object" && typeof (detail as { message?: unknown }).message === "string"
        ? (detail as { message: string }).message
        : `Request failed (${response.status})`;
    throw new ApiError("http", message, response.status, code);
  }
  return payload as KeyImportResult;
}

export const providersApi = {
  presets: async () => (await apiJson<{ presets: ProviderPreset[] }>("/api/providers/presets")).presets,
  probe: (input: { kind: ProviderKind; base_url: string | null; api_key?: string | null }) => apiJson<ProbeResult>("/api/providers/probe", { method: "POST", json: input }),
  localStatus: async () => (await apiJson<{ runtimes: LocalRuntime[] }>("/api/providers/local/status")).runtimes,
  localStart: (presetId: string) => apiJson<LocalStartResult>("/api/providers/local/start", { method: "POST", json: { preset_id: presetId } }),
  localModels: () => apiJson<LocalModelsResponse>("/api/providers/local/models"),
  pullLocalModel: pullLocalModelStream,
  cancelLocalPull: () => apiJson<{ status: string; model?: string }>("/api/providers/local/pull", { method: "DELETE" }),
  catalog: () => apiJson<ModelCatalogStatus>("/api/providers/catalog"),
  refreshCatalog: () => apiJson<ModelCatalogStatus>("/api/providers/catalog/refresh", { method: "POST" }),
  saveCatalogSettings: (auto_refresh: boolean) => apiJson<ModelCatalogStatus>("/api/providers/catalog/settings", { method: "PUT", json: { auto_refresh } }),
  setModelPriceSource: (provider_id: string, model_id: string, source: PriceSourceChoice | null) =>
    apiJson<{ model: ModelEntry }>("/api/providers/catalog/price-source", { method: "PUT", json: { provider_id, model_id, source } }),
  quickAdd: (input: QuickAddInput) => apiJson<{ provider: Provider; models: ModelEntry[] }>("/api/providers/quick-add", { method: "POST", json: input }),
  list: async () => (await apiJson<{ providers: Provider[] }>("/api/providers")).providers,
  save: (id: string, input: ProviderInput) => apiJson<{ provider: Provider }>(`/api/providers/${enc(id)}`, { method: "PUT", json: input }),
  remove: (id: string) => apiJson(`/api/providers/${enc(id)}`, { method: "DELETE" }),
  resetKeys: (id: string) => apiJson<{ provider: Provider }>(`/api/providers/${enc(id)}/keys/reset`, { method: "POST" }),
  importKeys: importProviderKeys,
  models: async () => (await apiJson<{ models: ModelEntry[] }>("/api/models")).models,
  saveModel: (id: string, input: ModelInput) => apiJson(`/api/models/${id.split("/").map(enc).join("/")}`, { method: "PUT", json: input }),
  removeModel: (id: string) => apiJson(`/api/models/${id.split("/").map(enc).join("/")}`, { method: "DELETE" }),
  roles: async () => (await apiJson<{ roles: Record<string, string[]> }>("/api/roles")).roles,
  saveRole: (role: string, models: string[]) => apiJson(`/api/roles/${enc(role)}`, { method: "PUT", json: { models } }),
};

// --- kunci API ----------------------------------------------------------------------------------------------------------

export type SecretStatus = {
  name: string;
  label: string;
  known: boolean;
  env_name: string | null;
  source: "gui" | "env" | "none";
  stored: boolean;
  decryptable: boolean;
  last4: string | null;
  updated_at: string | null;
  env_present: boolean;
};

export type MasterKeyStatus = {
  state: "ok" | "missing" | "changed" | "unreadable";
  unreadable: { kind: "secret" | "vault" | "whatsapp"; name: string; label: string }[];
};

export const secretsApi = {
  list: async () => (await apiJson<{ secrets: SecretStatus[]; storage: string; master_key?: MasterKeyStatus; can_answer?: boolean | null }>("/api/secrets")),
  startNewKey: () => apiJson<MasterKeyStatus>("/api/secrets/master-key/new", { method: "POST" }),
  save: (name: string, value: string) => apiJson(`/api/secrets/${enc(name)}`, { method: "PUT", json: { value } }),
  remove: (name: string) => apiJson(`/api/secrets/${enc(name)}`, { method: "DELETE" }),
  test: (name: string) => apiJson<{ ok: boolean; detail: string }>(`/api/secrets/${enc(name)}/test`, { method: "POST" }),
};

// --- izin folder --------------------------------------------------------------------------------------------------------

export type AllowedFolder = { path: string; access: "read" | "readwrite"; created_at?: string };

export const foldersApi = {
  list: async () => (await apiJson<{ folders: AllowedFolder[] }>("/api/permissions/folders")).folders,
  remove: (path: string) => apiJson(`/api/permissions/folders?path=${enc(path)}`, { method: "DELETE" }),
};

export const outsideApi = {
  get: () => apiJson<{ enabled: boolean }>("/api/outside-access"),
  set: (enabled: boolean) => apiJson<{ enabled: boolean }>("/api/outside-access", { method: "PUT", json: { enabled } }),
};

// --- MCP ----------------------------------------------------------------------------------------------------------------

/** Yang akan terjadi bila server disetujui (15.9-c). Tidak pernah memuat nilai rahasia. */
/** Hasil cek advisori OSV (22.6-a). `unchecked` = "Not checked" (OSV tidak terjangkau, K-13); `skipped` = bukan paket npx/uvx. */
export type McpAdvisory = {
  status: "clean" | "advisories" | "malware" | "unchecked" | "skipped";
  package: string | null;
  advisories: { id: string; severity: string | null; summary: string | null }[];
};

export type McpManifest = {
  advisory?: McpAdvisory | null;
  transport: "stdio" | "http";
  command_line: string;
  package: string | null;
  pinned_version: string | null;
  trust: "read" | "ask" | null;
  env: { name: string; ref: string; set: boolean; per_server: boolean }[];
  warnings: string[];
  catalog: { risk: "low" | "medium" | "high"; summary: string; api_hosts: string[]; env_names: string[]; review_status: string; license: string | null } | null;
};

export type McpServer = {
  manifest?: McpManifest;
  id: string;
  transport: "stdio" | "http";
  command: string | null;
  args: string[];
  cwd: string | null;
  url: string | null;
  env_refs: Record<string, string>;
  trust: "read" | "ask";
  status: "pending" | "approved" | "denied" | "disabled";
  /** 1 bila perintah atau daftar tool berubah sejak disetujui (15.9-d): server mati sampai disetujui lagi. */
  reapproval?: number;
  pinned_version?: string | null;
  auth?: "none" | "oauth";
  /** Hanya untuk server OAuth. Tidak pernah memuat token. */
  oauth?: { signed_in: boolean; waiting: boolean; authorization_url: string | null } | null;
  runtime?: { connected?: boolean; tools?: unknown[]; error?: string | null; warnings?: string[]; needs_sign_in?: boolean } | null;
};

export type McpServerInput = {
  id: string;
  transport: "stdio" | "http";
  command: string | null;
  args: string[];
  cwd: string | null;
  url: string | null;
  env_refs: Record<string, string>;
  trust: "read" | "ask";
  auth?: "none" | "oauth";
};

/** Baris `NAME=secret:key` / `NAME=env:KEY` menjadi peta env_refs; nilai mentah ditolak agar rahasia tidak tersimpan di konfigurasi MCP. */
export function parseEnvRefs(text: string): { value: Record<string, string>; error: string | null } {
  const value: Record<string, string> = {};
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const index = line.indexOf("=");
    const name = index > 0 ? line.slice(0, index).trim() : "";
    const ref = index > 0 ? line.slice(index + 1).trim() : "";
    if (!name || !/^(env|secret):[A-Za-z0-9_]+$/.test(ref)) return { value, error: `Use NAME=secret:key_name (line: ${line.slice(0, 40)})` };
    value[name] = ref;
  }
  return { value, error: null };
}

export const mcpApi = {
  list: async () => (await apiJson<{ servers: McpServer[] }>("/api/mcp/servers")).servers,
  add: (input: McpServerInput) => apiJson("/api/mcp/servers", { method: "POST", json: input }),
  approve: (id: string) => apiJson<{ connected: boolean }>(`/api/mcp/servers/${enc(id)}/approve`, { method: "POST" }),
  advisory: (id: string) => apiJson<McpAdvisory>(`/api/mcp/servers/${enc(id)}/advisory`, { method: "POST" }),
  deny: (id: string) => apiJson(`/api/mcp/servers/${enc(id)}/deny`, { method: "POST" }),
  remove: (id: string) => apiJson(`/api/mcp/servers/${enc(id)}`, { method: "DELETE" }),
  startOAuth: (id: string) => apiJson<{ status: string }>(`/api/mcp/servers/${enc(id)}/oauth/start`, { method: "POST" }),
  signOut: (id: string) => apiJson(`/api/mcp/servers/${enc(id)}/oauth`, { method: "DELETE" }),
  /** Nilai disimpan di brankas dan tidak pernah dikembalikan. */
  setEnv: (id: string, variable: string, value: string) => apiJson(`/api/mcp/servers/${enc(id)}/env/${enc(variable)}`, { method: "PUT", json: { value } }),
  clearEnv: (id: string, variable: string) => apiJson(`/api/mcp/servers/${enc(id)}/env/${enc(variable)}`, { method: "DELETE" }),
};

/** Teks kartu persetujuan dari manifes: perintah, paket, env (terisi atau belum), penilaian risiko, dan peringatan. */
export function mcpCommandLine(server: McpServer): string {
  return server.manifest?.command_line || (server.transport === "stdio" ? [server.command, ...server.args].join(" ") : (server.url ?? ""));
}

/** Baris "Advisories" di kartu izin pasang (mockup 22, empat keadaan). Kosong bila tidak ada yang dicek. */
export function mcpAdvisoryLines(advisory?: McpAdvisory | null): string[] {
  if (!advisory || advisory.status === "skipped") return [];
  if (advisory.status === "clean") return ["Advisories: No known advisories"];
  if (advisory.status === "unchecked") return ["Advisories: Not checked", "The advisory service could not be reached. The version is pinned."];
  const items = advisory.advisories.map((item) => [item.id, item.severity, item.summary].filter(Boolean).join(" · "));
  if (advisory.status === "malware") return ["Advisories: Blocked", ...items.slice(0, 1).map((item) => `${item} · this version is reported as malware.`)];
  return [`Advisories: ${items.length === 1 ? "1 advisory" : `${items.length} advisories`}`, ...items.slice(0, 3)];
}

/** Teks kartu tanpa perintah (perintah tampil di blok kode terpisah lewat `mcpCommandLine`). */
export function mcpApprovalText(server: McpServer, advisory?: McpAdvisory | null): string {
  const manifest = server.manifest;
  const lines = [`"${server.id}" will run this on your computer:`];
  if (manifest?.package) lines.push("", `Package: ${manifest.package}`);
  if (manifest && manifest.env.length > 0) lines.push("", "Environment:", ...manifest.env.map((item) => `  ${item.name}: ${item.set ? "has a value" : "no value yet"}`));
  const advisoryLines = mcpAdvisoryLines(advisory ?? manifest?.advisory);
  if (advisoryLines.length > 0) lines.push("", ...advisoryLines);
  if (manifest?.catalog) lines.push("", mcpRiskText(manifest.catalog));
  if (manifest && manifest.warnings.length > 0) lines.push("", ...manifest.warnings);
  return lines.join("\n");
}

/** "Risk: …" tanpa perintah: ringkasan lama yang tersimpan masih memuat `perintah` di antara backtick. */
export function mcpRiskText(catalog: { risk: string; summary: string }): string {
  return `Risk: ${catalog.risk}. ${catalog.summary.replace(/`[^`]*`/g, "a command")}`;
}

// --- subagent -----------------------------------------------------------------------------------------------------------

export type SubagentSettings = {
  enabled: boolean;
  max_parallel: number;
  max_per_task: number;
  max_items_per_call: number;
  default_profile: string;
  max_tokens_per_subagent: number;
  max_tokens_per_task: number;
  skill_char_budget: number;
};

export type ToolWarning = { code: string; tools: string[]; message: string };

export type SubagentProfile = {
  id: string;
  name: string;
  description: string;
  instruction: string;
  model: string | null;
  tools: string[];
  skills: string[];
  max_seconds: number;
  max_steps: number;
  max_result_chars: number;
  /** Ikon dan warna avatar (kartu subagen di rail); profil lama bisa tanpa keduanya. */
  icon?: string;
  tint?: string;
  builtin: boolean;
  /** Sakelar per profil (20.3): profil mati tidak ditawarkan ke model dan tidak bisa dipanggil. */
  enabled: boolean;
  warnings?: ToolWarning[];
  availability_warnings?: { code: string; message: string }[];
};

export type SubagentTool = {
  name: string;
  selectable: boolean;
  source: string;
  tier: string;
  approval: boolean;
  description: string;
  reason?: string;
  available_to_parent: boolean;
};

export type SubagentProposal = {
  id: string;
  profile_id: string;
  fields: { name: string; description?: string; instruction: string; tools?: string[]; skills?: string[]; max_seconds?: number; max_steps?: number; max_result_chars?: number };
  /** Alasan dari model utama (teks buatan model: tampilkan sebagai teks polos). */
  reason: string;
  similar_to: string | null;
  status: "pending" | "created" | "dismissed";
  created_at: string;
  warnings?: ToolWarning[];
  availability_warnings?: { code: string; message: string }[];
};

export type ProfileInput = Pick<SubagentProfile, "name" | "description" | "instruction" | "model" | "tools" | "skills" | "max_seconds" | "max_steps" | "max_result_chars" | "icon" | "tint"> & { enabled?: boolean };

export const subagentsApi = {
  settings: () => apiJson<SubagentSettings>("/api/subagents/settings"),
  saveSettings: (changes: Partial<SubagentSettings>) => apiJson<SubagentSettings>("/api/subagents/settings", { method: "PUT", json: changes }),
  tools: async () => (await apiJson<{ tools: SubagentTool[] }>("/api/subagents/tools")).tools,
  profiles: async () => (await apiJson<{ profiles: SubagentProfile[] }>("/api/subagents/profiles")).profiles,
  warnings: async (tools: string[]) => (await apiJson<{ warnings: ToolWarning[] }>(`/api/subagents/tool-warnings?tools=${enc(tools.join(","))}`)).warnings ?? [],
  create: (id: string, input: ProfileInput) => apiJson("/api/subagents/profiles", { method: "POST", json: { id, ...input } }),
  update: (id: string, input: Partial<ProfileInput>) => apiJson(`/api/subagents/profiles/${enc(id)}`, { method: "PATCH", json: input }),
  remove: (id: string) => apiJson(`/api/subagents/profiles/${enc(id)}`, { method: "DELETE" }),
  duplicate: (id: string, newId: string) => apiJson(`/api/subagents/profiles/${enc(id)}/duplicate`, { method: "POST", json: { new_id: newId } }),
  resetDefaults: () => apiJson("/api/subagents/profiles-reset-defaults", { method: "POST" }),
  proposals: () => apiJson<{ proposals: SubagentProposal[]; max_open: number }>("/api/subagents/proposals"),
  /** Pemilik membuat profil dari usulan; field yang dikirim menggantikan isi usulan. Profil selalu mulai mati. */
  createFromProposal: (id: string, input: Partial<ProfileInput> & { id?: string }) => apiJson(`/api/subagents/proposals/${enc(id)}/create`, { method: "POST", json: input }),
  dismissProposal: (id: string) => apiJson(`/api/subagents/proposals/${enc(id)}/dismiss`, { method: "POST" }),
  resetDismissed: () => apiJson<{ cleared: number }>("/api/subagents/proposals-reset-dismissed", { method: "POST" }),
};

// --- anggaran token dan backup -------------------------------------------------------------------------------------------

/** `max_usd_per_month` null atau 0 = tanpa batas; ditegakkan backend (22.6-d). */
export type BudgetSettings = { max_tokens_per_task: number; max_usd_per_month: number | null };

/** Belanja bulan ini (UTC) terhadap batas. `pct` dan `limit_usd` null bila `state` = "none". */
export type BudgetStatus = { month: string; spent_usd: number; limit_usd: number | null; pct: number | null; state: "none" | "under" | "near" | "over" };

export const budgetApi = {
  status: () => apiJson<BudgetStatus>("/api/settings/budget/status"),
  get: () => apiJson<BudgetSettings>("/api/settings/budget"),
  save: (changes: Partial<BudgetSettings>) => apiJson<BudgetSettings>("/api/settings/budget", { method: "PUT", json: changes }),
};

export type RetentionSettings = { log_days: number; audit_days: number; backups_keep: number; tool_versions_keep: number };
export type PruneReport = { settings: RetentionSettings; tables?: Record<string, number>; backups?: number; temp?: number; tool_versions?: { tools: number; deps: number } };

export const retentionApi = {
  get: () => apiJson<RetentionSettings>("/api/settings/retention"),
  save: (changes: Partial<RetentionSettings>) => apiJson<RetentionSettings>("/api/settings/retention", { method: "PUT", json: changes }),
  pruneNow: () => apiJson<PruneReport>("/api/maintenance/prune", { method: "POST" }),
};

export type BackupEntry = { name: string; size: number; created_at: string };

export const backupsApi = {
  list: () => apiJson<{ backups: BackupEntry[]; folder: string }>("/api/backups"),
  create: () => apiJson<{ backup: BackupEntry & { path: string } }>("/api/backups", { method: "POST" }),
  remove: (name: string) => apiJson(`/api/backups/${enc(name)}`, { method: "DELETE" }),
};

export type ApprovalRule = { id: number; created_at: string; action: "allow" | "deny"; tool: "run_shell" | "file" | "mcp_call"; pattern: string; note: string; enabled: boolean };
export type ApprovalPolicy = {
  settings: { timeout_minutes: number; smart_approval: boolean };
  rules: ApprovalRule[];
  blocklist: { id: string; description: string }[];
  session_allowances: number;
};

export type RuleScope = "folder" | "everywhere";
export type RulePreview = { tool: string; scopes: RuleScope[]; scope: RuleScope; folder: string | null; suggestion: string; pattern: string; matches: string[]; excludes: string[] };
/** Aturan yang disimpan dari kartu izin (26.4); `tool` dan `folder` hanya untuk baris "Rule saved". */
export type CardRule = { pattern: string; scope: RuleScope; tool: string; folder: string | null };

export const approvalsApi = {
  get: () => apiJson<ApprovalPolicy>("/api/approval-policy"),
  previewCardRule: (pendingId: string, params: { pattern?: string; scope?: RuleScope } = {}) => {
    const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined)).toString();
    return apiJson<RulePreview>(`/api/approvals/${enc(pendingId)}/rule${query ? `?${query}` : ""}`);
  },
  saveTimeout: (timeout_minutes: number) => apiJson("/api/approval-policy/settings", { method: "PUT", json: { timeout_minutes } }),
  setSmart: (smart_approval: boolean) => apiJson("/api/approval-policy/settings", { method: "PUT", json: { smart_approval } }),
  addRule: (rule: Pick<ApprovalRule, "action" | "tool" | "pattern" | "note">) => apiJson<{ rule: ApprovalRule }>("/api/approval-rules", { method: "POST", json: rule }),
  setEnabled: (id: number, enabled: boolean) => apiJson(`/api/approval-rules/${id}`, { method: "PATCH", json: { enabled } }),
  removeRule: (id: number) => apiJson(`/api/approval-rules/${id}`, { method: "DELETE" }),
  clearSession: () => apiJson<{ cleared: number }>("/api/approval-session", { method: "DELETE" }),
};

// --- pemakaian (15.3-f) ---------------------------------------------------------------------------------------------------

export type UsageRow = {
  day: string;
  provider_id: string;
  model_id: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  cache_write_tokens: number;
  /** Estimasi token yang akan dihemat kompresi hasil tool (mode bayangan 15.10-b); tidak pernah benar-benar dihemat. */
  saved_tokens?: number;
  /** null = model belum punya harga (biaya tidak diketahui, bukan nol). */
  cost_usd: number | null;
  priced: boolean;
  cache_hit_ratio: number;
};

export type CompressionMode = "off" | "shadow" | "on";

export type CompressionSnapshot = {
  mode: CompressionMode;
  tools: { tool: string; calls: number; observed_tokens: number; saved_tokens: number; capped_tokens?: number; saved_pct: number }[];
  /** capped_tokens = bagian hemat yang berasal dari MEMOTONG daftar panjang (baris dibuang); lossless_saved_tokens = sisanya tanpa kehilangan baris. */
  totals: { calls: number; observed_tokens: number; saved_tokens: number; capped_tokens?: number; lossless_saved_tokens?: number; saved_pct_of_tool_results: number; saved_pct_of_input: number; input_tokens: number };
  /** Anjuran gerbang keputusan, bukan keputusan: small = hemat < 10% token hasil tool atau < 3% total masukan. */
  verdict: "not_enough_data" | "small" | "worth_reviewing";
};

export type UsageSnapshot = {
  days: number;
  from: string;
  to: string;
  rows: UsageRow[];
  totals: { requests: number; input_tokens: number; output_tokens: number; cached_tokens: number; cache_write_tokens: number; cost_usd: number; cost_complete: boolean; cache_hit_ratio: number };
  learning: { day: string; used: number; limit: number };
  compression?: CompressionSnapshot;
};

/** 14c-3: biaya per tool dan rincian panggilan satu giliran. `tool` null = jawaban tanpa tool; nilai bisa berisi beberapa nama dipisah koma. */
export type UsageToolRow = { tool: string | null; calls: number; input_tokens: number; output_tokens: number; cost_usd: number; unpriced: number };
export type UsageCall = { call_no: number; tool: string | null; model_id: string | null; input_tokens: number | null; output_tokens: number | null; cached_tokens: number; cost_usd: number | null; engine: string; turns: number };

/** 25.7 / 25.10: statistik gaya (Answer length dan Coding rules) dari `GET /api/usage/style`. Tanpa teks UI dari server. */
export type AnswerLength = "terse" | "brief" | "standard" | "detailed";
export type CodingRulesLevel = "off" | "lite" | "full" | "ultra";
export type StyleLevelStat = {
  level: string;
  turns: number;
  output_tokens: number;
  avg_output_tokens_per_turn: number | null;
  baseline_level: string | null;
  estimated: boolean;
  estimated_saved_tokens: number | null;
  estimated_saved_usd: number | null;
};
export type StyleWindowStats = { answer: StyleLevelStat[]; coding_rules: StyleLevelStat[] };
export type StyleUsageStats = {
  terse_vs_brief_ratio: number | null;
  conversation: StyleWindowStats | null;
  week: StyleWindowStats;
};

export type ActivityBot = { bot_id: string | null; name: string | null; state: "active" | "archived" | "deleted" | "none"; team_id: string; team_name: string | null; messages: number; runs: number; failed: number; waiting: number };
/** 36.5: hitungan Activity insights; hari dan jam lokal mesin. */
export type ActivityStats = {
  days: number;
  from: string;
  to: string;
  log_days: number;
  messages_sent: number;
  active_days: number;
  daily: { day: string; count: number }[];
  hours: number[];
  sources: { channel: string; count: number }[];
  bots: ActivityBot[];
  results: { kind: string; done: number; stopped: number; failed: number; waiting: number }[];
  waiting_now: number;
};

export const usageApi = {
  activity: (days: number) => apiJson<ActivityStats>(`/api/usage/activity?days=${days}`),
  tools: (days: number) => apiJson<{ days: number; rows: UsageToolRow[] }>(`/api/usage/tools?days=${days}`),
  calls: (conversationId: string, turnNo: number) => apiJson<{ calls: UsageCall[] }>(`/api/usage/calls?conversation_id=${encodeURIComponent(conversationId)}&turn_no=${turnNo}`),
  style: (conversationId?: string | null) => apiJson<StyleUsageStats>(conversationId ? `/api/usage/style?conversation_id=${enc(conversationId)}` : "/api/usage/style"),
  get: (days: number) => apiJson<UsageSnapshot>(`/api/usage?days=${days}`),
  /** Hanya `off` atau `shadow`; `on` ditolak backend sampai pemilik memutuskan. */
  setCompression: (mode: "off" | "shadow") => apiJson<{ mode: CompressionMode }>("/api/usage/compression", { method: "PUT", json: { mode } }),
};

// --- belajar sendiri (15.4-b) ---------------------------------------------------------------------------------------------

export type LearningProposal = {
  id: number;
  kind: "memory" | "skill";
  trigger_kind: string;
  status: "pending" | "approved" | "rejected";
  payload: { content?: string; kind?: string; importance?: number; name?: string; description?: string; instructions?: string; replaces_text?: string; expires_at?: string };
  /** 22.1-a: `untrusted_source` = giliran membaca sumber luar, jadi memori menunggu pemilik; `source_kind` menjelaskan sumbernya. */
  reason?: string | null;
  source_kind?: "web" | "browser" | "attachment" | "outside_file" | null;
  result?: { memory_id?: string; request_id?: number; auto?: boolean; duplicate?: boolean } | null;
  decided_at?: string | null;
};

/** `standar` menyimpan hanya yang jelas stabil; `agresif` lebih sering menyimpan dan memakai riwayat untuk recall (21.5). */
export type LearningMode = "off" | "standar" | "agresif";

export type LearningOverview = { enabled: boolean; mode?: LearningMode; quota: { day: string; used: number; limit: number; unlimited: boolean }; pending: number };

export const learningApi = {
  get: () => apiJson<LearningOverview>("/api/learning"),
  save: (changes: { enabled?: boolean; mode?: LearningMode; daily_limit?: number }) => apiJson<LearningOverview>("/api/learning/settings", { method: "PUT", json: changes }),
  proposals: async () => (await apiJson<{ proposals: LearningProposal[] }>("/api/learning/proposals")).proposals,
  recent: async () => (await apiJson<{ proposals: LearningProposal[] }>("/api/learning/proposals?status=approved")).proposals,
  approve: (id: number) => apiJson(`/api/learning/proposals/${id}/approve`, { method: "POST" }),
  reject: (id: number) => apiJson(`/api/learning/proposals/${id}/reject`, { method: "POST" }),
};

// --- curator memori (15.4-c) ----------------------------------------------------------------------------------------------

export type CuratorRun = { id: number; started_at: string; manual: number; stale_count: number; archived_count: number; promoted_count: number; merges_proposed: number; restored_at: string | null };
export type CuratorOverview = { enabled: boolean; last_run: CuratorRun | null; counts: { active: number; stale: number; archived: number }; pending_merges: number };
export type CuratorMerge = { id: number; keep_id: string; drop_id: string; similarity: number; keep_text: string; drop_text: string; status: "pending" | "approved" | "rejected" };

export const curatorApi = {
  get: () => apiJson<CuratorOverview>("/api/curator"),
  save: (enabled: boolean) => apiJson<CuratorOverview>("/api/curator/settings", { method: "PUT", json: { enabled } }),
  run: () => apiJson("/api/curator/run", { method: "POST" }),
  restore: (runId: number) => apiJson(`/api/curator/runs/${runId}/restore`, { method: "POST" }),
  merges: async () => (await apiJson<{ merges: CuratorMerge[] }>("/api/curator/merges")).merges,
  approveMerge: (id: number) => apiJson(`/api/curator/merges/${id}/approve`, { method: "POST" }),
  rejectMerge: (id: number) => apiJson(`/api/curator/merges/${id}/reject`, { method: "POST" }),
};

// --- dokumen pribadi (15.4-e) -------------------------------------------------------------------------------------------------

export type PersonalKey = "about_me" | "persona";
export type PersonalDocument = { key: PersonalKey; content: string; updated_at: string | null; updated_by: "user" | "agent" | null; limit: number };
export type PersonalVersion = { id: number; content: string; changed_by: "user" | "agent"; changed_at: string; diff: Array<{ op: "add" | "remove"; text: string }> };

export const personalApi = {
  get: () => apiJson<Record<PersonalKey, PersonalDocument>>("/api/personal"),
  save: (key: PersonalKey, content: string) => apiJson<PersonalDocument>(`/api/personal/${key}`, { method: "PUT", json: { content } }),
  history: async (key: PersonalKey) => (await apiJson<{ versions: PersonalVersion[] }>(`/api/personal/${key}/history`)).versions,
  revert: (key: PersonalKey, versionId: number) => apiJson<PersonalDocument>(`/api/personal/${key}/revert`, { method: "POST", json: { version_id: versionId } }),
};

// --- instruksi proyek (15.4-f) ------------------------------------------------------------------------------------------------

export type InstructionFile = { name: string; status: "ok" | "injection" | "too_large" | "unreadable"; chars: number; truncated: boolean; line: number | null; kept: number; total_cut: boolean };
export type InstructionFolder = { path: string; access: "read" | "readwrite"; enabled: boolean; files: InstructionFile[] };

export const projectInstructionsApi = {
  get: () => apiJson<{ folders: InstructionFolder[]; max_folders: number; max_chars: number; total_chars: number }>("/api/project-instructions"),
  set: (path: string, enabled: boolean) => apiJson<{ folder: InstructionFolder }>("/api/project-instructions", { method: "PUT", json: { path, enabled } }),
};

// --- proactive check (15.5-d) -------------------------------------------------------------------------------------------------

export type ProactiveStatus = { enabled: boolean; interval_minutes: number; start_hour: number; end_hour: number; last_check: string | null; last_result: string | null };

export const proactiveApi = {
  get: () => apiJson<ProactiveStatus>("/api/proactive"),
  save: (changes: Partial<Pick<ProactiveStatus, "enabled" | "interval_minutes" | "start_hour" | "end_hour">>) => apiJson<ProactiveStatus>("/api/proactive/settings", { method: "PUT", json: changes }),
  run: () => apiJson<{ result: string; notified: boolean }>("/api/proactive/run", { method: "POST" }),
};

// --- webhook masuk (15.5-e) ---------------------------------------------------------------------------------------------------

export type Hook = { id: string; name: string; instruction: string; enabled: boolean; created_at: string; last_triggered_at: string | null; last_status: string | null; trigger_count: number; path: string };
export type HookCreated = Hook & { token: string };

export const hooksApi = {
  list: () => apiJson<{ hooks: Hook[]; rate_limit_per_minute: number }>("/api/hooks"),
  create: (name: string, instruction: string) => apiJson<HookCreated>("/api/hooks", { method: "POST", json: { name, instruction } }),
  update: (id: string, changes: Partial<Pick<Hook, "name" | "instruction" | "enabled">>) => apiJson<Hook>(`/api/hooks/${enc(id)}`, { method: "PATCH", json: changes }),
  rotate: (id: string) => apiJson<HookCreated>(`/api/hooks/${enc(id)}/rotate`, { method: "POST" }),
  remove: (id: string) => apiJson(`/api/hooks/${enc(id)}`, { method: "DELETE" }),
};

// --- agent coding eksternal (15.12-f) ----------------------------------------------------------------------------------------

export type ExternalAgentStatus = { agent: string; installed: boolean; version: string | null; token: boolean };

export type ExternalAgents = {
  enabled: boolean;
  agents: ExternalAgentStatus[];
  token_secret: string;
  limits: { max_concurrent: number; timeout_minutes: number; default_budget_usd: number; max_budget_usd: number; max_worktrees: number };
};

export type AgentRunStatus = "running" | "completed" | "failed" | "cancelled" | "interrupted";

export type AgentRun = {
  id: string;
  agent: string;
  status: AgentRunStatus;
  title: string;
  summary: string;
  repo: string;
  worktree_id: string;
  branch: string;
  base_commit: string;
  conversation_id: string | null;
  error: string | null;
  error_kind: string | null;
  exit_code: number | null;
  cost_usd: number | null;
  created_at: string;
  finished_at: string | null;
  merged_at: string | null;
  merged_into: string | null;
  merge_commit: string | null;
  worktree_exists: boolean;
};

export type AgentRunDiff = {
  run: AgentRun;
  files: string[];
  sensitive: string[];
  blocked: string[];
  stat: string;
  patch: string;
  truncated: boolean;
  mergeable: boolean;
};

export const externalAgentsApi = {
  get: () => apiJson<ExternalAgents>("/api/external-agents"),
  setEnabled: (enabled: boolean) => apiJson<ExternalAgents>("/api/external-agents/settings", { method: "PUT", json: { enabled } }),
};

export type AgentName = "claude" | "codex" | "ollama" | "lmstudio";
export type AgentVersionStatus = "up_to_date" | "update_available" | "not_installed" | "check_failed" | "check_unavailable";
export type AgentVersion = {
  agent: AgentName;
  name: string;
  installed: string | null;
  latest: string | null;
  needs_update: boolean;
  can_update: boolean;
  update_command: string | null;
  download_url: string | null;
  status: AgentVersionStatus;
  error: string | null;
};
export type AgentUpdateResult = { agent: AgentName; ok: boolean; skipped?: string | null; from_version: string | null; to_version: string | null; error: string | null; output: string };
export type AgentUpdateAll = { ok: boolean; updated: number; failed: number; results: AgentUpdateResult[] };

export type PromptRuleName = "ponytail" | "caveman";
export type PromptRuleVersion = {
  rule: PromptRuleName;
  installed_sha: string | null;
  latest_sha: string | null;
  needs_update: boolean;
  status: "up_to_date" | "update_available" | "check_failed";
  error: string | null;
  source: "bundled" | "override";
};
export type PromptRulePreview = PromptRuleVersion & {
  size_old: number | null;
  size_new: number | null;
  lines_changed: number | null;
  changes: string[];
  /** Setiap string: awalan 1 karakter `+`, `-`, spasi (konteks) atau `@` (penanda blok), lalu teks. Data tak dipercaya: render sebagai teks. */
  diff: string[];
  truncated: boolean;
  preview_hash: string | null;
  /** Alasan penolakan penjaga injeksi (error `unsafe_content`): label pola + nomor baris; TANPA teks upstream. */
  detail?: { label: string; line: number }[];
};
export type PromptRuleResult = { rule: PromptRuleName; ok: boolean; from_sha: string | null; to_sha: string | null; error: string | null };

const CONFIRM = { confirm: true };
export const dependenciesApi = {
  agents: async (refresh = false) => (await apiJson<{ agents: AgentVersion[] }>(`/api/external-agents/versions${refresh ? "?refresh=1" : ""}`)).agents,
  updateAgent: (agent: AgentName) => apiJson<AgentUpdateResult>(`/api/external-agents/${enc(agent)}/update`, { method: "POST", json: CONFIRM }),
  updateAll: () => apiJson<AgentUpdateAll>("/api/external-agents/update-all", { method: "POST", json: CONFIRM }),
  rules: async (refresh = false) => (await apiJson<{ rules: PromptRuleVersion[] }>(`/api/prompt-rules/versions${refresh ? "?refresh=1" : ""}`)).rules,
  preview: (rule: PromptRuleName) => apiJson<PromptRulePreview>(`/api/prompt-rules/${enc(rule)}/preview`),
  applyRule: (rule: PromptRuleName, previewHash: string) => apiJson<PromptRuleResult>(`/api/prompt-rules/${enc(rule)}/update`, { method: "POST", json: { ...CONFIRM, preview_hash: previewHash } }),
  resetRule: (rule: PromptRuleName) => apiJson<PromptRuleResult>(`/api/prompt-rules/${enc(rule)}/reset`, { method: "POST", json: CONFIRM }),
};

export const agentRunsApi = {
  list: async (limit = 50) => (await apiJson<{ runs: AgentRun[] }>(`/api/agent-runs?limit=${limit}`)).runs,
  diff: (id: string) => apiJson<AgentRunDiff>(`/api/agent-runs/${enc(id)}/diff`),
  stop: (id: string) => apiJson<{ run_id: string; status: string }>(`/api/agent-runs/${enc(id)}/stop`, { method: "POST" }),
  removeWorktree: (id: string) => apiJson<{ removed: boolean }>(`/api/agent-runs/${enc(id)}/worktree`, { method: "DELETE" }),
};

// --- browser dan brankas (15.7) ---------------------------------------------------------------------------------------------

export type BrowserMode = "works" | "personal" | "tab";
export type BrowserExtensionState = "not_used" | "unknown" | "connected" | "missing";

export type BrowserStatus = {
  enabled: boolean;
  sites: string[];
  mode: BrowserMode;
  profile_dir_name: string;
  running: boolean;
  installed: boolean;
  plugin_connected: boolean;
  port: number;
  session_sites: string[];
  personal_available: boolean;
  extension: BrowserExtensionState;
  extension_help: string | null;
  extension_token_set: boolean;
};

export type VaultEntry = { name: string; domain: string; created_at: string; updated_at: string; last_used_at: string | null };

export const browserApi = {
  get: () => apiJson<BrowserStatus>("/api/browser"),
  setEnabled: (enabled: boolean) => apiJson<BrowserStatus>("/api/browser", { method: "PUT", json: { enabled } }),
  setSites: (sites: string[]) => apiJson<BrowserStatus>("/api/browser", { method: "PUT", json: { sites } }),
  setMode: (mode: BrowserMode) => apiJson<BrowserStatus>("/api/browser", { method: "PUT", json: { mode } }),
  setProfile: (profile_dir_name: string) => apiJson<BrowserStatus>("/api/browser", { method: "PUT", json: { profile_dir_name } }),
  setToken: (value: string) => apiJson<BrowserStatus>("/api/browser/extension-token", { method: "PUT", json: { value } }),
  clearToken: () => apiJson<BrowserStatus>("/api/browser/extension-token", { method: "DELETE" }),
};

export const vaultApi = {
  list: async () => (await apiJson<{ entries: VaultEntry[]; limit: number }>("/api/vault")).entries,
  put: (name: string, domain: string, value: string) => apiJson<VaultEntry>(`/api/vault/${enc(name)}`, { method: "PUT", json: { domain, value } }),
  remove: (name: string) => apiJson<{ removed: boolean }>(`/api/vault/${enc(name)}`, { method: "DELETE" }),
};

// --- server MCP read-only (15.8-a) -----------------------------------------------------------------------------------------

export type McpServeStatus = { enabled: boolean; token_set: boolean; token_last4?: string | null; running: boolean; port: number; url: string; error: string | null };

export const mcpServeApi = {
  get: () => apiJson<McpServeStatus>("/api/mcp-serve"),
  setEnabled: (enabled: boolean) => apiJson<McpServeStatus>("/api/mcp-serve", { method: "PUT", json: { enabled } }),
  createToken: () => apiJson<McpServeStatus & { token: string }>("/api/mcp-serve/token", { method: "POST" }),
  deleteToken: () => apiJson<McpServeStatus>("/api/mcp-serve/token", { method: "DELETE" }),
};

// --- execute_code (15.8-c) ------------------------------------------------------------------------------------------------------

export type ExecuteCodeStatus = { enabled: boolean; docker_ready: boolean; image: string; timeout_seconds: number; memory: string; rpc_tools: string[] };

export const executeCodeApi = {
  get: () => apiJson<ExecuteCodeStatus>("/api/execute-code"),
  setEnabled: (enabled: boolean) => apiJson<ExecuteCodeStatus>("/api/execute-code", { method: "PUT", json: { enabled } }),
};

// --- susunan instruksi (31e.11c2): hanya nama, model, waktu ---------------------------------------------------------------

export type InstructionProfile = "classic" | "lean";
export type InstructionsAnswer = { created_at: string; model: string | null; conversation_id: string; profile: InstructionProfile; rules: string[]; tools: string[] };
export type AgentInstructionsStatus = { profile: InstructionProfile; env_locked: boolean; answers: InstructionsAnswer[] };
export const agentInstructionsApi = {
  get: () => apiJson<AgentInstructionsStatus>("/api/agent-instructions"),
  set: (profile: InstructionProfile) => apiJson<AgentInstructionsStatus>("/api/agent-instructions", { method: "PUT", json: { profile } }),
};

// --- impor dari agent lain (15.8-e) ------------------------------------------------------------------------------------------

export type ImportAgent = "openclaw" | "hermes" | "claude_code";
export type ImportItem = { id: string; agent: ImportAgent; kind: "about_me" | "persona" | "memory"; source_file: string; title: string; content: string; status: "queued" | "approved" | "rejected"; created_at: string };
export type ImportScan = {
  agent: ImportAgent;
  root: string;
  queued: ImportItem[];
  skipped: { file: string; reason: string }[];
  skills: { queued: { id: string; name: string }[]; skipped: { path: string; message: string }[]; truncated: boolean };
  warnings: string[];
};

export const agentImportApi = {
  list: async () => (await apiJson<{ items: ImportItem[] }>("/api/agent-import?status=queued&limit=200")).items,
  scan: (agent: ImportAgent, path: string) => apiJson<ImportScan>("/api/agent-import/scan", { method: "POST", json: path.trim() ? { agent, path: path.trim() } : { agent } }),
  approve: (id: string) => apiJson<ImportItem>(`/api/agent-import/${enc(id)}/approve`, { method: "POST" }),
  reject: (id: string) => apiJson<ImportItem>(`/api/agent-import/${enc(id)}/reject`, { method: "POST" }),
};

// --- layar Tools (15.8-g) ---------------------------------------------------------------------------------------------------------

export type ToolsCatalogItem = { name: string; source: "builtin" | "mcp" | "authored"; tier: string | null; approval: boolean; status: string; description: string; detail: string };
export type ToolForm = {
  name: string;
  description: string;
  code: string;
  tests: string;
  functions: string[];
  network?: string[];
  env?: string[];
};

export const toolsCatalogApi = {
  list: () => apiJson<{ items: ToolsCatalogItem[]; counts: Record<string, number> }>("/api/tools-catalog"),
  submit: (form: ToolForm) => apiJson<{ ok: boolean; request_id: string }>("/api/tools-catalog/authored", { method: "POST", json: form }),
};
