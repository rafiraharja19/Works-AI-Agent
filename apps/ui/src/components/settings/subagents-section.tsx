import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { providersApi, subagentsApi, type SubagentProfile, type SubagentSettings, type SubagentTool, type ToolWarning } from "@/lib/settings-api";
import { skillsApi, type Skill } from "@/lib/knowledge-api";
import { PROFILE_ID_RE, importPayload, parseProfileFile, planImport, type ImportPlanItem } from "@/lib/profile-import";
import { Badge, Card, Checkbox, Field, QueryState, inputClass, textareaClass, useAction } from "@/components/kit";
import { Bot } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { confirmAction } from "@/lib/confirm";
import { PromptDialog } from "@/components/ui/prompt-dialog";
import { ProactiveCard } from "@/components/settings/proactive-card";
import { WebhooksCard } from "@/components/settings/webhooks-card";
import { NativeSelect } from "@/components/ui/unstyled";

function toInt(text: string): number {
  return Number.parseInt(text, 10);
}

function SettingsCard({ settings, profiles }: { settings: SubagentSettings; profiles: SubagentProfile[] }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [form, setForm] = useState({
    enabled: settings.enabled,
    max_parallel: String(settings.max_parallel),
    max_per_task: String(settings.max_per_task),
    max_items_per_call: String(settings.max_items_per_call),
    default_profile: settings.default_profile,
    max_tokens_per_subagent: String(settings.max_tokens_per_subagent),
    max_tokens_per_task: String(settings.max_tokens_per_task),
    skill_char_budget: String(settings.skill_char_budget),
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const numbers = [form.max_parallel, form.max_per_task, form.max_items_per_call, form.max_tokens_per_subagent, form.max_tokens_per_task, form.skill_char_budget].map(toInt);
  const invalid = numbers.some((n) => !Number.isInteger(n) || n < 0);

  return (
    <Card title="Subagents" description="Helpers the main agent can delegate sub-tasks to. They never get more permissions than the main agent, and risky actions come back to you for approval.">
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const ok = await run(
            () =>
              subagentsApi.saveSettings({
                enabled: form.enabled,
                max_parallel: toInt(form.max_parallel),
                max_per_task: toInt(form.max_per_task),
                max_items_per_call: toInt(form.max_items_per_call),
                default_profile: form.default_profile,
                max_tokens_per_subagent: toInt(form.max_tokens_per_subagent),
                max_tokens_per_task: toInt(form.max_tokens_per_task),
                skill_char_budget: toInt(form.skill_char_budget),
              }),
            "Subagent settings saved",
          );
          if (ok) await queryClient.invalidateQueries({ queryKey: ["subagent-settings"] });
        }}
      >
        <div className="sm:col-span-2">
          <Checkbox checked={form.enabled} onChange={(value) => set("enabled", value)} label="Allow the agent to use subagents" />
        </div>
        <Field label="Run in parallel (max)" hint="How many subagents work at the same time (1–5).">
          <input className={inputClass} value={form.max_parallel} onChange={(e) => set("max_parallel", e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Per task (max)" hint="Total subagents one task may start.">
          <input className={inputClass} value={form.max_per_task} onChange={(e) => set("max_per_task", e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Items per call (max)">
          <input className={inputClass} value={form.max_items_per_call} onChange={(e) => set("max_items_per_call", e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Default profile">
          <NativeSelect className={inputClass} value={form.default_profile} onChange={(e) => set("default_profile", e.target.value)}>
            {profiles.filter((profile) => profile.enabled || profile.id === form.default_profile).map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Token limit per subagent" hint="0 = no limit. Counted from the tokens the provider reports.">
          <input className={inputClass} value={form.max_tokens_per_subagent} onChange={(e) => set("max_tokens_per_subagent", e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Token limit for all subagents in one task" hint="0 = no limit.">
          <input className={inputClass} value={form.max_tokens_per_task} onChange={(e) => set("max_tokens_per_task", e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Skill budget (characters)" hint="0 = no limit. Caps the skill text loaded into one subagent; about 4 characters per token. Skills cut by the cap end with a marker.">
          <input className={inputClass} value={form.skill_char_budget} onChange={(e) => set("skill_char_budget", e.target.value)} inputMode="numeric" />
        </Field>
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" variant="secondary" disabled={busy || invalid}>
            Save settings
          </Button>
        </div>
      </form>
    </Card>
  );
}

const EMPTY_PROFILE = { id: "", name: "", description: "", instruction: "", model: "", tools: [] as string[], skills: [] as string[], max_seconds: "120", max_steps: "6", max_result_chars: "2000" };

/** Skill yang bisa dimuat ke subagen: aktif dan tidak berubah dari yang disetujui. Skill terpilih yang sudah tidak ada tetap tampil agar bisa dilepas. */
function SkillPicker({ selected, skills, onChange }: { selected: string[]; skills: Skill[]; onChange: (next: string[]) => void }) {
  const usable = skills.filter((skill) => skill.enabled && !skill.tampered).sort((a, b) => a.name.localeCompare(b.name));
  const missing = selected.filter((name) => !usable.some((skill) => skill.name === name));
  const toggle = (name: string, checked: boolean) => onChange(checked ? [...selected, name] : selected.filter((item) => item !== name));
  return (
    <fieldset className="sm:col-span-2">
      <legend className="text-body font-semibold">Skills</legend>
      <p className="text-footnote text-muted-foreground">Loaded into the subagent's instructions. Skills add knowledge, never permissions.</p>
      {usable.length === 0 && missing.length === 0 ? <p className="mt-1 text-body text-muted-foreground">No skills installed yet.</p> : null}
      <div className="mt-1 grid max-h-64 gap-x-4 overflow-y-auto sm:grid-cols-2">
        {usable.map((skill) => (
          <Checkbox
            key={skill.name}
            checked={selected.includes(skill.name)}
            onChange={(checked) => toggle(skill.name, checked)}
            label={
              <span>
                <span className="font-mono">{skill.name}</span>
                <span className="block text-footnote text-muted-foreground">{skill.description}</span>
              </span>
            }
          />
        ))}
        {missing.map((name) => (
          <Checkbox key={name} checked onChange={(checked) => toggle(name, checked)} label={<span><span className="font-mono">{name}</span> <Badge tone="warn">not available</Badge></span>} />
        ))}
      </div>
    </fieldset>
  );
}

function ProfileForm({ initial, tools, skills, models, onDone, suggestion }: { initial?: SubagentProfile; tools: SubagentTool[]; skills: Skill[]; models: string[]; onDone: () => void; suggestion?: { proposalId: string } }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const editing = Boolean(initial) && !suggestion; // "Edit then create": diisi dari usulan tetapi tetap membuat profil baru (selalu mati)
  const [form, setForm] = useState(
    initial
      ? { id: initial.id, name: initial.name, description: initial.description, instruction: initial.instruction, model: initial.model ?? "", tools: initial.tools, skills: initial.skills, max_seconds: String(initial.max_seconds), max_steps: String(initial.max_steps), max_result_chars: String(initial.max_result_chars) }
      : EMPTY_PROFILE,
  );
  const [warnings, setWarnings] = useState<ToolWarning[]>(initial?.warnings ?? []);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const toolKey = form.tools.join(",");

  useEffect(() => {
    let alive = true;
    subagentsApi
      .warnings(toolKey ? toolKey.split(",") : [])
      .then((next) => alive && setWarnings(next))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [toolKey]);

  const numbers = [form.max_seconds, form.max_steps, form.max_result_chars].map(toInt);
  const invalid = numbers.some((n) => !Number.isInteger(n) || n < 1) || !form.name.trim() || !form.instruction.trim() || (!editing && !PROFILE_ID_RE.test(form.id));
  const selectable = tools.filter((tool) => tool.selectable);
  const locked = tools.filter((tool) => !tool.selectable);

  return (
    <form
      className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const input = {
          name: form.name.trim(),
          description: form.description.trim(),
          instruction: form.instruction.trim(),
          model: form.model || null,
          tools: form.tools,
          skills: form.skills,
          max_seconds: numbers[0],
          max_steps: numbers[1],
          max_result_chars: numbers[2],
        };
        const action = suggestion
          ? () => subagentsApi.createFromProposal(suggestion.proposalId, { id: form.id.trim(), ...input, model: input.model ?? undefined })
          : () => (editing ? subagentsApi.update(form.id, input) : subagentsApi.create(form.id.trim(), input));
        const ok = await run(action, suggestion ? "Profile created and turned off" : editing ? "Profile saved" : "Profile created");
        if (ok) {
          await Promise.all([queryClient.invalidateQueries({ queryKey: ["subagent-profiles"] }), queryClient.invalidateQueries({ queryKey: ["subagent-proposals"] }), queryClient.invalidateQueries({ queryKey: ["inbox"] })]);
          onDone();
        }
      }}
    >
      <Field label="ID" hint="Lowercase letters, digits and -.">
        <input className={inputClass} value={form.id} disabled={editing} onChange={(e) => set("id", e.target.value.toLowerCase())} required />
      </Field>
      <Field label="Name">
        <input className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={80} />
      </Field>
      <Field className="sm:col-span-2" label="Description">
        <input className={inputClass} value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={300} />
      </Field>
      <Field className="sm:col-span-2" label="Instruction" hint="What this helper is and how it should report back.">
        <textarea className={textareaClass} value={form.instruction} onChange={(e) => set("instruction", e.target.value)} required maxLength={4000} />
      </Field>
      <Field label="Model" hint="Default = the “subagent” role, then “light”.">
        <NativeSelect className={inputClass} value={form.model} onChange={(e) => set("model", e.target.value)}>
          <option value="">Default</option>
          {models.map((model) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Seconds">
          <input className={inputClass} value={form.max_seconds} onChange={(e) => set("max_seconds", e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Steps">
          <input className={inputClass} value={form.max_steps} onChange={(e) => set("max_steps", e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Result chars">
          <input className={inputClass} value={form.max_result_chars} onChange={(e) => set("max_result_chars", e.target.value)} inputMode="numeric" />
        </Field>
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="text-body font-semibold">Tools</legend>
        <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
          {selectable.map((tool) => (
            <Checkbox
              key={tool.name}
              checked={form.tools.includes(tool.name)}
              onChange={(checked) => set("tools", checked ? [...form.tools, tool.name] : form.tools.filter((name) => name !== tool.name))}
              label={
                <span>
                  <span className="font-mono">{tool.name}</span> {tool.approval ? <Badge tone="warn">needs approval</Badge> : null}
                  <span className="block text-footnote text-muted-foreground">{tool.description}</span>
                </span>
              }
            />
          ))}
        </div>
        {locked.length > 0 ? (
          <p className="mt-2 text-footnote text-muted-foreground">
            Not available to subagents: {locked.map((tool) => tool.name).join(", ")}.
          </p>
        ) : null}
        {warnings.map((warning) => (
          <p key={warning.code} role="alert" className="mt-2 rounded-md border border-warning/40 bg-warning-bg p-2 text-body text-warning">
            ⚠ {warning.message}
          </p>
        ))}
      </fieldset>
      <SkillPicker selected={form.skills} skills={skills} onChange={(next) => set("skills", next)} />
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="secondary" disabled={busy || invalid}>
          {editing ? "Save profile" : suggestion ? "Create turned-off profile" : "Create profile"}
        </Button>
      </div>
    </form>
  );
}

/** Usulan profil dari asisten (20.3 tahap C). Isi usulan adalah teks buatan model: tampil sebagai teks polos. Create/Edit hanya dari klik pemilik; profil selalu mulai mati. */
function SuggestionsCard() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const query = useQuery({ queryKey: ["subagent-proposals"], queryFn: subagentsApi.proposals });
  const toolsQuery = useQuery({ queryKey: ["subagent-tools"], queryFn: subagentsApi.tools });
  const skillsQuery = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list });
  const modelsQuery = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  const [editing, setEditing] = useState<string | null>(null);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["subagent-proposals"] }), queryClient.invalidateQueries({ queryKey: ["subagent-profiles"] }), queryClient.invalidateQueries({ queryKey: ["inbox"] })]);
  const proposals = query.data?.proposals ?? [];

  return (
    <Card
      title="Suggested profiles"
      description={`The assistant can suggest a profile when it notices a repeated task (at most ${query.data?.max_open ?? 3} at a time). Nothing is created until you decide, and a profile you create starts turned off.`}
      actions={
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if ((await confirmAction("Profiles you dismissed can be suggested again.", { title: "Forget dismissed suggestions?", confirmLabel: "Forget" })) && (await run(() => subagentsApi.resetDismissed(), "Dismissed suggestions forgotten"))) await refresh();
          }}
        >
          Forget dismissed
        </Button>
      }
    >
      {proposals.length === 0 ? <EmptyState icon={Bot}>No suggestions right now.</EmptyState> : null}
      <ul className="divide-y divide-border">
        {proposals.map((proposal) => (
          <li key={proposal.id} className="py-3 first:pt-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{proposal.fields.name}</span>
              <span className="font-mono text-footnote text-muted-foreground">{proposal.profile_id}</span>
              {proposal.similar_to ? <Badge tone="warn">Similar to {proposal.similar_to}</Badge> : null}
            </div>
            <p className="mt-1 text-body">{proposal.reason}</p>
            {proposal.fields.description ? <p className="mt-1 text-body text-muted-foreground">{proposal.fields.description}</p> : null}
            <p className="mt-1 break-words font-mono text-footnote text-muted-foreground">{(proposal.fields.tools ?? []).join(", ") || "no tools"}</p>
            {proposal.fields.skills?.length ? <p className="mt-1 break-words text-footnote text-muted-foreground">Skills: {proposal.fields.skills.join(", ")}</p> : null}
            {proposal.warnings?.map((warning) => (
              <p key={warning.code} role="alert" className="mt-1 text-body text-warning-text">
                ⚠ {warning.message}
              </p>
            ))}
            {proposal.availability_warnings?.map((warning) => (
              <p key={`${warning.code}-${warning.message}`} role="alert" className="mt-1 text-body text-warning-text">
                ⚠ {warning.message}
              </p>
            ))}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={busy} onClick={async () => { if (await run(() => subagentsApi.createFromProposal(proposal.id, {}), "Profile created and turned off")) await refresh(); }}>
                Create
              </Button>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => setEditing(editing === proposal.id ? null : proposal.id)}>
                Edit then create
              </Button>
              <Button size="sm" variant="secondary" disabled={busy} onClick={async () => { if (await run(() => subagentsApi.dismissProposal(proposal.id), "Suggestion dismissed")) await refresh(); }}>
                Dismiss
              </Button>
            </div>
            {editing === proposal.id && toolsQuery.data ? (
              <ProfileForm
                key={proposal.id}
                suggestion={{ proposalId: proposal.id }}
                initial={{
                  id: proposal.profile_id,
                  name: proposal.fields.name,
                  description: proposal.fields.description ?? "",
                  instruction: proposal.fields.instruction,
                  model: null,
                  tools: proposal.fields.tools ?? [],
                  skills: proposal.fields.skills ?? [],
                  max_seconds: proposal.fields.max_seconds ?? 120,
                  max_steps: proposal.fields.max_steps ?? 6,
                  max_result_chars: proposal.fields.max_result_chars ?? 2000,
                  builtin: false,
                  enabled: false,
                }}
                tools={toolsQuery.data}
                skills={skillsQuery.data ?? []}
                models={modelsQuery.data?.map((model) => model.model_id) ?? []}
                onDone={() => setEditing(null)}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Pratinjau impor: apa yang dibuat/diperbarui dan apa yang dilewati. Tidak pernah menghapus profil. */
function ImportPreview({ plan, errors, onCancel, onDone }: { plan: ImportPlanItem[]; errors: string[]; onCancel: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const updates = plan.filter((item) => item.action === "update");
  return (
    <div className="mt-3 rounded-lg border border-border p-3" role="region" aria-label="Import preview">
      <p className="text-body font-semibold">Import preview</p>
      {errors.map((error) => (
        <p key={error} role="alert" className="mt-1 text-body text-destructive-text">
          {error}
        </p>
      ))}
      <ul className="mt-2 divide-y divide-border">
        {plan.map((item) => (
          <li key={item.profile.id} className="py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{item.profile.name}</span>
              <span className="font-mono text-footnote text-muted-foreground">{item.profile.id}</span>
              <Badge tone={item.action === "create" ? "good" : "warn"}>{item.action === "create" ? "New" : "Replaces existing"}</Badge>
              {item.action === "create" && item.profile.enabled !== true ? <Badge>Starts turned off</Badge> : null}
            </div>
            {item.unknownTools.length ? <p className="mt-1 text-body text-warning-text">Skipped tools (not available here): {item.unknownTools.join(", ")}</p> : null}
            {item.unknownSkills.length ? <p className="mt-1 text-body text-warning-text">Skills not installed: {item.unknownSkills.join(", ")}</p> : null}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy || plan.length === 0}
          onClick={async () => {
            if (updates.length && !(await confirmAction(`${updates.map((item) => item.profile.name).join(", ")} will be replaced with the versions in the file.`, { title: "Replace existing profiles?", confirmLabel: "Replace" }))) return;
            const ok = await run(async () => {
              for (const item of plan) {
                const input = importPayload(item);
                await (item.action === "create" ? subagentsApi.create(item.profile.id, input) : subagentsApi.update(item.profile.id, input));
              }
            }, `${plan.length} ${plan.length === 1 ? "profile" : "profiles"} imported`);
            if (ok) onDone();
          }}
        >
          Import {plan.length} {plan.length === 1 ? "profile" : "profiles"}
        </Button>
      </div>
    </div>
  );
}

function ProfilesCard({ profiles, defaultProfile }: { profiles: SubagentProfile[]; defaultProfile?: string }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const toolsQuery = useQuery({ queryKey: ["subagent-tools"], queryFn: subagentsApi.tools });
  const skillsQuery = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list });
  const modelsQuery = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  const [editing, setEditing] = useState<SubagentProfile | "new" | null>(null);
  const [duplicating, setDuplicating] = useState<SubagentProfile | null>(null);
  const [importing, setImporting] = useState<{ plan: ImportPlanItem[]; errors: string[] } | null>(null);
  const [filter, setFilter] = useState<"all" | "active">("all");
  const fileInput = useRef<HTMLInputElement>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["subagent-profiles"] });
  const activeCount = profiles.filter((profile) => profile.enabled).length;
  const shown = filter === "active" ? profiles.filter((profile) => profile.enabled) : profiles;

  async function onFile(file: File | undefined) {
    if (!file) return;
    const parsed = parseProfileFile(await file.text());
    const tools = toolsQuery.data ?? (await subagentsApi.tools());
    const skills = skillsQuery.data ?? (await skillsApi.list());
    setImporting({ plan: planImport(parsed.profiles, profiles, tools, skills.filter((skill) => skill.enabled && !skill.tampered).map((skill) => skill.name)), errors: parsed.errors });
  }

  return (
    <Card
      title="Subagent profiles"
      description={`Each profile picks the tools and skills a helper may use. Turned-off profiles are not offered to the assistant. ${activeCount} of ${profiles.length} active.`}
      actions={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              if ((await confirmAction("Your changes to the built-in profiles are lost; your own profiles stay.", { title: "Restore built-in profiles?", confirmLabel: "Restore", destructive: true })) && (await run(() => subagentsApi.resetDefaults(), "Built-in profiles restored"))) await refresh();
            }}
          >
            Restore defaults
          </Button>
          <Button size="sm" variant="secondary" onClick={() => fileInput.current?.click()}>
            Import profiles…
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Profile file"
            data-testid="profile-file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void onFile(file);
            }}
          />
          <Button size="sm" onClick={() => setEditing("new")}>New profile</Button>
        </div>
      }
    >
      {importing ? (
        <ImportPreview
          plan={importing.plan}
          errors={importing.errors}
          onCancel={() => setImporting(null)}
          onDone={async () => {
            setImporting(null);
            await refresh();
          }}
        />
      ) : null}
      {profiles.length > 0 ? (
        <div className="mb-3 flex items-center gap-2" role="group" aria-label="Show profiles">
          <Button size="sm" variant="secondary" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
            All
          </Button>
          <Button size="sm" variant="secondary" aria-pressed={filter === "active"} onClick={() => setFilter("active")}>
            Active
          </Button>
        </div>
      ) : null}
      {profiles.length === 0 ? <EmptyState icon={Bot}>No profiles.</EmptyState> : null}
      {profiles.length > 0 && shown.length === 0 ? <EmptyState icon={Bot}>No active profiles. Turn one on to offer it to the assistant.</EmptyState> : null}
      <ul className="divide-y divide-border">
        {shown.map((profile) => (
          <li key={profile.id} className={`py-3 first:pt-0 ${profile.enabled ? "" : "opacity-70"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{profile.name}</span>
              <span className="font-mono text-footnote text-muted-foreground">{profile.id}</span>
              {profile.builtin ? <Badge>Built-in</Badge> : null}
              {profile.enabled ? null : <Badge>Off</Badge>}
              {profile.id === defaultProfile ? <Badge tone="good">Default</Badge> : null}
              <span className="ml-auto">
                <Checkbox
                  checked={profile.enabled}
                  disabled={busy || profile.id === defaultProfile}
                  onChange={async (value) => {
                    if (await run(() => subagentsApi.update(profile.id, { enabled: value }), value ? "Profile turned on" : "Profile turned off")) await refresh();
                  }}
                  label={
                    <>
                      <span className="sr-only">{profile.name}: </span>Turned on
                    </>
                  }
                />
              </span>
              {profile.warnings?.length ? <Badge tone="warn">⚠ risky tool mix</Badge> : null}
            </div>
            <p className="mt-1 text-body text-muted-foreground">{profile.description}</p>
            {profile.availability_warnings?.map((warning) => (
              <p key={`${warning.code}-${warning.message}`} role="alert" className="mt-1 text-body text-warning-text">
                ⚠ {warning.message}
              </p>
            ))}
            <p className="mt-1 break-words font-mono text-footnote text-muted-foreground">{profile.tools.join(", ") || "no tools"}</p>
            {profile.skills.length ? <p className="mt-1 break-words text-footnote text-muted-foreground">Skills: {profile.skills.join(", ")}</p> : null}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setEditing(profile)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => setDuplicating(profile)}
              >
                Duplicate
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={async () => {
                  if ((await confirmAction(`"${profile.name}" is deleted.`, { title: "Delete profile?", confirmLabel: "Delete", destructive: true })) && (await run(() => subagentsApi.remove(profile.id), "Profile deleted"))) await refresh();
                }}
              >
                Delete
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {editing && toolsQuery.data ? (
        <ProfileForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing} tools={toolsQuery.data} skills={skillsQuery.data ?? []} models={modelsQuery.data?.map((model) => model.model_id) ?? []} onDone={() => setEditing(null)} />
      ) : null}
      <PromptDialog
        open={duplicating !== null}
        title="Duplicate profile"
        label="ID for the copy (lowercase letters, digits and -)"
        initialValue={duplicating ? `${duplicating.id}-copy` : ""}
        confirmLabel="Duplicate"
        onCancel={() => setDuplicating(null)}
        onSubmit={async (newId) => {
          const source = duplicating;
          setDuplicating(null);
          if (source && (await run(() => subagentsApi.duplicate(source.id, newId), "Profile duplicated"))) await refresh();
        }}
      />
    </Card>
  );
}

export function SubagentsSection() {
  const settings = useQuery({ queryKey: ["subagent-settings"], queryFn: subagentsApi.settings });
  const profiles = useQuery({ queryKey: ["subagent-profiles"], queryFn: subagentsApi.profiles });
  return (
    <div className="flex flex-col gap-4">
      <QueryState query={settings}>{settings.data && profiles.data ? <SettingsCard key={JSON.stringify(settings.data)} settings={settings.data} profiles={profiles.data} /> : null}</QueryState>
      <SuggestionsCard />
      <QueryState query={profiles}>{profiles.data ? <ProfilesCard profiles={profiles.data} defaultProfile={settings.data?.default_profile} /> : null}</QueryState>
      <ProactiveCard />
      <WebhooksCard />
    </div>
  );
}
