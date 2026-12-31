import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Trail } from "@/components/trail";
import { ChevronDown, ChevronRight, ChevronUp, MoreHorizontal, X, Cpu } from "lucide-react";
import { ProviderLogo } from "@/components/provider-logo";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/icon-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ReorderList } from "@/components/ui/reorder-list";
import { UnstyledButton } from "@/components/ui/unstyled";
import { providersApi, secretsApi, type SecretStatus, type KeyStrategy, type LocalCatalogModel, type ModelCatalogError, type ModelCatalogStatus, type ModelEntry, type PriceSource, type PriceSourceChoice, type Provider, type ProviderKind } from "@/lib/settings-api";
import { isRemoteBrowser } from "@/lib/api";
import { Badge, CARD_LINE, CardButton, FormRow, PaneCard, PaneRow, QueryState, Row, inputClass, textareaClass, useAction } from "@/components/kit";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { confirmAction } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { errorCode } from "@/lib/notify";
import { formatWhen } from "@/lib/format-when";
import { COST_TEXT, costOf, orderByCost } from "@/lib/model-cost";
import { useDeveloperMode } from "@/components/settings/diagnostics-section";
import { Combobox, Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { PANE_SELECT } from "@/components/settings/pane-form";
import { CannotOpen, SecretKeyRecovery, useUnreadable } from "@/components/secret-key-warning";
import { KeysSection, ProviderKeysRow, isLocalWithoutKeys, ownedSecretNames } from "@/components/settings/keys-section";
import { KeyImportDialog } from "@/components/settings/key-import-dialog";
import { OllamaCatalogCard } from "@/components/settings/local-model-catalog";
import { ProviderSheet } from "@/components/settings/provider-quick-add";
import { toast } from "sonner";

const KIND_LABEL: Record<ProviderKind, string> = { gemini: "Google Gemini", openai_compat: "OpenAI-compatible (Groq, OpenRouter, …)", anthropic: "Anthropic" };

const KIND_OPTIONS = Object.entries(KIND_LABEL).map(([value, label]) => ({
  value,
  label,
  ...(value === "gemini" ? { disabled: true, title: "Google Gemini is the built-in provider and cannot be added again" } : {}),
}));

const EMPTY_PROVIDER = { id: "", kind: "openai_compat" as ProviderKind, name: "", base_url: "", api_key_ref: "", extra_keys: "", key_strategy: "round_robin" as KeyStrategy, enabled: true, daily_request_limit: "" };

function toNumberOrNull(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : Number.NaN;
}

/** Form lama; di sheet (22.2-d) memakai tombol Save sebagai aksi utama sheet, dengan Back bila dibuka dari "Advanced…". */
const SHEET_SUBMIT = "primary" as const; // aksi utama sheet (tampilan sendiri), bukan primary pane

function ProviderForm({ initial, onDone, onBack, inline = false }: { initial?: Provider; onDone: () => void; onBack?: () => void; /** Di halaman provider: tidak ada yang dibatalkan. */ inline?: boolean }) {
  const dev = useDeveloperMode(); // 14c: referensi env: hanya di Developer mode
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const editing = Boolean(initial);
  const [form, setForm] = useState(
    initial
      ? { id: initial.id, kind: initial.kind, name: initial.name, base_url: initial.base_url ?? "", api_key_ref: initial.api_key_ref ?? "", extra_keys: (initial.extra_key_refs ?? []).join("\n"), key_strategy: (initial.key_strategy ?? "round_robin") as KeyStrategy, enabled: initial.enabled, daily_request_limit: initial.daily_request_limit?.toString() ?? "" }
      : EMPTY_PROVIDER,
  );
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const limit = toNumberOrNull(form.daily_request_limit);

  return (
    <form
      className={inline ? undefined : "border-t-[0.5px] border-border"} // di dialog garisnya penuh (K8); di kartu, baris di dalamnya yang bergaris
      onSubmit={async (event) => {
        event.preventDefault();
        const ok = await run(
          () =>
            providersApi.save(form.id.trim(), {
              kind: form.kind,
              name: form.name.trim(),
              base_url: form.base_url.trim() || null,
              api_key_ref: form.api_key_ref.trim() || null,
              extra_key_refs: form.extra_keys.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
              key_strategy: form.key_strategy,
              enabled: form.enabled,
              daily_request_limit: limit,
            }),
          editing ? "Provider updated" : "Provider added",
        );
        if (ok) {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["providers"] }),
            queryClient.invalidateQueries({ queryKey: ["setup-status"] }),
          ]);
          onDone();
        }
      }}
    >
      <Row label="Enabled">
        <Switch aria-label="Enabled" checked={form.enabled} onCheckedChange={(value) => set("enabled", value)} />
      </Row>
      <FormRow label="ID" description="Lowercase letters, digits, - and _.">
        <input aria-label="ID" className={inputClass} value={form.id} disabled={editing} onChange={(e) => set("id", e.target.value.toLowerCase())} required pattern="[a-z][a-z0-9_-]{0,31}" placeholder="groq" />
      </FormRow>
      <FormRow label="Name">
        <input aria-label="Name" className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} required placeholder="Groq" />
      </FormRow>
      <FormRow label="Type">
        <Select
          aria-label="Type"
          value={form.kind}
          disabled={form.id === "gemini"}
          onValueChange={(value) => set("kind", value as ProviderKind)}
          options={KIND_OPTIONS}
        />
      </FormRow>
      <FormRow label="Base URL" description={form.kind === "openai_compat" ? "Required, e.g. https://api.groq.com/openai/v1" : "Optional"}>
        <input aria-label="Base URL" className={inputClass} value={form.base_url} onChange={(e) => set("base_url", e.target.value)} required={form.kind === "openai_compat"} inputMode="url" placeholder="https://api.groq.com/openai/v1" />
      </FormRow>
      <FormRow label="Key reference" description={dev ? "env:NAME reads the saved key (or .env); secret:name reads only the saved key." : "secret:name reads a key saved in the app."}>
        <input aria-label="Key reference" className={inputClass} value={form.api_key_ref} onChange={(e) => set("api_key_ref", e.target.value)} placeholder={dev ? "env:GROQ_API_KEY" : "secret:groq_api_key"} />
      </FormRow>
      <FormRow label="Extra keys (rotation)" description="Optional, one reference per line (up to 49). Calls take turns between keys. A key that hits its rate limit rests for a while; a key that is rejected (401 or 402) is turned off until you fix it.">
        <textarea aria-label="Extra keys (rotation)" className={textareaClass} rows={3} value={form.extra_keys} onChange={(e) => set("extra_keys", e.target.value)} spellCheck={false} placeholder={"env:GROQ_API_KEY_2\nsecret:groq_key_3"} />
      </FormRow>
      <FormRow label="Key order" description="Take turns spreads calls over all keys. Main key first uses the first key until it rests or is turned off, then falls back to the next, and returns once the first is ready again.">
        <Select
          aria-label="Key order"
          value={form.key_strategy}
          onValueChange={(value) => set("key_strategy", value as KeyStrategy)}
          options={[
            { value: "round_robin", label: "Take turns", description: "Use each key in order" },
            { value: "priority", label: "Main key first", description: "Fall back to the next key only when needed" },
          ]}
        />
      </FormRow>
      <FormRow label="Daily request limit" description="Empty = unlimited.">
        <input aria-label="Daily request limit" className={inputClass} value={form.daily_request_limit} onChange={(e) => set("daily_request_limit", e.target.value)} inputMode="numeric" pattern="[0-9]*" />
      </FormRow>
      <div className={cn("flex flex-wrap items-center justify-end gap-2 py-[9px]", inline ? CARD_LINE : "border-t-[0.5px] border-border px-3.5")}>
        {onBack ? (
          <Button size={24} type="button" variant="secondary" onClick={onBack} className="mr-auto">
            Back
          </Button>
        ) : null}
        {inline ? null : (
          <Button size={24} type="button" variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        )}
        <Button size={24} type="submit" variant={SHEET_SUBMIT} disabled={busy || Number.isNaN(limit)}>
          {editing ? "Save changes" : "Add provider"}
        </Button>
      </div>
    </form>
  );
}

const ROW = cn(CARD_LINE, "flex flex-wrap items-center gap-2.5 py-[9px] text-callout first:border-t-0");

function providerRejected(provider: Provider) {
  return provider.keys.length > 0 && provider.keys.every((key) => key.state === "disabled");
}

const isLocalId = (id: string) => id === "ollama" || id === "lmstudio";

function useLocalStatus(enabled: boolean) {
  return useQuery({ queryKey: ["local-runtime-status"], queryFn: providersApi.localStatus, enabled, retry: false });
}

/** Kartu Providers (22.2-r, 25.8): tiap baris membuka halaman provider (T4). "Add provider" = satu-satunya primary pane. */
function ProvidersCard({ autoOpen = false, onOpen }: { autoOpen?: boolean; onOpen: (id: string) => void }) {
  const query = useQuery({ queryKey: ["providers"], queryFn: providersApi.list });
  const modelsQuery = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  const localStatus = useLocalStatus(Boolean(query.data?.some((provider) => isLocalId(provider.id))));
  const unreadable = useUnreadable();
  const [adding, setAdding] = useState(autoOpen);
  const connected = query.data?.filter((provider) => provider.enabled && provider.has_key && !providerRejected(provider)).length ?? 0;
  const allModels = modelsQuery.data ?? [];

  return (
    <PaneCard title="Providers" note={`${connected} connected`} actions={<Button size={24} variant="primary" onClick={() => setAdding(true)}>Add provider</Button>}>
      <QueryState query={query}>
        {query.data?.map((provider) => {
          const rejected = providerRejected(provider);
          const broken = [...ownedSecretNames([provider])].some((name) => unreadable.secrets.has(name));
          const count = provider.keys.length;
          const isLocal = isLocalId(provider.id);
          const runtime = isLocal ? localStatus.data?.find((item) => item.preset_id === provider.id) : undefined;
          const localOff = isLocal && runtime !== undefined && !runtime.running;
          const ollamaHasCloud =
            provider.id === "ollama" &&
            allModels.some((item) => item.provider_id === "ollama" && (item.model_id.endsWith("-cloud") || item.remote_name.endsWith("-cloud")));
            const detail = rejected
              ? `Key rejected. Replace it to use ${provider.name} models.`
              : isLocal
                ? !provider.enabled
                  ? "Off"
                  : localOff
                    ? "Not running"
                    : "On this computer"
                : !provider.has_key
                  ? "No key"
                  : provider.id === "gemini" && provider.builtin
                    ? "Any Gemini model works, listed or not"
                    : [`${count} ${count === 1 ? "key" : "keys"}`, count > 1 ? (provider.key_strategy === "priority" ? "main key first" : "rotates on limit") : null, provider.enabled ? null : "off"].filter(Boolean).join(" · ");
          return (
            <Row
              key={provider.id}
              icon={<ProviderLogo providerId={provider.id} />}
              label={provider.name}
              description={
                <span className={rejected ? "text-destructive-text" : undefined}>
                  {broken && !provider.has_key ? null : detail}
                  {broken ? <>{provider.has_key ? " · " : null}<CannotOpen /></> : null}
                </span>
              }
              onClick={() => onOpen(provider.id)}
            >
              {rejected ? <Badge tone="bad">Failed</Badge> : null}
              {isLocal ? <Badge tone="info">Local</Badge> : null}
              {ollamaHasCloud ? <Badge tone="neutral">Cloud</Badge> : null}
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </Row>
          );
        })}
        {adding ? <ProviderSheet onClose={() => setAdding(false)} renderForm={(options) => <ProviderForm {...options} />} /> : null}
      </QueryState>
    </PaneCard>
  );
}

/** Nama peran pendek untuk kolom "dipakai oleh" di baris model. */
const ROLE_SHORT: Record<string, string> = { agent_step: "Chat", light: "Fast tasks", vision: "Images", subagent: "Subagents" };
const GROUP_LIMIT = 8; // baris pertama per grup sebelum "Show all N models"

function money(value: number): string {
  if (Number.isInteger(value)) return `$${value}`;
  const decimals = String(value).split(".")[1]?.length ?? 2;
  return `$${value.toFixed(Math.min(4, Math.max(2, decimals)))}`;
}

function effectivePrices(model: ModelEntry): { input: number | null; output: number | null } {
  return {
    input: model.effective_input_usd_per_mtok !== undefined ? model.effective_input_usd_per_mtok : model.input_usd_per_mtok,
    output: model.effective_output_usd_per_mtok !== undefined ? model.effective_output_usd_per_mtok : model.output_usd_per_mtok,
  };
}

function PriceText({ model }: { model: ModelEntry }) {
  const { input, output } = effectivePrices(model);
  if (input === null && output === null) return <Badge tone="warn">No price</Badge>;
  if (input === 0 && output === 0) return <span>Free</span>;
  return <span>{`${input === null ? "?" : money(input)} / ${output === null ? "?" : money(output)}`}</span>;
}

const PRICE_SOURCE_LABEL: Record<PriceSourceChoice, string> = {
  manual: "Manual",
  models_dev: "models.dev",
  openrouter: "OpenRouter",
};

const PRICE_SOURCE_HINT: Record<PriceSource, string> = {
  manual: "Your own price. The catalog never replaces it.",
  models_dev: "From models.dev: community data, can lag behind the provider.",
  openrouter: "OpenRouter price, not direct. Buying from the provider can cost less.",
  none: "No price yet. Type one, or refresh the catalog.",
};

/** Detail satu model di tempat (accordion), atau formulir model baru (tanpa `initial`). */
function ModelDetail({ providers, initial, usedBy, onDone }: { providers: Provider[]; initial?: ModelEntry; usedBy: string[]; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const editing = Boolean(initial);
  const initialVision = initial?.capabilities.vision !== false;
  const [form, setForm] = useState({
    model_id: initial?.model_id ?? "",
    provider_id: initial?.provider_id ?? providers[0]?.id ?? "",
    remote_name: initial?.remote_name ?? "",
    input: initial?.input_usd_per_mtok?.toString() ?? "",
    output: initial?.output_usd_per_mtok?.toString() ?? "",
    max_output: initial?.capabilities.max_output_tokens?.toString() ?? "",
    vision: initialVision,
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const input = toNumberOrNull(form.input);
  const output = toNumberOrNull(form.output);
  const maxOutput = toNumberOrNull(form.max_output);
  const invalid = Number.isNaN(input) || Number.isNaN(output) || Number.isNaN(maxOutput) || (maxOutput !== null && !Number.isInteger(maxOutput));
  const field = "flex min-w-0 flex-col gap-1";
  const labelClass = "text-footnote text-muted-foreground";
  const id = initial?.model_id ?? "new";

  const hasManualSaved = initial?.input_usd_per_mtok !== null && initial?.input_usd_per_mtok !== undefined && initial?.output_usd_per_mtok !== null && initial?.output_usd_per_mtok !== undefined;
  const catalogPrices = initial?.catalog_prices ?? {};
  const sourceOptions: Array<{ value: PriceSourceChoice; label: string }> = editing
    ? [
        { value: "manual", label: PRICE_SOURCE_LABEL.manual },
        ...(catalogPrices.models_dev ? [{ value: "models_dev" as const, label: PRICE_SOURCE_LABEL.models_dev }] : []),
        ...(catalogPrices.openrouter ? [{ value: "openrouter" as const, label: PRICE_SOURCE_LABEL.openrouter }] : []),
      ]
    : [];
  const effectiveSource: PriceSource = initial?.price_source ?? (hasManualSaved ? "manual" : "none");
  const selectedSource: PriceSourceChoice =
    effectiveSource === "models_dev" || effectiveSource === "openrouter"
      ? effectiveSource
      : initial?.price_source_choice && sourceOptions.some((option) => option.value === initial.price_source_choice)
        ? initial.price_source_choice
        : "manual";
  const eff = initial ? effectivePrices(initial) : { input: null, output: null };
  const inputPlaceholder = !hasManualSaved && eff.input !== null && effectiveSource !== "none" ? `${eff.input} (${PRICE_SOURCE_LABEL[effectiveSource as PriceSourceChoice]})` : undefined;
  const outputPlaceholder = !hasManualSaved && eff.output !== null && effectiveSource !== "none" ? `${eff.output} (${PRICE_SOURCE_LABEL[effectiveSource as PriceSourceChoice]})` : undefined;
  const sourceHint =
    hasManualSaved && initial?.price_source_choice && initial.price_source_choice !== "manual"
      ? `Manual price is set and always wins. Clear the price fields above to use ${PRICE_SOURCE_LABEL[initial.price_source_choice]}.`
      : PRICE_SOURCE_HINT[effectiveSource];

  return (
    <form
      role="group"
      aria-label={editing ? `Details of ${initial?.model_id}` : "New model"}
      className={cn(CARD_LINE, "grid grid-cols-1 gap-x-3 gap-y-2.5 py-3 sm:grid-cols-2")}
      onSubmit={async (event) => {
        event.preventDefault();
        const { max_output_tokens: _previous, ...others } = initial?.capabilities ?? {};
        const base = maxOutput === null ? others : { ...others, max_output_tokens: maxOutput };
        const capabilities = form.vision === initialVision ? base : { ...base, vision: form.vision };
        const ok = await run(
          () =>
            providersApi.saveModel(form.model_id.trim(), {
              provider_id: form.provider_id,
              remote_name: form.remote_name.trim() || null,
              capabilities,
              input_usd_per_mtok: input,
              output_usd_per_mtok: output,
            }),
          editing ? "Model updated" : "Model added",
        );
        if (ok) {
          await queryClient.invalidateQueries({ queryKey: ["models"] });
          onDone();
        }
      }}
    >
      {!editing ? (
        <div className={`${field} sm:col-span-2`}>
          <label htmlFor={`model-id-${id}`} className={labelClass}>Model ID</label>
          <input id={`model-id-${id}`} aria-label="Model ID" className={inputClass} value={form.model_id} onChange={(e) => set("model_id", e.target.value)} required placeholder="openai/gpt-oss-120b" />
        </div>
      ) : null}
      <div className={field}>
        <span className={labelClass}>Provider</span>
        <Combobox aria-label="Provider" value={form.provider_id} disabled={editing} onValueChange={(value) => set("provider_id", value)} options={providers.map((provider) => ({ value: provider.id, label: provider.name }))} />
      </div>
      <div className={field}>
        <label htmlFor={`remote-${id}`} className={labelClass}>Name at the provider</label>
        <input id={`remote-${id}`} aria-label="Name at the provider" className={inputClass} value={form.remote_name} onChange={(e) => set("remote_name", e.target.value)} placeholder="Same as the model ID" />
      </div>
      <div className={field}>
        <label htmlFor={`in-${id}`} className={labelClass}>Price in, USD per M tokens</label>
        <input id={`in-${id}`} aria-label="Price in, USD per M tokens" className={inputClass} value={form.input} onChange={(e) => set("input", e.target.value)} inputMode="decimal" placeholder={inputPlaceholder} />
      </div>
      <div className={field}>
        <label htmlFor={`out-${id}`} className={labelClass}>Price out, USD per M tokens</label>
        <input id={`out-${id}`} aria-label="Price out, USD per M tokens" className={inputClass} value={form.output} onChange={(e) => set("output", e.target.value)} inputMode="decimal" placeholder={outputPlaceholder} />
      </div>
      {editing && initial ? (
        <div className={`${field} sm:col-span-2`}>
          <span className={labelClass}>Price source</span>
          <Select
            aria-label="Price source"
            value={selectedSource}
            options={sourceOptions}
            className={`${PANE_SELECT} w-auto self-start`}
            onValueChange={async (choice) => {
              const next = choice as PriceSourceChoice;
              if (busy || next === selectedSource) return;
              const ok = await run(
                () => providersApi.setModelPriceSource(initial.provider_id, initial.model_id, next),
                "Price source updated",
              );
              if (ok) await queryClient.invalidateQueries({ queryKey: ["models"] });
            }}
          />
          <p className="text-footnote text-muted-foreground">{sourceHint}</p>
        </div>
      ) : null}
      <div className={field}>
        <label htmlFor={`max-${id}`} className={labelClass}>Max output tokens</label>
        <input id={`max-${id}`} aria-label="Max output tokens" className={inputClass} value={form.max_output} onChange={(e) => set("max_output", e.target.value)} inputMode="numeric" pattern="[0-9]*" placeholder="Provider default" />
      </div>
      <div className={field}>
        <label htmlFor={`vision-${id}`} className={labelClass}>Reads images</label>
        <div className="pt-0.5">
          <Switch id={`vision-${id}`} aria-label="Reads images" checked={form.vision} disabled={busy} onCheckedChange={(value) => set("vision", value)} />
        </div>
      </div>
      {editing ? <p className="text-footnote text-muted-foreground sm:col-span-2">{`Used by: ${usedBy.length ? usedBy.join(", ") : "Not used by any role yet"}`}</p> : null}
      <div className="flex items-center justify-between gap-2 sm:col-span-2">
        {editing ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton size={28} label={`More actions for ${initial?.model_id}`}>
                <MoreHorizontal />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem
                disabled={busy}
                className="text-destructive-text"
                onSelect={async () => {
                  if (!initial) return;
                  if (!(await confirmAction(`"${initial.model_id}" is also removed from roles.`, { title: "Delete model?", confirmLabel: "Delete", destructive: true }))) return;
                  if (await run(() => providersApi.removeModel(initial.model_id), "Model deleted")) {
                    await queryClient.invalidateQueries({ queryKey: ["models"] });
                    await queryClient.invalidateQueries({ queryKey: ["roles"] });
                  }
                }}
              >
                Delete model…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button size={24} type="button" variant="plain" onClick={onDone}>
            Cancel
          </Button>
        )}
        <Button size={24} type="submit" variant="secondary" disabled={busy || invalid}>
          {editing ? "Save changes" : "Add model"}
        </Button>
      </div>
    </form>
  );
}

function ModelRow({ model, roles, open, onToggle, children }: { model: ModelEntry; roles: string[]; open: boolean; onToggle: () => void; children?: ReactNode }) {
  return (
    <li className={cn(CARD_LINE, !open && "card-link")}>
      {/* `relative`: sorotan hanya sebesar tombol, tidak ikut menutupi rincian yang terbuka. */}
      <UnstyledButton type="button" aria-expanded={open} onClick={onToggle} className="relative flex w-full items-center gap-2.5 py-[9px] text-left text-callout">
        <span className="min-w-0 flex-1 truncate font-mono">{model.model_id}</span>
        <span className="hidden shrink-0 text-footnote text-muted-foreground sm:inline" title="Roles that use this model">{roles.length ? roles.join(" · ") : "Not in a role"}</span>
        <span className="shrink-0 text-footnote text-muted-foreground">
          <PriceText model={model} />
        </span>
        {open ? <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
      </UnstyledButton>
      {open ? children : null}
    </li>
  );
}

type Editing = string | "new" | null;

/** Keadaan tampilan kartu Models. Dipegang `ProvidersSection` agar tetap ada saat pindah segmen dan agar "No price set" di Roles bisa membuka satu model. */
type ModelsUi = {
  q: string;
  setQ: (value: string) => void;
  open: Editing;
  setOpen: (value: Editing) => void;
  groupOpen: Record<string, boolean>;
  setGroupOpen: (value: Record<string, boolean>) => void;
  groupAll: Record<string, boolean>;
  setGroupAll: (value: Record<string, boolean>) => void;
};

/** Satu kartu Models (22.2-r): cari selalu ada, model dikelompokkan per provider (grup terlipat), 8 baris pertama per grup lalu "Show all N models", detail accordion satu terbuka sekaligus. */
function ModelsCard({ ui }: { ui: ModelsUi }) {
  const providers = useQuery({ queryKey: ["providers"], queryFn: providersApi.list });
  const query = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  const roles = useQuery({ queryKey: ["roles"], queryFn: providersApi.roles });
  const { q, open } = ui;
  const needle = q.trim().toLowerCase();
  const providerList = providers.data ?? [];
  const usedBy = (modelId: string) => Object.entries(roles.data ?? {}).filter(([, ids]) => ids.includes(modelId)).map(([role]) => ROLE_SHORT[role] ?? role);
  const all = query.data ?? [];
  const nameOf = (id: string) => providerList.find((provider) => provider.id === id)?.name ?? id;
  const hits = all.filter((model) => !needle || model.model_id.toLowerCase().includes(needle) || nameOf(model.provider_id).toLowerCase().includes(needle));
  // Urutan grup = urutan kartu Providers; provider yang tidak dikenal (model yatim) menyusul di akhir.
  const order = [...providerList.map((provider) => provider.id), ...all.map((model) => model.provider_id).filter((id) => !providerList.some((provider) => provider.id === id))];
  const groups = [...new Set(order)]
    .map((id) => ({ id, name: nameOf(id), total: all.filter((model) => model.provider_id === id).length, rows: hits.filter((model) => model.provider_id === id) }))
    .filter((group) => group.rows.length > 0);
  // Terbuka: saat mencari semua grup yang cocok; selain itu pilihan pemilik, atau grup yang memuat model yang sedang dibuka (KC-5, 25c.1).
  const isOpen = (group: (typeof groups)[number]) =>
    needle ? true : (ui.groupOpen[group.id] ?? group.rows.some((model) => model.model_id === open));

  return (
    <PaneCard
      id="models-models"
      title="Models"
      note="USD per M tokens, in / out"
      actions={
        <Button size={24} variant="secondary" disabled={!providerList.length} onClick={() => ui.setOpen("new")}>
          Add model
        </Button>
      }
    >
      <QueryState query={query}>
        <div className="flex items-center gap-2.5 px-5 pb-2.5">
          <input type="search" aria-label="Search models" placeholder="Search models" className={`${inputClass} min-w-0 flex-1`} value={q} disabled={all.length === 0} onChange={(event) => ui.setQ(event.target.value)} />
          <span className="shrink-0 text-footnote text-muted-foreground">{needle ? `${hits.length} of ${all.length}` : `${all.length} ${all.length === 1 ? "model" : "models"}`}</span>
        </div>
        {open === "new" && providerList.length ? <ModelDetail key="new" providers={providerList} usedBy={[]} onDone={() => ui.setOpen(null)} /> : null}
        {all.length === 0 ? (
          <div className={cn(CARD_LINE, "py-3")}>
            <EmptyState icon={Cpu}>No models yet. Add a provider to get its models, or add one by hand.</EmptyState>
          </div>
        ) : hits.length === 0 ? (
          <div className={cn(CARD_LINE, "flex flex-wrap items-center gap-2 py-3 text-callout text-muted-foreground")}>
            <span>{`No model matches “${q.trim()}”.`}</span>
            <Button size={24} variant="plain" onClick={() => ui.setQ("")}>
              Clear search
            </Button>
          </div>
        ) : (
          groups.map((group) => {
            const expanded = isOpen(group);
            const more = !needle && group.rows.length > GROUP_LIMIT;
            const showAll = ui.groupAll[group.id] ?? false;
            const shown = expanded ? (more && !showAll ? group.rows.slice(0, GROUP_LIMIT) : group.rows) : [];
            return (
              <div key={group.id} role="group" aria-label={group.name}>
                <CardButton
                  aria-expanded={expanded}
                  disabled={Boolean(needle)}
                  onClick={() => ui.setGroupOpen({ ...ui.groupOpen, [group.id]: !expanded })}
                  className="gap-2 py-1.5 text-callout"
                >
                  {expanded ? <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
                  <ProviderLogo providerId={group.id} />
                  <span className="font-medium">{group.name}</span>
                  <small className="text-footnote text-muted-foreground">{needle ? `${group.rows.length} of ${group.total}` : `${group.rows.length} ${group.rows.length === 1 ? "model" : "models"}`}</small>
                </CardButton>
                {shown.length ? (
                  <ul>
                    {shown.map((model) => {
                      const used = usedBy(model.model_id);
                      return (
                        <ModelRow key={model.model_id} model={model} roles={used} open={open === model.model_id} onToggle={() => ui.setOpen(open === model.model_id ? null : model.model_id)}>
                          <ModelDetail key={model.model_id} providers={providerList} initial={model} usedBy={used} onDone={() => ui.setOpen(null)} />
                        </ModelRow>
                      );
                    })}
                  </ul>
                ) : null}
                {expanded && more ? (
                  <CardButton
                    onClick={() => ui.setGroupAll({ ...ui.groupAll, [group.id]: !showAll })}
                    className="gap-2 py-2 text-callout text-accent-link"
                  >
                    {showAll ? "Show fewer" : `Show all ${group.rows.length} models`}
                    {showAll ? <ChevronUp aria-hidden className="ml-auto size-4 shrink-0" /> : <ChevronDown aria-hidden className="ml-auto size-4 shrink-0" />}
                  </CardButton>
                ) : null}
              </div>
            );
          })
        )}
      </QueryState>
    </PaneCard>
  );
}

const CATALOG_ERROR_LEAD: Record<ModelCatalogError, string> = {
  not_reachable: "Could not reach the catalog.",
  key_rejected: "The catalog rejected the request.",
  rate_limited: "The catalog is rate limiting requests.",
  invalid_catalog: "The catalog update was invalid.",
};

const OPENROUTER_SKIP_REASON: Record<ModelCatalogError, string> = {
  not_reachable: "unreachable",
  key_rejected: "requires a key",
  rate_limited: "rate limited",
  invalid_catalog: "invalid response",
};

function catalogDescription(data: ModelCatalogStatus | undefined, refreshing: boolean): string {
  if (refreshing) return "Updating…";
  if (!data) return "Loading catalog status…";
  const when = data.updated_at ? formatWhen(data.updated_at) : "";
  const md = data.sources.models_dev;
  const or = data.sources.openrouter;
  if (data.status === "failed") {
    const lead = data.last_error ? CATALOG_ERROR_LEAD[data.last_error] : "Could not reach the catalog.";
    return when ? `${lead} Works keeps using the last copy from ${when}.` : `${lead} Try again later.`;
  }
  if (data.status === "empty") return "Not loaded yet.";
  const sourcesLabel =
    md.available && or.available
      ? "models.dev and OpenRouter"
      : md.available
        ? md.from_snapshot
          ? "models.dev (built-in snapshot)"
          : "models.dev"
        : "OpenRouter";
  const base = when ? `Updated ${when} · ${sourcesLabel}` : sourcesLabel;
  if (data.status === "partial" && or.last_error) {
    return `${base} · OpenRouter skipped (${OPENROUTER_SKIP_REASON[or.last_error]})`;
  }
  return base;
}

/** Kartu Model catalog (25.4, ADR §9 & mockup-fase-22): waktu pembaruan terakhir, Refresh manual, auto-refresh harian, keadaan gagal memakai salinan terakhir. */
function CatalogCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["model-catalog"], queryFn: providersApi.catalog });
  const { busy, run } = useAction();
  const [refreshing, setRefreshing] = useState(false);
  const data = query.data;
  const description = query.isError ? "Could not read catalog status." : catalogDescription(data, refreshing);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const next = await providersApi.refreshCatalog();
      queryClient.setQueryData(["model-catalog"], next);
      await queryClient.invalidateQueries({ queryKey: ["models"] });
    } catch {
      await queryClient.invalidateQueries({ queryKey: ["model-catalog"] });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <PaneCard title="Model catalog">
      <Row label="Prices and capabilities" description={description}>
        <span className="flex items-center gap-2">
          {data?.is_old && !refreshing ? <Badge tone="warn">Old</Badge> : null}
          {refreshing ? (
            <Spinner label="Updating" />
          ) : (
            <Button size={24} variant="secondary" disabled={busy || query.isLoading} onClick={() => void handleRefresh()}>
              Refresh
            </Button>
          )}
        </span>
      </Row>
      <Row label="Refresh automatically" description="When Works opens and the copy is more than a day old.">
        <Switch
          aria-label="Refresh automatically"
          checked={data?.auto_refresh ?? true}
          disabled={busy || refreshing || query.isLoading || !data}
          onCheckedChange={async (checked) => {
            const ok = await run(() => providersApi.saveCatalogSettings(checked), checked ? "Automatic refresh turned on" : "Automatic refresh turned off");
            if (ok) await queryClient.invalidateQueries({ queryKey: ["model-catalog"] });
          }}
        />
      </Row>
      <p className={cn(CARD_LINE, "py-2 text-footnote text-muted-foreground")}>
        Pick the price source for each model in its details. OpenRouter prices are what OpenRouter charges; buying from a provider directly can cost less.
      </p>
    </PaneCard>
  );
}

/** Baris Roles sesuai mockup: Chat, Fast tasks (`light`: judul dan risk check Auto), lalu role lain yang ada di pane sebelumnya. */
const ROLE_ROWS: Array<{ role: string; label: string; hint?: string }> = [
  { role: "agent_step", label: "Chat", hint: "Main chat and tool steps" },
  { role: "light", label: "Fast tasks", hint: "Titles, summaries, next-message suggestions, and the Auto mode risk check" },
  { role: "vision", label: "Images", hint: "Understanding images" },
  { role: "subagent", label: "Subagents" },
];

/** Lencana biaya; "No price set" menjadi tombol yang membuka form model (tempat mengisi harga). */
function CostBadge({ model, entries, onSetPrice }: { model: string; entries: ModelEntry[]; onSetPrice?: (entry: ModelEntry) => void }) {
  const label = costOf(model, entries);
  const entry = entries.find((item) => item.model_id === model);
  const badge = <Badge tone={COST_TEXT[label].tone}>{COST_TEXT[label].label}</Badge>;
  if (label !== "unpriced" || !entry || !onSetPrice) return badge;
  return (
    <UnstyledButton type="button" aria-label={`Set a price for ${model}`} onClick={() => onSetPrice(entry)} className="rounded-full">
      {badge}
    </UnstyledButton>
  );
}

function RoleEditor({ role, models, registered, entries, onSetPrice }: { role: string; models: string[]; registered: string[]; entries: ModelEntry[] | null; onSetPrice: (entry: ModelEntry) => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [order, setOrder] = useState(models);
  // Simpan otomatis (L2.3): tiap perubahan urutan langsung disimpan; gagal = kembali ke urutan terakhir yang tersimpan.
  const save = async (next: string[]) => {
    const previous = order;
    setOrder(next);
    if (await run(() => providersApi.saveRole(role, next), `Role "${role}" saved`)) await queryClient.invalidateQueries({ queryKey: ["roles"] });
    else setOrder(previous);
  };
  const orderedByCost = entries ? orderByCost(order, entries) : order;
  const sorted = orderedByCost.join("|") === order.join("|");

  return (
    <div className="border-t-[0.5px] border-border pt-2">
      {order.length > 0 ? (
        <ReorderList
          label={`Models for ${role}`}
          items={order}
          getId={(model) => model}
          getLabel={(model) => model}
          onReorder={(next) => void save(next)}
          renderItem={(model) => (
            <>
              <span className="min-w-0 flex-1 break-all">{model}</span>
              {entries ? <CostBadge model={model} entries={entries} onSetPrice={onSetPrice} /> : null}
              <IconButton size={28} label={`Remove ${model}`} disabled={busy} onClick={() => void save(order.filter((item) => item !== model))}>
                <X />
              </IconButton>
            </>
          )}
        />
      ) : (
        <p className="text-body text-muted-foreground">No models: the built-in default is used.</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-48">
          <Combobox
            aria-label={`Add a model to ${role}`}
            placeholder="Add a model…"
            value=""
            disabled={busy}
            onValueChange={(value) => value && void save([...order, value])}
            options={registered.filter((model) => !order.includes(model)).map((model) => ({ value: model, label: model }))}
          />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton size={28} label={`More actions for ${role}`}>
              <MoreHorizontal />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={busy || !entries || order.length < 2 || sorted} onSelect={() => void save(orderedByCost)}>
              Order by cost
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

function RoleRow({ role, label, hint, models, registered, entries, onSetPrice }: { role: string; label: string; hint?: string; models: string[]; registered: string[]; entries: ModelEntry[] | null; onSetPrice: (entry: ModelEntry) => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const first = models[0] ?? "";
  const options = Array.from(new Set([...(first ? [first] : []), ...registered])).map((model) => ({ value: model, label: model }));
  return (
    <li className={ROW}>
      <div className="flex min-w-0 flex-1 basis-48 flex-col">
        <span>{label}</span>
        {hint ? <span className="text-footnote text-muted-foreground">{hint}</span> : null}
      </div>
      <span className="ml-auto flex items-center gap-1.5">
        <div className="w-56">
          <Combobox
            aria-label={`${label} model`}
            placeholder="Built-in default"
            value={first}
            disabled={busy}
            onValueChange={async (value) => {
              if (value && value !== first && (await run(() => providersApi.saveRole(role, [value, ...models.filter((model) => model !== value)]), `Role "${label}" saved`))) await queryClient.invalidateQueries({ queryKey: ["roles"] });
            }}
            options={options}
          />
        </div>
        <Button size={24} variant="secondary" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
          Fallbacks
        </Button>
      </span>
      {open ? (
        <div className="basis-full">
          <RoleEditor key={models.join("|")} role={role} models={models} registered={registered} entries={entries} onSetPrice={onSetPrice} />
        </div>
      ) : null}
    </li>
  );
}

function RolesCard({ onSetPrice }: { onSetPrice: (entry: ModelEntry) => void }) {
  const models = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  const query = useQuery({ queryKey: ["roles"], queryFn: providersApi.roles });
  const registered = models.data?.map((model) => model.model_id) ?? [];
  const roles = query.data ?? {};
  const known = new Set(ROLE_ROWS.map((row) => row.role));
  const rows: Array<{ role: string; label: string; hint?: string }> = [...ROLE_ROWS, ...Object.keys(roles).filter((role) => !known.has(role)).map((role) => ({ role, label: role }))];

  return (
    <PaneCard id="models-roles" title="Roles" note="which model does what">
      <QueryState query={query}>
        <ul>
          {rows.map((row) => (
            <RoleRow key={row.role} {...row} models={roles[row.role] ?? []} registered={registered} entries={models.data ?? null} onSetPrice={onSetPrice} />
          ))}
        </ul>
        <p className={cn(CARD_LINE, "py-2 text-footnote text-muted-foreground")}>The first model is used. The next ones take over when it fails or its daily limit is reached. Roles without a model use the built-in defaults. Changes are saved as you go.</p>
      </QueryState>
    </PaneCard>
  );
}

/**
 * Kunci yang ikut terhapus bersama provider: tersimpan di aplikasi dan tidak dibaca provider lain (`env:NAMA` = `secret:nama`).
 * shortcut: hanya provider yang dicek; kunci yang juga dipakai server MCP ikut terhapus. Tambah cek itu bila ada yang berbagi.
 */
function keyRemoval(target: Provider, providers: Provider[], secrets: SecretStatus[]) {
  const others = providers.filter((item) => item.id !== target.id);
  const stored = [...ownedSecretNames([target])].filter((name) => secrets.some((secret) => secret.name === name && secret.stored));
  const shared = stored.filter((name) => ownedSecretNames(others).has(name));
  const doomed = stored.filter((name) => !shared.includes(name));
  const users = others.filter((item) => shared.some((name) => ownedSecretNames([item]).has(name))).map((item) => item.name);
  const list = users.join(", ");
  const note = !stored.length
    ? ""
    : !shared.length
      ? doomed.length === 1 ? " Its key is deleted from this computer." : " Its keys are deleted from this computer."
      : !doomed.length
        ? `${shared.length === 1 ? " Its key stays" : " Its keys stay"} on this computer because ${list} ${users.length === 1 ? "uses" : "use"} ${shared.length === 1 ? "it" : "them"} too.`
        : ` Its keys are deleted from this computer, except those ${list} ${users.length === 1 ? "uses" : "use"} too.`;
  return { doomed, note };
}

/** Halaman satu provider (T4): kunci, model, pengaturan, lalu hapus di paling bawah. */
function ProviderPage({ id, ui, onRemoved, catalog }: { id: string; ui: ModelsUi; onRemoved: () => void; /** Katalog unduhan Ollama. */ catalog?: ReactNode }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["providers"], queryFn: providersApi.list });
  const modelsQuery = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  const roles = useQuery({ queryKey: ["roles"], queryFn: providersApi.roles });
  const localStatus = useLocalStatus(id === "lmstudio");
  const { busy, run } = useAction();
  const [importing, setImporting] = useState(false);
  const [mountedAtMs] = useState(() => Date.now());
  const secrets = useQuery({ queryKey: ["secrets"], queryFn: secretsApi.list });
  const provider = query.data?.find((item) => item.id === id);
  const models = (modelsQuery.data ?? []).filter((model) => model.provider_id === id);
  const usedBy = (modelId: string) => Object.entries(roles.data ?? {}).filter(([, ids]) => ids.includes(modelId)).map(([role]) => ROLE_SHORT[role] ?? role);
  const showLmsActions = id === "lmstudio" && Boolean(localStatus.data?.find((item) => item.preset_id === id)?.installed) && !isRemoteBrowser() && Boolean(window.works?.desktop?.openLmStudio);

  async function openLmStudioApp() {
    const opener = window.works?.desktop?.openLmStudio;
    if (!opener) return;
    const result = await opener();
    if (!result.ok) {
      toast.error(result.code === "not_installed" ? "LM Studio is not installed in its usual place." : "Works could not open LM Studio.");
    }
  }

  async function refreshLmStudioModels(provider: Provider) {
    const ok = await run(async () => {
      const probe = await providersApi.probe({ kind: provider.kind, base_url: provider.base_url, api_key: null });
      if (!probe.ok) {
        throw new Error(probe.status === "not_reachable" ? "LM Studio is not running. Start it and try again." : probe.detail || "Could not refresh models.");
      }
      const existing = new Set((queryClient.getQueryData<ModelEntry[]>(["models"]) ?? []).filter((item) => item.provider_id === provider.id).map((item) => item.model_id));
      const added = probe.models.filter((id) => !existing.has(id));
      for (const modelId of added) {
        const caps = probe.catalog?.[modelId]?.capabilities ?? {};
        await providersApi.saveModel(modelId, {
          provider_id: provider.id,
          remote_name: modelId,
          capabilities: caps,
          input_usd_per_mtok: 0,
          output_usd_per_mtok: 0,
        });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["models"] }),
        queryClient.invalidateQueries({ queryKey: ["local-runtime-status"] }),
      ]);
      toast.success(added.length ? `Added ${added.length} ${added.length === 1 ? "new model" : "new models"}` : "Models are up to date");
    });
    return ok;
  }

  async function remove(target: Provider) {
    // Dibaca ulang sebelum konfirmasi: teksnya harus sama dengan yang benar-benar dihapus. Gagal baca = tidak ada yang dihapus.
    let plan = { doomed: [] as string[], note: "" };
    const read = await run(async () => {
      const [providers, saved] = await Promise.all([providersApi.list(), secretsApi.list()]);
      plan = keyRemoval(target, providers, saved.secrets);
    });
    if (!read) return;
    if (!(await confirmAction(`"${target.name}" and its models are deleted.${plan.note}`, { title: "Remove provider?", confirmLabel: "Remove", destructive: true }))) return;
    if (!(await run(() => providersApi.remove(target.id), "Provider removed"))) return;
    const results = await Promise.allSettled(plan.doomed.map((name) => secretsApi.remove(name)));
    if (results.some((result) => result.status === "rejected" && errorCode(result.reason) !== "secret_not_stored")) {
      toast.error(`${target.name} was removed, but its saved key could not be deleted. It is still under Other keys.`);
    }
    onRemoved();
    await Promise.all(["providers", "models", "roles", "secrets", "setup-status"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  }

  if (!provider) {
    return (
      <QueryState query={query}>
        <p className="text-callout text-muted-foreground">This provider no longer exists.</p>
      </QueryState>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {isLocalWithoutKeys(provider) ? null : (
        <PaneCard title="API keys" note="Encrypted on this computer and never shown again.">
          <ul>
            <ProviderKeysRow provider={provider} allProviders={query.data ?? []} onOpenImport={() => setImporting(true)} fetchedAtMs={query.dataUpdatedAt || mountedAtMs} />
          </ul>
        </PaneCard>
      )}
      <PaneCard
        title={`Models from ${provider.name}`}
        icon={<ProviderLogo providerId={provider.id} />}
        note="USD per M tokens, in / out"
      >
        {models.length ? (
          <ul className="[&>li:first-child]:border-t-0">
            {models.map((model) => (
              <ModelRow key={model.model_id} model={model} roles={usedBy(model.model_id)} open={ui.open === model.model_id} onToggle={() => ui.setOpen(ui.open === model.model_id ? null : model.model_id)}>
                <ModelDetail providers={query.data ?? []} initial={model} usedBy={usedBy(model.model_id)} onDone={() => ui.setOpen(null)} />
              </ModelRow>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-3 text-callout text-muted-foreground">No models yet.</p>
        )}
      </PaneCard>
      {catalog}
      <PaneCard title="Provider settings">
        {showLmsActions ? (
          <Row label="LM Studio">
            <Button size={24} variant="secondary" disabled={busy} onClick={() => void openLmStudioApp()}>
              Open LM Studio
            </Button>
            <Button size={24} variant="secondary" disabled={busy} onClick={() => void refreshLmStudioModels(provider)}>
              Refresh models
            </Button>
          </Row>
        ) : null}
        {showLmsActions ? <div aria-hidden className={CARD_LINE} /> : null}
        {/* Kunci berubah lewat kartu di atas: form dibuat ulang agar simpan tidak menulis referensi lama. */}
        <ProviderForm key={[provider.api_key_ref, ...(provider.extra_key_refs ?? [])].join(" ")} initial={provider} inline onDone={() => undefined} />
      </PaneCard>
      {provider.builtin ? null : (
        <PaneCard title="Remove">
          <Row label="Remove this provider" description={`Its models are removed too.${keyRemoval(provider, query.data ?? [], secrets.data?.secrets ?? []).note}`}>
            <Button size={24} variant="secondary" className="text-destructive-text" disabled={busy} onClick={() => void remove(provider)}>
              Remove
            </Button>
          </Row>
        </PaneCard>
      )}
      <KeyImportDialog provider={importing ? provider : null} onClose={() => setImporting(false)} onImported={() => undefined} />
    </div>
  );
}

/** Jejak header halaman provider (pola `TeamsTrail`). */
export function ProviderTrail() {
  const navigate = useNavigate();
  const { provider: id } = useSearch({ strict: false }) as { provider?: string };
  const query = useQuery({ queryKey: ["providers"], queryFn: providersApi.list });
  const name = query.data?.find((item) => item.id === id)?.name ?? "Provider";
  return <Trail crumbs={[{ label: "Models & keys", onClick: () => void navigate({ to: "/settings", search: { section: "models" } }) }, { label: name }]} />;
}

/** Bagian halaman yang bisa dituju alamat lama atau tautan (`?section=models&at=keys`). */
type Anchor = "roles" | "models" | "keys";

export function ProvidersSection({ at, openAdd = false, providerId, onProviderChange }: { at?: "keys"; /** Banner "Finish setup": buka sheet Add provider saat pane muncul. */ openAdd?: boolean; /** Halaman provider yang dibuka. */ providerId?: string; onProviderChange?: (id?: string) => void }) {
  const queryClient = useQueryClient();
  const providersQuery = useQuery({ queryKey: ["providers"], queryFn: providersApi.list });
  const modelsQuery = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  const hasOllama = Boolean(providersQuery.data?.some((provider) => provider.id === "ollama"));
  const ollamaRegistered = new Set((modelsQuery.data ?? []).filter((model) => model.provider_id === "ollama").map((model) => model.model_id));

  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Editing>(null);
  const [groupOpen, setGroupOpen] = useState<Record<string, boolean>>({});
  const [groupAll, setGroupAll] = useState<Record<string, boolean>>({});
  const ui: ModelsUi = { q, setQ, open, setOpen, groupOpen, setGroupOpen, groupAll, setGroupAll };
  // Tujuan gulir yang menunggu: isi di atasnya harus selesai dimuat dulu (dan halaman provider kembali ke daftar).
  const jump = useRef<Anchor | undefined>(undefined);
  const rolesQuery = useQuery({ queryKey: ["roles"], queryFn: providersApi.roles });
  const ready = !providersQuery.isPending && !modelsQuery.isPending && !rolesQuery.isPending;
  const scrollTo = (anchor: Anchor) => document.getElementById(`models-${anchor}`)?.scrollIntoView?.({ block: "start" });
  useEffect(() => {
    jump.current = at;
  }, [at]);
  useEffect(() => {
    if (!jump.current || !ready || providerId) return;
    scrollTo(jump.current);
    jump.current = undefined;
  });
  // "No price set" di Roles membuka model itu di kartu Models, dengan grupnya terbuka dan barisnya terlihat.
  const showModel = (entry: ModelEntry) => {
    setQ("");
    setGroupOpen({ ...groupOpen, [entry.provider_id]: true });
    setGroupAll({ ...groupAll, [entry.provider_id]: true });
    setOpen(entry.model_id);
    jump.current = "models";
  };

  async function registerOllamaModel(entry: LocalCatalogModel) {
    try {
      await providersApi.saveModel(entry.ref, {
        provider_id: "ollama",
        remote_name: entry.ref,
        capabilities: { vision: entry.capabilities.vision },
        input_usd_per_mtok: entry.runs_on === "cloud" ? null : 0,
        output_usd_per_mtok: entry.runs_on === "cloud" ? null : 0,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["models"] }),
        queryClient.invalidateQueries({ queryKey: ["local-models"] }),
      ]);
    } catch {
      // toast atau status tetap ditangani oleh penyegaran katalog
    }
  }

  const ollamaCatalog = <OllamaCatalogCard registeredIds={ollamaRegistered} onModelReady={registerOllamaModel} onChooseRole={() => {
    if (!providerId) return void scrollTo("roles");
    jump.current = "roles";
    onProviderChange?.();
  }} />;

  if (providerId) {
    return (
      <div className="flex flex-col gap-3">
        <SecretKeyRecovery />
        <ProviderPage key={providerId} id={providerId} ui={ui} onRemoved={() => onProviderChange?.()} catalog={providerId === "ollama" ? ollamaCatalog : null} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <SecretKeyRecovery />
      <RolesCard onSetPrice={showModel} />
      <ProvidersCard autoOpen={openAdd} onOpen={(id) => onProviderChange?.(id)} />
      <ModelsCard ui={ui} />
      {hasOllama ? ollamaCatalog : null}
      <KeysSection />
      <CatalogCard />
    </div>
  );
}
