import { Fragment, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { providersApi, subagentsApi, type SubagentProfile, type SubagentSettings, type SubagentTool, type ToolWarning } from "@/lib/settings-api";
import { skillsApi, type Skill } from "@/lib/knowledge-api";
import { PROFILE_ID_RE, importPayload, parseProfileFile, planImport, type ImportPlanItem } from "@/lib/profile-import";
import { Badge, Checkbox, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, PaneSwitch, PANE_SELECT, paneInput, paneNumber, paneTextarea } from "@/components/settings/pane-form";
import { Bot, MoreHorizontal, TriangleAlert } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SubagentAvatar } from "@/components/ui/subagent-avatar";
import { UnstyledButton } from "@/components/ui/unstyled";
import { SubagentIconPicker } from "@/components/settings/subagent-icon-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { confirmAction } from "@/lib/confirm";
import { PromptDialog } from "@/components/ui/prompt-dialog";
import { Combobox, Select } from "@/components/ui/select";
import { SwitchRow } from "@/components/ui/switch";
import { FilePickButton } from "@/components/ui/file-pick-button";
import { ToolList } from "@/components/ui/tool-list";
import { groupTools } from "@/lib/tool-groups";

function WarningText({ children }: { children: string }) {
  return (
    <span className="inline-flex items-start gap-1.5">
      <TriangleAlert className="icon-sm mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </span>
  );
}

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
  const [advanced, setAdvanced] = useState(false);

  const num = (label: string, key: keyof typeof form, description?: string) => (
    <Row label={label} description={description} htmlFor={`sub-${key}`}>
      <input id={`sub-${key}`} className={paneNumber} value={form[key] as string} onChange={(e) => set(key, e.target.value)} inputMode="numeric" />
    </Row>
  );

  return (
    <PaneCard title="Subagents">
      <PaneNote>Helpers the main agent can delegate sub-tasks to. They never get more permissions than the main agent, and risky actions come back to you for approval.</PaneNote>
      <form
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
        <PaneSwitch checked={form.enabled} onCheckedChange={(value) => set("enabled", value)} label="Allow the agent to use subagents" />
        {num("Run in parallel (max)", "max_parallel", "How many subagents work at the same time (1–5).")}
        <Row label="Default profile">
          <Select
            aria-label="Default profile"
            className={PANE_SELECT}
            selectorIcon
            value={form.default_profile}
            onValueChange={(value) => set("default_profile", value)}
            options={profiles.filter((profile) => profile.enabled || profile.id === form.default_profile).map((profile) => ({ value: profile.id, label: profile.name }))}
          />
        </Row>
        <PaneBlock className="pt-0">
          <Button size="sm" type="button" variant="secondary" aria-expanded={advanced} onClick={() => setAdvanced((open) => !open)}>
            Advanced limits
          </Button>
        </PaneBlock>
        {advanced ? (
          <>
            {num("Per task (max)", "max_per_task", "Total subagents one task may start.")}
            {num("Items per call (max)", "max_items_per_call")}
            {num("Token limit per subagent", "max_tokens_per_subagent", "0 = no limit. Counted from the tokens the provider reports.")}
            {num("Token limit for all subagents in one task", "max_tokens_per_task", "0 = no limit.")}
            {num("Skill budget (characters)", "skill_char_budget", "0 = no limit. Caps the skill text loaded into one subagent; about 4 characters per token. Skills cut by the cap end with a marker.")}
          </>
        ) : null}
        <PaneBlock className="flex justify-end">
          <Button size="sm" type="submit" variant="secondary" disabled={busy || invalid}>
            Save settings
          </Button>
        </PaneBlock>
      </form>
    </PaneCard>
  );
}

const EMPTY_PROFILE = { id: "", name: "", description: "", instruction: "", model: "", tools: [] as string[], skills: [] as string[], max_seconds: "120", max_steps: "6", max_result_chars: "2000", icon: "bot", tint: "neutral" };

/** Skill yang bisa dimuat ke subagen: aktif dan tidak berubah dari yang disetujui. Skill terpilih yang sudah tidak ada tetap tampil agar bisa dilepas. */
function SkillPicker({ selected, skills, onChange }: { selected: string[]; skills: Skill[]; onChange: (next: string[]) => void }) {
  const usable = skills.filter((skill) => skill.enabled && !skill.tampered).sort((a, b) => a.name.localeCompare(b.name));
  const missing = selected.filter((name) => !usable.some((skill) => skill.name === name));
  const toggle = (name: string, checked: boolean) => onChange(checked ? [...selected, name] : selected.filter((item) => item !== name));
  return (
    <PaneBlock>
    <fieldset>
      <legend className="text-callout font-medium">Skills</legend>
      <p className="text-footnote text-muted-foreground">Loaded into the subagent's instructions. Skills add knowledge, never permissions.</p>
      {usable.length === 0 && missing.length === 0 ? <p className="mt-1 text-callout text-muted-foreground">No skills installed yet.</p> : null}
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
    </PaneBlock>
  );
}

function ProfileForm({ initial, tools, skills, models, onDone, suggestion }: { initial?: SubagentProfile; tools: SubagentTool[]; skills: Skill[]; models: string[]; onDone: () => void; suggestion?: { proposalId: string } }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const editing = Boolean(initial) && !suggestion; // "Edit then create": diisi dari usulan tetapi tetap membuat profil baru (selalu mati)
  const [form, setForm] = useState(
    initial
      ? { id: initial.id, name: initial.name, description: initial.description, instruction: initial.instruction, model: initial.model ?? "", tools: initial.tools, skills: initial.skills, max_seconds: String(initial.max_seconds), max_steps: String(initial.max_steps), max_result_chars: String(initial.max_result_chars), icon: initial.icon ?? "bot", tint: initial.tint ?? "neutral" }
      : EMPTY_PROFILE,
  );
  const [pickingIcon, setPickingIcon] = useState(false);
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

  return (
    <form
      className="border-t-[0.5px] border-border"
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
        const identity = { icon: form.icon, tint: form.tint };
        const action = suggestion
          ? () => subagentsApi.createFromProposal(suggestion.proposalId, { id: form.id.trim(), ...input, model: input.model ?? undefined })
          : () => (editing ? subagentsApi.update(form.id, { ...input, ...identity }) : subagentsApi.create(form.id.trim(), { ...input, ...identity }));
        const ok = await run(action, suggestion ? "Profile created and turned off" : editing ? "Profile saved" : "Profile created");
        if (ok) {
          await Promise.all([queryClient.invalidateQueries({ queryKey: ["subagent-profiles"] }), queryClient.invalidateQueries({ queryKey: ["subagent-proposals"] }), queryClient.invalidateQueries({ queryKey: ["inbox"] })]);
          onDone();
        }
      }}
    >
      <FormRow label="ID" description="Lowercase letters, digits and -." htmlFor="profile-id">
        <input id="profile-id" className={paneInput} value={form.id} disabled={editing} onChange={(e) => set("id", e.target.value.toLowerCase())} required />
      </FormRow>
      <FormRow label="Name" htmlFor="profile-name">
        <input id="profile-name" className={paneInput} value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={80} />
      </FormRow>
      {suggestion ? null : (
        <Row label="Icon">
          <UnstyledButton
            type="button"
            aria-label="Change icon"
            onClick={() => setPickingIcon(true)}
            className="flex cursor-pointer items-center gap-2 rounded-lg border-hairline bg-surface py-[3px] pl-1 pr-2 text-footnote hover:bg-surface-2"
          >
            <SubagentAvatar name={form.name || "Preview"} icon={form.icon} tint={form.tint} className="size-[26px]" />
            Change…
          </UnstyledButton>
          <SubagentIconPicker
            open={pickingIcon}
            name={form.name}
            icon={form.icon}
            tint={form.tint}
            onCancel={() => setPickingIcon(false)}
            onDone={(icon, tint) => {
              setForm((current) => ({ ...current, icon, tint }));
              setPickingIcon(false);
            }}
          />
        </Row>
      )}
      <FormRow label="Description" htmlFor="profile-description">
        <input id="profile-description" className={paneInput} value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={300} />
      </FormRow>
      <FormRow label="Instruction" description="What this helper is and how it should report back." htmlFor="profile-instruction">
        <textarea id="profile-instruction" className={paneTextarea} value={form.instruction} onChange={(e) => set("instruction", e.target.value)} required maxLength={4000} />
      </FormRow>
      <Row label="Model" description="Default = the “subagent” role, then “light”.">
        <Combobox
          aria-label="Model"
          className={PANE_SELECT}
          selectorIcon
          value={form.model}
          onValueChange={(value) => set("model", value)}
          options={[{ value: "", label: "Default" }, ...models.map((model) => ({ value: model, label: model }))]}
        />
      </Row>
      <Row label="Seconds" htmlFor="profile-seconds">
        <input id="profile-seconds" className={paneNumber} value={form.max_seconds} onChange={(e) => set("max_seconds", e.target.value)} inputMode="numeric" />
      </Row>
      <Row label="Steps" htmlFor="profile-steps">
        <input id="profile-steps" className={paneNumber} value={form.max_steps} onChange={(e) => set("max_steps", e.target.value)} inputMode="numeric" />
      </Row>
      <Row label="Result chars" htmlFor="profile-chars">
        <input id="profile-chars" className={paneNumber} value={form.max_result_chars} onChange={(e) => set("max_result_chars", e.target.value)} inputMode="numeric" />
      </Row>
      <PaneBlock>
      <fieldset>
        <legend className="text-callout font-medium">Tools</legend>
        <ToolList className="mt-1" groups={groupTools(tools.map((tool) => (tool.selectable ? tool : { ...tool, source: "locked" })))} selected={form.tools} onChange={(next) => set("tools", next)} />
        {warnings.map((warning) => (
          <p key={warning.code} role="alert" className="mt-2 text-callout text-warning-text">
            <WarningText>{warning.message}</WarningText>
          </p>
        ))}
      </fieldset>
      </PaneBlock>
      <SkillPicker selected={form.skills} skills={skills} onChange={(next) => set("skills", next)} />
      <PaneBlock className="flex justify-end gap-2">
        <Button size="sm" type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" type="submit" variant="secondary" disabled={busy || invalid}>
          {editing ? "Save profile" : suggestion ? "Create turned-off profile" : "Create profile"}
        </Button>
      </PaneBlock>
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
    <PaneCard
      title="Suggested profiles"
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
      <PaneNote>{`The assistant can suggest a profile when it notices a repeated task (at most ${query.data?.max_open ?? 3} at a time). Nothing is created until you decide, and a profile you create starts turned off.`}</PaneNote>
      {proposals.length === 0 ? (
        <PaneBlock>
          <EmptyState icon={Bot}>No suggestions right now.</EmptyState>
        </PaneBlock>
      ) : null}
        {proposals.map((proposal) => (
          <Fragment key={proposal.id}>
          <PaneBlock>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-callout font-medium">{proposal.fields.name}</span>
              {proposal.similar_to ? <Badge tone="warn">Similar to {proposal.similar_to}</Badge> : null}
            </div>
            <p className="mt-1 text-callout">{proposal.reason}</p>
            {proposal.fields.description ? <p className="mt-1 text-footnote text-muted-foreground">{proposal.fields.description}</p> : null}
            <p className="mt-1 break-words font-mono text-footnote text-muted-foreground">{(proposal.fields.tools ?? []).join(", ") || "no tools"}</p>
            {proposal.fields.skills?.length ? <p className="mt-1 break-words text-footnote text-muted-foreground">Skills: {proposal.fields.skills.join(", ")}</p> : null}
            {proposal.warnings?.map((warning) => (
              <p key={warning.code} role="alert" className="mt-1 text-callout text-warning-text">
                <WarningText>{warning.message}</WarningText>
              </p>
            ))}
            {proposal.availability_warnings?.map((warning) => (
              <p key={`${warning.code}-${warning.message}`} role="alert" className="mt-1 text-callout text-warning-text">
                <WarningText>{warning.message}</WarningText>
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
          </PaneBlock>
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
          </Fragment>
        ))}
    </PaneCard>
  );
}

/** Pratinjau impor: apa yang dibuat/diperbarui dan apa yang dilewati. Tidak pernah menghapus profil. */
function ImportPreview({ plan, errors, onCancel, onDone }: { plan: ImportPlanItem[]; errors: string[]; onCancel: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const updates = plan.filter((item) => item.action === "update");
  return (
    <PaneBlock>
    <div role="region" aria-label="Import preview">
      <p className="text-callout font-medium">Import preview</p>
      {errors.map((error) => (
        <p key={error} role="alert" className="mt-1 text-callout text-destructive-text">
          {error}
        </p>
      ))}
      <ul className="mt-2 divide-y divide-border">
        {plan.map((item) => (
          <li key={item.profile.id} className="py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-callout font-medium">{item.profile.name}</span>
              <Badge tone={item.action === "create" ? "good" : "warn"}>{item.action === "create" ? "New" : "Replaces existing"}</Badge>
              {item.action === "create" && item.profile.enabled !== true ? <Badge>Starts turned off</Badge> : null}
            </div>
            {item.unknownTools.length ? <p className="mt-1 text-callout text-warning-text">Skipped tools (not available here): {item.unknownTools.join(", ")}</p> : null}
            {item.unknownSkills.length ? <p className="mt-1 text-callout text-warning-text">Skills not installed: {item.unknownSkills.join(", ")}</p> : null}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm"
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
    </PaneBlock>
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
    <PaneCard
      title="Subagent profiles"
      note={`${activeCount} of ${profiles.length} active`}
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
          <FilePickButton size="sm" label="Import profiles…" accept="application/json,.json" aria-label="Import profiles…" onPick={(file) => void onFile(file ?? undefined)} />
          <Button variant="primary" size="sm" onClick={() => setEditing("new")}>New profile</Button>
        </div>
      }
    >
      <PaneNote>Each profile picks the tools and skills a helper may use. Turned-off profiles are not offered to the assistant.</PaneNote>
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
        <PaneBlock className="flex items-center gap-2" role="group" aria-label="Show profiles">
          <Button size="sm" variant="secondary" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
            All
          </Button>
          <Button size="sm" variant="secondary" aria-pressed={filter === "active"} onClick={() => setFilter("active")}>
            Active
          </Button>
        </PaneBlock>
      ) : null}
      {profiles.length === 0 ? (
        <PaneBlock>
          <EmptyState icon={Bot}>No profiles.</EmptyState>
        </PaneBlock>
      ) : null}
      {profiles.length > 0 && shown.length === 0 ? (
        <PaneBlock>
          <EmptyState icon={Bot}>No active profiles. Turn one on to offer it to the assistant.</EmptyState>
        </PaneBlock>
      ) : null}
        {shown.map((profile) => (
          <PaneBlock key={profile.id} className={profile.enabled ? "" : "opacity-70"}>
            <div className="flex flex-wrap items-center gap-2">
              <SubagentAvatar name={profile.name} icon={profile.icon} tint={profile.tint} />
              <span className="text-callout font-medium">{profile.name}</span>
              {profile.builtin ? <Badge>Built-in</Badge> : null}
              {profile.enabled ? null : <Badge>Off</Badge>}
              {profile.id === defaultProfile ? <Badge tone="good">Default</Badge> : null}
              <span className="ml-auto">
                <SwitchRow
                  checked={profile.enabled}
                  disabled={busy || profile.id === defaultProfile}
                  onCheckedChange={async (value) => {
                    if (await run(() => subagentsApi.update(profile.id, { enabled: value }), value ? "Profile turned on" : "Profile turned off")) await refresh();
                  }}
                  label={<><span className="sr-only">{profile.name}: </span>Turned on</>}
                />
              </span>
              {profile.warnings?.length ? <Badge tone="warn"><span className="inline-flex items-center gap-1"><TriangleAlert className="icon-sm" aria-hidden />Risky tool mix</span></Badge> : null}
            </div>
            <p className="mt-1 text-footnote text-muted-foreground">{profile.description}</p>
            {profile.availability_warnings?.map((warning) => (
              <p key={`${warning.code}-${warning.message}`} role="alert" className="mt-1 text-callout text-warning-text">
                <WarningText>{warning.message}</WarningText>
              </p>
            ))}
            <p className="mt-1 break-words font-mono text-footnote text-muted-foreground">{profile.tools.join(", ") || "no tools"}</p>
            {profile.skills.length ? <p className="mt-1 break-words text-footnote text-muted-foreground">Skills: {profile.skills.join(", ")}</p> : null}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setEditing(profile)}>
                Edit
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton size="sm" label={`More actions for ${profile.name}`} disabled={busy}>
                    <MoreHorizontal aria-hidden />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onSelect={() => setDuplicating(profile)}>Duplicate…</DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={async () => {
                      if ((await confirmAction(`"${profile.name}" is deleted.`, { title: "Delete profile?", confirmLabel: "Delete", destructive: true })) && (await run(() => subagentsApi.remove(profile.id), "Profile deleted"))) await refresh();
                    }}
                  >
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </PaneBlock>
        ))}
      {editing && toolsQuery.data ? (
        <ProfileForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing} tools={toolsQuery.data} skills={skillsQuery.data ?? []} models={modelsQuery.data?.map((model) => model.model_id) ?? []} onDone={() => setEditing(null)} />
      ) : null}
      <PromptDialog
        open={duplicating !== null}
        title="Duplicate profile"
        label="ID for the copy (lowercase letters, digits and -)"
        initialValue={duplicating ? `${duplicating.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "profile"}-copy` : ""}
        confirmLabel="Duplicate"
        onCancel={() => setDuplicating(null)}
        onSubmit={async (newId) => {
          const source = duplicating;
          setDuplicating(null);
          if (source && (await run(() => subagentsApi.duplicate(source.id, newId), "Profile duplicated"))) await refresh();
        }}
      />
    </PaneCard>
  );
}

export function SubagentsSection() {
  const settings = useQuery({ queryKey: ["subagent-settings"], queryFn: subagentsApi.settings });
  const profiles = useQuery({ queryKey: ["subagent-profiles"], queryFn: subagentsApi.profiles });
  return (
    <div className="flex flex-col gap-3">
      <PaneQuery query={settings}>{settings.data && profiles.data ? <SettingsCard key={JSON.stringify(settings.data)} settings={settings.data} profiles={profiles.data} /> : null}</PaneQuery>
      <SuggestionsCard />
      <PaneQuery query={profiles}>{profiles.data ? <ProfilesCard profiles={profiles.data} defaultProfile={settings.data?.default_profile} /> : null}</PaneQuery>
    </div>
  );
}
