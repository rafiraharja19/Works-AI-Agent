import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, X, Cpu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { providersApi, type KeyStrategy, type ModelEntry, type Provider, type ProviderKind } from "@/lib/settings-api";
import { Badge, Card, Field, QueryState, inputClass, textareaClass, useAction } from "@/components/kit";
import { EmptyState } from "@/components/ui/empty-state";
import { confirmAction } from "@/lib/confirm";
import { COST_TEXT, costOf, orderByCost } from "@/lib/model-cost";
import { Combobox, Select } from "@/components/ui/select";
import { SwitchRow } from "@/components/ui/switch";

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
      className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2"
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
      <Field label="ID" hint="Lowercase letters, digits, - and _.">
        <input className={inputClass} value={form.id} disabled={editing} onChange={(e) => set("id", e.target.value.toLowerCase())} required pattern="[a-z][a-z0-9_-]{0,31}" placeholder="groq" />
      </Field>
      <Field label="Name">
        <input className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} required placeholder="Groq" />
      </Field>
      <Field label="Type">
        <Select
          aria-label="Type"
          value={form.kind}
          disabled={form.id === "gemini"}
          onValueChange={(value) => set("kind", value as ProviderKind)}
          options={KIND_OPTIONS}
        />
      </Field>
      <Field label="Base URL" hint={form.kind === "openai_compat" ? "Required, e.g. https://api.groq.com/openai/v1" : "Optional"}>
        <input className={inputClass} value={form.base_url} onChange={(e) => set("base_url", e.target.value)} required={form.kind === "openai_compat"} inputMode="url" placeholder="https://api.groq.com/openai/v1" />
      </Field>
      <Field label="Key reference" hint="env:NAME reads the saved key (or .env); secret:name reads only the saved key. See the API keys tab.">
        <input className={inputClass} value={form.api_key_ref} onChange={(e) => set("api_key_ref", e.target.value)} placeholder="env:GROQ_API_KEY" />
      </Field>
      <Field label="Extra keys (rotation)" hint="Optional, one reference per line (up to 7). Calls take turns between keys. A key that hits its rate limit rests for a while; a key that is rejected (401 or 402) is turned off until you fix it." className="sm:col-span-2">
        <textarea className={textareaClass} rows={3} value={form.extra_keys} onChange={(e) => set("extra_keys", e.target.value)} spellCheck={false} placeholder={"env:GROQ_API_KEY_2\nsecret:groq_key_3"} />
      </Field>
      <Field label="Key order" hint="Take turns spreads calls over all keys. Main key first uses the first key until it rests or is turned off, then falls back to the next, and returns once the first is ready again.">
        <Select
          aria-label="Key order"
          value={form.key_strategy}
          onValueChange={(value) => set("key_strategy", value as KeyStrategy)}
          options={[
            { value: "round_robin", label: "Take turns", description: "Use each key in order" },
            { value: "priority", label: "Main key first", description: "Fall back to the next key only when needed" },
          ]}
        />
      </Field>
      <Field label="Daily request limit" hint="Empty = unlimited.">
        <input className={inputClass} value={form.daily_request_limit} onChange={(e) => set("daily_request_limit", e.target.value)} inputMode="numeric" pattern="[0-9]*" />
      </Field>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <SwitchRow checked={form.enabled} onCheckedChange={(value) => set("enabled", value)} label="Enabled" />
        <span className="flex-1" />
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="secondary" disabled={busy || Number.isNaN(limit)}>
          {editing ? "Save changes" : "Add provider"}
        </Button>
      </div>
    </form>
  );
}

function ProvidersCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["providers"], queryFn: providersApi.list });
  const { busy, run } = useAction();
  const [editing, setEditing] = useState<Provider | "new" | null>(null);

  return (
    <Card
      title="Providers"
      description="Where model calls are sent. Keys are never stored here, only a reference to an API key."
      actions={<Button size="sm" onClick={() => setEditing("new")}>Add provider</Button>}
    >
      <QueryState query={query}>
        <ul className="divide-y divide-border">
          {query.data?.map((provider) => (
            <li key={provider.id} className="flex flex-wrap items-center gap-2 py-3 first:pt-0">
              <div className="min-w-0 flex-1 basis-48">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{provider.name}</span>
                  <span className="font-mono text-footnote text-muted-foreground">{provider.id}</span>
                  {provider.builtin ? <Badge>Built-in</Badge> : null}
                  <Badge tone={provider.enabled ? "good" : "neutral"}>{provider.enabled ? "On" : "Off"}</Badge>
                  <Badge tone={provider.has_key ? "good" : "warn"}>{provider.has_key ? "Key found" : "No key"}</Badge>
                </div>
                <p className="mt-1 text-footnote text-muted-foreground">
                  {KIND_LABEL[provider.kind]}
                  {provider.base_url ? ` · ${provider.base_url}` : ""} · today {provider.usage_today.requests}
                  {provider.daily_request_limit ? ` / ${provider.daily_request_limit}` : ""} requests
                </p>
                {provider.keys.length > 1 ? (
                  <ul className="mt-2 space-y-1" aria-label={`Keys of ${provider.name}`}>
                    {provider.keys.map((key) => (
                      <li key={key.ref} className="flex flex-wrap items-center gap-2 text-footnote">
                        <span className="font-mono text-muted-foreground">{key.ref}</span>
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
                Edit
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
            </li>
          ))}
        </ul>
        {editing ? <ProviderForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} /> : null}
      </QueryState>
    </Card>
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
    capabilities: JSON.stringify(initial?.capabilities ?? {}, null, 2),
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  let capabilities: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(form.capabilities || "{}");
    capabilities = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    capabilities = null;
  }
  const input = toNumberOrNull(form.input);
  const output = toNumberOrNull(form.output);
  const invalid = capabilities === null || Number.isNaN(input) || Number.isNaN(output);

  return (
    <form
      className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (capabilities === null) return;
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
      <Field label="Model ID" hint="The name used inside Works and in roles.">
        <input className={inputClass} value={form.model_id} disabled={editing} onChange={(e) => set("model_id", e.target.value)} required placeholder="openai/gpt-oss-120b" />
      </Field>
      <Field label="Provider">
        <Combobox aria-label="Provider" value={form.provider_id} onValueChange={(value) => set("provider_id", value)} options={providers.map((provider) => ({ value: provider.id, label: provider.name }))} />
      </Field>
      <Field label="Name at the provider" hint="Empty = same as the model ID.">
        <input className={inputClass} value={form.remote_name} onChange={(e) => set("remote_name", e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="USD / M input tokens">
          <input className={inputClass} value={form.input} onChange={(e) => set("input", e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="USD / M output tokens">
          <input className={inputClass} value={form.output} onChange={(e) => set("output", e.target.value)} inputMode="decimal" />
        </Field>
      </div>
      <Field className="sm:col-span-2" label="Capabilities (JSON)" hint={capabilities === null ? "Must be a JSON object." : 'Optional, e.g. {"tools": true, "vision": false}.'}>
        <textarea className={textareaClass} value={form.capabilities} onChange={(e) => set("capabilities", e.target.value)} spellCheck={false} aria-invalid={capabilities === null} />
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="secondary" disabled={busy || invalid}>
          {editing ? "Save changes" : "Add model"}
        </Button>
      </div>
    </form>
  );
}

function ModelsCard() {
  const queryClient = useQueryClient();
  const providers = useQuery({ queryKey: ["providers"], queryFn: providersApi.list });
  const query = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  const { busy, run } = useAction();
  const [editing, setEditing] = useState<ModelEntry | "new" | null>(null);

  return (
    <Card
      title="Models"
      description="Models you registered. Gemini models that are not listed here still work through the built-in Gemini provider."
      actions={
        <Button size="sm" variant="secondary" disabled={!providers.data?.length} onClick={() => setEditing("new")}>
          Add model
        </Button>
      }
    >
      <QueryState query={query}>
        {query.data && query.data.length > 0 ? (
          <ul className="divide-y divide-border">
            {query.data.map((model) => (
              <li key={model.model_id} className="flex flex-wrap items-center gap-2 py-3 first:pt-0">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="flex flex-wrap items-center gap-2 break-all font-semibold">
                    {model.model_id}
                    {model.cost_label ? <Badge tone={COST_TEXT[model.cost_label].tone}>{COST_TEXT[model.cost_label].label}</Badge> : null}
                  </p>
                  <p className="text-footnote text-muted-foreground">
                    {providers.data?.find((p) => p.id === model.provider_id)?.name ?? model.provider_id}
                    {model.remote_name !== model.model_id ? ` · ${model.remote_name}` : ""}
                    {model.input_usd_per_mtok !== null || model.output_usd_per_mtok !== null ? ` · $${model.input_usd_per_mtok ?? "?"} / $${model.output_usd_per_mtok ?? "?"} per M tokens` : ""}
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setEditing(model)}>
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
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Cpu}>No models registered yet.</EmptyState>
        )}
        {editing && providers.data ? <ModelForm key={editing === "new" ? "new" : editing.model_id} providers={providers.data} initial={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} /> : null}
      </QueryState>
    </Card>
  );
}

const ROLE_HINTS: Record<string, string> = {
  agent_step: "Main chat and tool steps",
  light: "Cheap, fast tasks (titles, summaries)",
  vision: "Understanding images",
  subagent: "Subagents",
};

function RoleEditor({ role, models, registered, entries }: { role: string; models: string[]; registered: string[]; entries: ModelEntry[] | null }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState(models);
  const [adding, setAdding] = useState("");
  const dirty = draft.join("|") !== models.join("|");
  const move = (index: number, delta: number) =>
    setDraft((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  return (
    <li className="py-3 first:pt-0">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-semibold">{role}</span>
        {ROLE_HINTS[role] ? <span className="text-footnote text-muted-foreground">{ROLE_HINTS[role]}</span> : null}
      </div>
      <ol className="mt-2 space-y-1">
        {draft.map((model, index) => (
          <li key={model} className="flex items-center gap-1 rounded-md bg-surface-2/60 px-2 py-1 text-body">
            <span className="w-5 text-footnote text-muted-foreground">{index === 0 ? "1st" : `${index + 1}`}</span>
            <span className="min-w-0 flex-1 break-all">{model}</span>
            {entries ? <Badge tone={COST_TEXT[costOf(model, entries)].tone}>{COST_TEXT[costOf(model, entries)].label}</Badge> : null}
            <Button type="button" size="icon" variant="plain" aria-label={`Move ${model} up`} disabled={index === 0} onClick={() => move(index, -1)}>
              <ArrowUp />
            </Button>
            <Button type="button" size="icon" variant="plain" aria-label={`Move ${model} down`} disabled={index === draft.length - 1} onClick={() => move(index, 1)}>
              <ArrowDown />
            </Button>
            <Button type="button" size="icon" variant="plain" aria-label={`Remove ${model}`} onClick={() => setDraft((current) => current.filter((item) => item !== model))}>
              <X />
            </Button>
          </li>
        ))}
        {draft.length === 0 ? <li className="text-body text-muted-foreground">No models: the built-in default is used.</li> : null}
      </ol>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-48">
          <Combobox
            aria-label={`Add a model to ${role}`}
            placeholder="Add a model…"
            value={adding}
            onValueChange={setAdding}
            options={registered.filter((model) => !draft.includes(model)).map((model) => ({ value: model, label: model }))}
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={!adding}
          onClick={() => {
            setDraft((current) => [...current, adding]);
            setAdding("");
          }}
        >
          Add
        </Button>
        <Button type="button" variant="secondary" disabled={!entries || draft.length < 2 || orderByCost(draft, entries).join("|") === draft.join("|")} title="Cheapest first. Nothing changes until you save." onClick={() => entries && setDraft((current) => orderByCost(current, entries))}>
          Order by cost
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy || !dirty}
          onClick={async () => {
            if (await run(() => providersApi.saveRole(role, draft), `Role "${role}" saved`)) await queryClient.invalidateQueries({ queryKey: ["roles"] });
          }}
        >
          Save order
        </Button>
      </div>
      <p className="mt-1 text-footnote text-muted-foreground">The first model is used; the next ones are fallbacks when it fails or its daily limit is reached.</p>
    </li>
  );
}

function RolesCard() {
  const models = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  const query = useQuery({ queryKey: ["roles"], queryFn: providersApi.roles });
  const registered = models.data?.map((model) => model.model_id) ?? [];
  const roles = query.data ?? {};
  const names = Array.from(new Set([...Object.keys(ROLE_HINTS), ...Object.keys(roles)]));

  return (
    <Card title="Roles" description="Which models handle each kind of work, in order of preference. Roles without models use the built-in defaults.">
      <QueryState query={query}>
        <ul className="divide-y divide-border">
          {names.map((role) => (
            <RoleEditor key={`${role}:${(roles[role] ?? []).join("|")}`} role={role} models={roles[role] ?? []} registered={registered} entries={models.data ?? null} />
          ))}
        </ul>
      </QueryState>
    </Card>
  );
}

export function ProvidersSection() {
  return (
    <div className="flex flex-col gap-4">
      <ProvidersCard />
      <ModelsCard />
      <RolesCard />
    </div>
  );
}
