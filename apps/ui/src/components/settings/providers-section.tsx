import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, X, Cpu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/icon-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ReorderList } from "@/components/ui/reorder-list";
import { UnstyledButton } from "@/components/ui/unstyled";
import { providersApi, type KeyStrategy, type ModelEntry, type Provider, type ProviderKind } from "@/lib/settings-api";
import { Badge, FormRow, PaneCard, PaneRow, QueryState, Row, inputClass, textareaClass, useAction } from "@/components/kit";
import { EmptyState } from "@/components/ui/empty-state";
import { confirmAction } from "@/lib/confirm";
import { COST_TEXT, costOf, orderByCost } from "@/lib/model-cost";
import { useDeveloperMode } from "@/components/settings/diagnostics-section";
import { Combobox, Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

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

function ProviderForm({ initial, onDone }: { initial?: Provider; onDone: () => void }) {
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
      className="border-t-[0.5px] border-border"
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
          await queryClient.invalidateQueries({ queryKey: ["providers"] });
          onDone();
        }
      }}
    >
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
      <FormRow label="Key reference" description={dev ? "env:NAME reads the saved key (or .env); secret:name reads only the saved key. See the API keys tab." : "secret:name reads a key saved under API keys."}>
        <input aria-label="Key reference" className={inputClass} value={form.api_key_ref} onChange={(e) => set("api_key_ref", e.target.value)} placeholder={dev ? "env:GROQ_API_KEY" : "secret:groq_api_key"} />
      </FormRow>
      <FormRow label="Extra keys (rotation)" description="Optional, one reference per line (up to 7). Calls take turns between keys. A key that hits its rate limit rests for a while; a key that is rejected (401 or 402) is turned off until you fix it.">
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
      <Row label="Enabled">
        <Switch aria-label="Enabled" checked={form.enabled} onCheckedChange={(value) => set("enabled", value)} />
      </Row>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t-[0.5px] border-border px-3.5 py-[9px]">
        <Button size="sm" type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" type="submit" variant="secondary" disabled={busy || Number.isNaN(limit)}>
          {editing ? "Save changes" : "Add provider"}
        </Button>
      </div>
    </form>
  );
}

const ROW = "flex flex-wrap items-center gap-2.5 border-t-[0.5px] border-border px-3.5 py-[9px] text-callout first:border-t-0";

function providerRejected(provider: Provider) {
  return provider.keys.length > 0 && provider.keys.every((key) => key.state === "disabled");
}

function ProvidersCard() {
  const dev = useDeveloperMode();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["providers"], queryFn: providersApi.list });
  const { busy, run } = useAction();
  const [editing, setEditing] = useState<Provider | "new" | null>(null);
  const connected = query.data?.filter((provider) => provider.enabled && provider.has_key && !providerRejected(provider)).length ?? 0;

  return (
    <PaneCard title="Providers" note={`${connected} connected`} actions={<Button size="sm" variant="secondary" onClick={() => setEditing("new")}>Add provider</Button>}>
      <QueryState query={query}>
        <ul>
          {query.data?.map((provider) => {
            const rejected = providerRejected(provider);
            const count = provider.keys.length;
            const detail = rejected
              ? `Key rejected. Replace it to use ${provider.name} models.`
              : !provider.has_key
                ? "No key"
                : [`${count} ${count === 1 ? "key" : "keys"}`, count > 1 ? (provider.key_strategy === "priority" ? "main key first" : "rotates on limit") : null, provider.enabled ? null : "off"].filter(Boolean).join(" · ");
            return (
              <li key={provider.id} className={ROW}>
                <span aria-hidden className={`size-2 shrink-0 rounded-full ${rejected ? "bg-status-danger" : provider.enabled && provider.has_key ? "bg-success" : "bg-warning"}`} />
                <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
                  <span className="flex flex-wrap items-baseline gap-2">
                    <span className="font-medium">{provider.name}</span>
                    <span className={`text-footnote ${rejected ? "text-destructive-text" : "text-muted-foreground"}`}>{detail}</span>
                  </span>
                  {count > 1 ? (
                    <ul className="mt-1 space-y-1" aria-label={`Keys of ${provider.name}`}>
                      {provider.keys.map((key, index) => (
                        <li key={key.ref} className="flex flex-wrap items-center gap-2 text-footnote">
                          {dev || key.ref.startsWith("secret:") ? <span className="font-mono text-muted-foreground">{key.ref}</span> : <span className="text-muted-foreground">{`Key ${index + 1}`}</span>}
                          {key.state === "active" ? (
                            <Badge tone={key.has_key ? "good" : "warn"}>{key.has_key ? "Ready" : "No key"}</Badge>
                          ) : key.state === "cooldown" ? (
                            <Badge tone="warn">{`Cooling down (${key.cooldown_seconds} s)`}</Badge>
                          ) : (
                            <Badge tone="bad">{`Disabled (${(key.reason ?? "rejected").replace("http_", "HTTP ")})`}</Badge>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                <span className="ml-auto flex items-center gap-1.5">
                  {provider.keys.some((key) => key.state !== "active") ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={async () => (await run(() => providersApi.resetKeys(provider.id), "Keys re-enabled")) && (await queryClient.invalidateQueries({ queryKey: ["providers"] }))}
                    >
                      Re-enable keys
                    </Button>
                  ) : null}
                  <Button size="sm" variant="secondary" onClick={() => setEditing(provider)}>
                    {rejected ? "Replace key" : "Edit"}
                  </Button>
                  {!provider.builtin ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={async () => {
                        if (!(await confirmAction(`"${provider.name}" and its models are deleted.`, { title: "Delete provider?", confirmLabel: "Delete", destructive: true }))) return;
                        if (await run(() => providersApi.remove(provider.id), "Provider deleted")) {
                          await queryClient.invalidateQueries({ queryKey: ["providers"] });
                          await queryClient.invalidateQueries({ queryKey: ["models"] });
                          await queryClient.invalidateQueries({ queryKey: ["roles"] });
                        }
                      }}
                    >
                      Delete
                    </Button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
        {editing ? (
          <div>
            <ProviderForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />
          </div>
        ) : null}
      </QueryState>
    </PaneCard>
  );
}

function ModelForm({ providers, initial, onDone }: { providers: Provider[]; initial?: ModelEntry; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const editing = Boolean(initial);
  const [form, setForm] = useState({
    model_id: initial?.model_id ?? "",
    provider_id: initial?.provider_id ?? providers[0]?.id ?? "",
    remote_name: initial?.remote_name ?? "",
    input: initial?.input_usd_per_mtok?.toString() ?? "",
    output: initial?.output_usd_per_mtok?.toString() ?? "",
    max_output: initial?.capabilities.max_output_tokens?.toString() ?? "",
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const input = toNumberOrNull(form.input);
  const output = toNumberOrNull(form.output);
  const maxOutput = toNumberOrNull(form.max_output);
  const invalid = Number.isNaN(input) || Number.isNaN(output) || Number.isNaN(maxOutput) || (maxOutput !== null && !Number.isInteger(maxOutput));

  return (
    <form
      className="border-t-[0.5px] border-border"
      onSubmit={async (event) => {
        event.preventDefault();
        const { max_output_tokens: _previous, ...others } = initial?.capabilities ?? {};
        const ok = await run(
          () =>
            providersApi.saveModel(form.model_id.trim(), {
              provider_id: form.provider_id,
              remote_name: form.remote_name.trim() || null,
              capabilities: maxOutput === null ? others : { ...others, max_output_tokens: maxOutput },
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
      <FormRow label="Model ID" description="The name used inside Works and in roles.">
        <input aria-label="Model ID" className={inputClass} value={form.model_id} disabled={editing} onChange={(e) => set("model_id", e.target.value)} required placeholder="openai/gpt-oss-120b" />
      </FormRow>
      <FormRow label="Provider">
        <Combobox aria-label="Provider" value={form.provider_id} onValueChange={(value) => set("provider_id", value)} options={providers.map((provider) => ({ value: provider.id, label: provider.name }))} />
      </FormRow>
      <FormRow label="Name at the provider" description="Empty = same as the model ID.">
        <input aria-label="Name at the provider" className={inputClass} value={form.remote_name} onChange={(e) => set("remote_name", e.target.value)} />
      </FormRow>
      <FormRow label="Max output tokens" description="Empty = the provider default.">
        <input aria-label="Max output tokens" className={inputClass} value={form.max_output} onChange={(e) => set("max_output", e.target.value)} inputMode="numeric" pattern="[0-9]*" />
      </FormRow>
      <>
        <FormRow label="USD / M input tokens">
          <input aria-label="USD / M input tokens" className={inputClass} value={form.input} onChange={(e) => set("input", e.target.value)} inputMode="decimal" />
        </FormRow>
        <FormRow label="USD / M output tokens">
          <input aria-label="USD / M output tokens" className={inputClass} value={form.output} onChange={(e) => set("output", e.target.value)} inputMode="decimal" />
        </FormRow>
      </>
      <div className="flex justify-end gap-2 border-t-[0.5px] border-border px-3.5 py-[9px]">
        <Button size="sm" type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" type="submit" variant="secondary" disabled={busy || invalid}>
          {editing ? "Save changes" : "Add model"}
        </Button>
      </div>
    </form>
  );
}

function ModelCard({ model, providerName, onEdit }: { model: ModelEntry; providerName: string; onEdit: () => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  // Hanya `vision` yang dibaca backend (provider_router: `vision: false` menolak gambar); chip lain tidak ditampilkan (keputusan pemilik 2026-11-10).
  const vision = model.capabilities.vision !== false;
  const maxOutput = model.capabilities.max_output_tokens;
  return (
    <PaneCard
      title={model.model_id}
      note={providerName}
      actions={
        <>
          <Button size="sm" variant="secondary" onClick={onEdit}>
            Edit
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              if (!(await confirmAction(`"${model.model_id}" is also removed from roles.`, { title: "Delete model?", confirmLabel: "Delete", destructive: true }))) return;
              if (await run(() => providersApi.removeModel(model.model_id), "Model deleted")) {
                await queryClient.invalidateQueries({ queryKey: ["models"] });
                await queryClient.invalidateQueries({ queryKey: ["roles"] });
              }
            }}
          >
            Delete
          </Button>
        </>
      }
    >
      <p className="border-t-[0.5px] border-border px-3.5 pt-[9px] pb-2 text-footnote text-muted-foreground">
        What this model can do.
        {model.remote_name !== model.model_id ? ` · ${model.remote_name}` : ""}
        {model.input_usd_per_mtok !== null || model.output_usd_per_mtok !== null ? ` · $${model.input_usd_per_mtok ?? "?"} / $${model.output_usd_per_mtok ?? "?"} per M tokens` : ""}{" "}
        {model.cost_label ? <CostBadge model={model.model_id} entries={[model]} onSetPrice={() => onEdit()} /> : null}
      </p>
      <div role="group" aria-label="Capabilities">
        <Row label="Vision" htmlFor={`vision-${model.model_id}`}>
          <Switch
            id={`vision-${model.model_id}`}
            checked={vision}
            disabled={busy}
            onCheckedChange={async () => {
              const saved = await run(
                () =>
                  providersApi.saveModel(model.model_id, {
                    provider_id: model.provider_id,
                    remote_name: model.remote_name,
                    capabilities: { ...model.capabilities, vision: !vision },
                    input_usd_per_mtok: model.input_usd_per_mtok,
                    output_usd_per_mtok: model.output_usd_per_mtok,
                  }),
                "Model updated",
              );
              if (saved) await queryClient.invalidateQueries({ queryKey: ["models"] });
            }}
          />
        </Row>
        {typeof maxOutput === "number" ? <PaneRow label="Max output">{maxOutput}</PaneRow> : null}
      </div>
    </PaneCard>
  );
}

type Editing = ModelEntry | "new" | null;

function ModelsCards({ editing, setEditing }: { editing: Editing; setEditing: (value: Editing) => void }) {
  const providers = useQuery({ queryKey: ["providers"], queryFn: providersApi.list });
  const query = useQuery({ queryKey: ["models"], queryFn: providersApi.models });

  return (
    <QueryState query={query}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-footnote text-muted-foreground">Gemini models that are not listed here still work through the built-in Gemini provider.</p>
        <Button size="sm" variant="secondary" disabled={!providers.data?.length} onClick={() => setEditing("new")}>
          Add model
        </Button>
      </div>
      {editing && providers.data ? (
        <div>
          <ModelForm key={editing === "new" ? "new" : editing.model_id} providers={providers.data} initial={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />
        </div>
      ) : null}
      {query.data && query.data.length > 0 ? (
        query.data.map((model) => <ModelCard key={model.model_id} model={model} providerName={providers.data?.find((p) => p.id === model.provider_id)?.name ?? model.provider_id} onEdit={() => setEditing(model)} />)
      ) : (
        <EmptyState icon={Cpu}>No models registered yet.</EmptyState>
      )}
    </QueryState>
  );
}

/** Baris Roles sesuai mockup: Chat, satu baris gabungan untuk `light` (judul, tugas ringan, risk check Auto), lalu role lain yang ada di pane sebelumnya. */
const ROLE_ROWS: Array<{ role: string; label: string; hint?: string }> = [
  { role: "agent_step", label: "Chat", hint: "Main chat and tool steps" },
  { role: "light", label: "Fast tasks, titles and risk check", hint: "Cheap, fast tasks, titles and the Auto mode risk check" },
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
              <IconButton size="sm" label={`Remove ${model}`} disabled={busy} onClick={() => void save(order.filter((item) => item !== model))}>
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
            <IconButton size="sm" label={`More actions for ${role}`}>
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
        <Button size="sm" variant="secondary" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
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
    <PaneCard title="Roles" note="which model does what">
      <QueryState query={query}>
        <ul>
          {rows.map((row) => (
            <RoleRow key={row.role} {...row} models={roles[row.role] ?? []} registered={registered} entries={models.data ?? null} onSetPrice={onSetPrice} />
          ))}
        </ul>
        <p className="border-t-[0.5px] border-border px-3.5 py-2 text-footnote text-muted-foreground">The first model is used; the next ones are fallbacks when it fails or its daily limit is reached. Roles without a model use the built-in defaults. Changes are saved as you go.</p>
      </QueryState>
    </PaneCard>
  );
}

export function ProvidersSection() {
  const [editing, setEditing] = useState<Editing>(null);
  return (
    <div className="flex flex-col gap-3">
      <ProvidersCard />
      <ModelsCards editing={editing} setEditing={setEditing} />
      <RolesCard onSetPrice={setEditing} />
    </div>
  );
}
