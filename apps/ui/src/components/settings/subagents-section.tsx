import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { providersApi, subagentsApi, type SubagentProfile, type SubagentSettings, type SubagentTool, type ToolWarning } from "@/lib/settings-api";
import { skillsApi, type Skill } from "@/lib/knowledge-api";
import { PROFILE_ID_RE, importPayload, parseProfileFile, planImport, type ImportPlanItem } from "@/lib/profile-import";
import { Badge, CardButton, Checkbox, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { Trail } from "@/components/trail";
import { PaneBlock, PaneQuery, PANE_SELECT, paneInput, paneNumber, paneTextarea } from "@/components/settings/pane-form";
import { Bot, ChevronRight, MoreHorizontal, Search, TriangleAlert } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SubagentAvatar } from "@/components/ui/subagent-avatar";
import { UnstyledButton } from "@/components/ui/unstyled";
import { SubagentIconPicker } from "@/components/settings/subagent-icon-picker";
import { SubagentsSettingsCard } from "@/components/settings/subagents-settings-card";
import { EmptyState } from "@/components/ui/empty-state";
import { confirmAction } from "@/lib/confirm";
import { PromptDialog } from "@/components/ui/prompt-dialog";
import { Combobox, Select } from "@/components/ui/select";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { Switch } from "@/components/ui/switch";
import { FilePickButton } from "@/components/ui/file-pick-button";
import { ToolList } from "@/components/ui/tool-list";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";
import { groupTools } from "@/lib/tool-groups";
import { cn } from "@/lib/utils";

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
/** Id profil baru dari nama: huruf kecil, angka, "-"; maks. 32 (aturan backend). */
function slugFromName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "");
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
      <p className="text-footnote text-muted-foreground">Loaded into the helper's instructions. Skills add knowledge, never permissions.</p>
      {usable.length === 0 && missing.length === 0 ? <p className="mt-1 text-callout text-muted-foreground">No skills installed yet.</p> : null}
      <div className="mt-1 grid max-h-64 gap-x-4 gap-y-2 overflow-y-auto sm:grid-cols-2">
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

/** Kartu di halaman profil; `flat` untuk form di bawah usulan, yang sudah berada di dalam kartu. */
function FormGroup({ flat, title, children }: { flat: boolean; title?: string; children: ReactNode }) {
  return flat ? <>{children}</> : <PaneCard title={title}>{children}</PaneCard>;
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
  const [advanced, setAdvanced] = useState(false);
  const [idTouched, setIdTouched] = useState(Boolean(initial)); // profil baru: id mengikuti nama sampai pemilik mengubahnya
  const [warnings, setWarnings] = useState<ToolWarning[]>(initial?.warnings ?? []);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const toolKey = form.tools.join(",");
  const [initialForm] = useState(form);
  const saved = useRef(false); // simpan yang berhasil menutup halaman tanpa pertanyaan
  useUnsavedPrompt(JSON.stringify(form) !== JSON.stringify(initialForm), async () => saved.current);
  const onName = (name: string) => setForm((current) => ({ ...current, name, ...(idTouched ? {} : { id: slugFromName(name) }) }));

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

  // Alasan tombol submit mati tidak boleh tersembunyi: bagian Advanced terbuka sendiri bila ia penyebabnya.
  const advancedInvalid = !editing && !PROFILE_ID_RE.test(form.id);
  const showAdvanced = advanced || (advancedInvalid && Boolean(form.name.trim()));

  const flat = Boolean(suggestion);

  return (
    <form
      className={flat ? "border-t-[0.5px] border-border" : "flex flex-col gap-3"}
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
          saved.current = true;
          onDone();
        }
      }}
    >
      <FormGroup flat={flat}>
      <FormRow label="Name" htmlFor="profile-name">
        <input id="profile-name" className={paneInput} value={form.name} onChange={(e) => onName(e.target.value)} required maxLength={80} />
      </FormRow>
      <FormRow label="Description" description="One sentence. Works reads it to decide which helper to use." htmlFor="profile-description">
        <input id="profile-description" className={paneInput} value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={300} />
      </FormRow>
      <FormRow label="Instruction" description="What this helper is and how it should report back." htmlFor="profile-instruction">
        <textarea id="profile-instruction" className={paneTextarea} value={form.instruction} onChange={(e) => set("instruction", e.target.value)} required maxLength={4000} />
      </FormRow>
      <Row label="Model" description="Default: Works picks a model for helpers.">
        <Combobox
          aria-label="Model"
          className={PANE_SELECT}
          selectorIcon
          value={form.model}
          onValueChange={(value) => set("model", value)}
          options={[{ value: "", label: "Default" }, ...models.map((model) => ({ value: model, label: model }))]}
        />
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
      </FormGroup>
      <FormGroup flat={flat} title="Limits">
      <Row label="Time limit" description="Seconds" htmlFor="profile-seconds">
        <input id="profile-seconds" className={paneNumber} value={form.max_seconds} onChange={(e) => set("max_seconds", e.target.value)} inputMode="numeric" />
      </Row>
      <Row label="Steps" description="How many tool calls it may make" htmlFor="profile-steps">
        <input id="profile-steps" className={paneNumber} value={form.max_steps} onChange={(e) => set("max_steps", e.target.value)} inputMode="numeric" />
      </Row>
      <Row label="Result length" description="Characters" htmlFor="profile-chars">
        <input id="profile-chars" className={paneNumber} value={form.max_result_chars} onChange={(e) => set("max_result_chars", e.target.value)} inputMode="numeric" />
      </Row>
      </FormGroup>
      <FormGroup flat={flat}>
      <PaneBlock className="py-2">
        <Button size={24} type="button" variant="secondary" aria-expanded={showAdvanced} onClick={() => setAdvanced((open) => !open)}>
          Advanced
        </Button>
      </PaneBlock>
      {showAdvanced ? (
        <>
          {editing ? null : (
            <FormRow label="ID" description="Lowercase letters, digits and -. Made from the name." htmlFor="profile-id">
              <input id="profile-id" className={paneInput} value={form.id} onChange={(e) => { setIdTouched(true); set("id", e.target.value.toLowerCase()); }} required />
            </FormRow>
          )}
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
          <SkillPicker selected={form.skills} skills={skills} onChange={(next) => set("skills", next)} />
        </>
      ) : null}
      </FormGroup>
      <PaneBlock className="flex justify-end gap-2">
        <Button size={24} type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button size={24} type="submit" variant={suggestion ? "secondary" : "primary"} disabled={busy || invalid}>
          {editing ? "Save changes" : suggestion ? "Create turned-off profile" : "Create profile"}
        </Button>
      </PaneBlock>
    </form>
  );
}

const ROW_LINE = "border-t-[0.5px] border-border";
const NEW_KEY = "__new__"; // bukan id profil yang sah (id: huruf kecil, angka, -)
const SHOWN_FIRST = 5;

/** Halaman profil di URL (`profile`): id profil atau NEW_KEY; tanpa nilai = daftar. */
function useSubagentsNav() {
  const navigate = useNavigate();
  const { profile } = useSearch({ strict: false }) as { profile?: string };
  const go = (to?: string, { replace = false, ignoreBlocker = false } = {}) => void navigate({ to: "/settings", search: { section: "subagents", ...(to ? { profile: to } : {}) }, replace, ignoreBlocker });
  return { profile, go };
}

/** Jejak header halaman profil (pola `TeamsTrail`). */
export function SubagentsTrail() {
  const { profile: id, go } = useSubagentsNav();
  const query = useQuery({ queryKey: ["subagent-profiles"], queryFn: subagentsApi.profiles });
  const name = id === NEW_KEY ? "New profile" : (query.data?.find((item) => item.id === id)?.name ?? "Profile");
  return <Trail crumbs={[{ label: "Subagents", onClick: () => go() }, { label: name }]} />;
}

/** Strip "Suggested by Works" (20.3 tahap C): hanya tampil bila ada usulan. Isi usulan adalah teks buatan model: tampil sebagai teks polos. Create/Edit hanya dari klik pemilik; profil selalu mulai mati. */
function SuggestionsStrip({ profiles }: { profiles: SubagentProfile[] }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const query = useQuery({ queryKey: ["subagent-proposals"], queryFn: subagentsApi.proposals });
  const toolsQuery = useQuery({ queryKey: ["subagent-tools"], queryFn: subagentsApi.tools });
  const skillsQuery = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list });
  const modelsQuery = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  const [editing, setEditing] = useState<string | null>(null);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["subagent-proposals"] }), queryClient.invalidateQueries({ queryKey: ["subagent-profiles"] }), queryClient.invalidateQueries({ queryKey: ["inbox"] })]);
  const proposals = query.data?.proposals ?? [];
  if (proposals.length === 0) return null;

  return (
    <section aria-label="Suggested profiles" className="overflow-hidden rounded-xl border-hairline bg-grouped-card">
      <header className="flex flex-wrap items-center gap-x-2 bg-accent-soft px-3.5 py-2 text-footnote">
        <b className="font-semibold text-foreground">Suggested by Works</b>
        <span className="text-muted-foreground">
          {proposals.length} {proposals.length === 1 ? "suggestion" : "suggestions"} · a profile you create starts turned off
        </span>
      </header>
      {proposals.map((proposal) => {
        const similar = profiles.find((profile) => profile.id === proposal.similar_to)?.name ?? proposal.similar_to;
        const warnings = [...(proposal.warnings ?? []), ...(proposal.availability_warnings ?? [])];
        return (
          <Fragment key={proposal.id}>
            <div className={cn("flex items-center gap-2.5 px-3.5 py-2", ROW_LINE)}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-callout font-medium">{proposal.fields.name}</span>
                  {similar ? <Badge tone="warn">Similar to {similar}</Badge> : null}
                </div>
                <p className="truncate text-footnote text-muted-foreground">{proposal.reason}</p>
              </div>
              <Button size={24} variant="secondary" disabled={busy} onClick={async () => { if (await run(() => subagentsApi.createFromProposal(proposal.id, {}), "Profile created and turned off")) await refresh(); }}>
                Create
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton size={28} label={`More actions for ${proposal.fields.name}`} disabled={busy}>
                    <MoreHorizontal aria-hidden />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setEditing(editing === proposal.id ? null : proposal.id)}>Edit then create…</DropdownMenuItem>
                  <DropdownMenuItem onSelect={async () => { if (await run(() => subagentsApi.dismissProposal(proposal.id), "Suggestion dismissed")) await refresh(); }}>Dismiss</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {warnings.length ? (
              <div className="px-3.5 pb-2">
                {warnings.map((warning) => (
                  <p key={`${warning.code}-${warning.message}`} role="alert" className="text-footnote text-warning-text">
                    <WarningText>{warning.message}</WarningText>
                  </p>
                ))}
              </div>
            ) : null}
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
        );
      })}
    </section>
  );
}

function toolWord(count: number): string {
  return count === 0 ? "no tools" : count === 1 ? "1 tool" : `${count} tools`;
}

/** Data yang dibutuhkan form profil. */
function useFormData() {
  const toolsQuery = useQuery({ queryKey: ["subagent-tools"], queryFn: subagentsApi.tools });
  const skillsQuery = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list });
  const modelsQuery = useQuery({ queryKey: ["models"], queryFn: providersApi.models });
  return { tools: toolsQuery.data, skills: skillsQuery.data ?? [], models: modelsQuery.data?.map((model) => model.model_id) ?? [] };
}

type ListView = { query: string; filter: "all" | "active"; showAll: boolean };

function ListPage({ profiles, settings, view, onView }: { profiles: SubagentProfile[]; settings: SubagentSettings; view: ListView; onView: (patch: Partial<ListView>) => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const { go } = useSubagentsNav();
  const [importing, setImporting] = useState<{ plan: ImportPlanItem[]; errors: string[] } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["subagent-profiles"] });
  const long = profiles.length > SHOWN_FIRST;
  const needle = long ? view.query.trim().toLowerCase() : "";
  const filter = long ? view.filter : "all";
  const matched = profiles.filter((profile) => (filter === "all" || profile.enabled) && (!needle || `${profile.name} ${profile.description}`.toLowerCase().includes(needle)));
  const shown = view.showAll || needle || filter !== "all" ? matched : matched.slice(0, SHOWN_FIRST);
  const count = matched.length === profiles.length ? `${profiles.length} profiles` : `${matched.length} of ${profiles.length}`;

  async function onFile(file: File | undefined) {
    if (!file) return;
    const parsed = parseProfileFile(await file.text());
    const tools = await queryClient.ensureQueryData({ queryKey: ["subagent-tools"], queryFn: subagentsApi.tools });
    const skills = await queryClient.ensureQueryData({ queryKey: ["skills"], queryFn: skillsApi.list });
    setImporting({ plan: planImport(parsed.profiles, profiles, tools, skills.filter((skill) => skill.enabled && !skill.tampered).map((skill) => skill.name)), errors: parsed.errors });
  }

  async function restoreDefaults() {
    if ((await confirmAction("Your changes to the built-in profiles are lost; your own profiles stay.", { title: "Restore built-in profiles?", confirmLabel: "Restore", destructive: true })) && (await run(() => subagentsApi.resetDefaults(), "Built-in profiles restored"))) await refresh();
  }

  async function forgetDismissed() {
    if ((await confirmAction("Profiles you dismissed can be suggested again.", { title: "Forget dismissed suggestions?", confirmLabel: "Forget" })) && (await run(() => subagentsApi.resetDismissed(), "Dismissed suggestions forgotten"))) {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["subagent-proposals"] }), queryClient.invalidateQueries({ queryKey: ["inbox"] })]);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {settings.enabled ? null : (
        <div role="status" className="flex items-center gap-2 rounded-lg bg-accent-soft px-2.5 py-2 text-footnote text-foreground">
          <span className="min-w-0 flex-1">Subagents are turned off, so Works will not hand tasks to these profiles.</span>
          <Button
            size={24}
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              if (await run(() => subagentsApi.saveSettings({ ...settings, enabled: true }), "Subagents turned on")) await queryClient.invalidateQueries({ queryKey: ["subagent-settings"] });
            }}
          >
            Turn on
          </Button>
        </div>
      )}
      <SuggestionsStrip profiles={profiles} />
      <PaneCard
        title="Profiles"
        actions={
          <Button variant="primary" size={24} onClick={() => go(NEW_KEY)}>
            New profile
          </Button>
        }
      >
        {long ? (
          <div className="px-5 py-2">
            <ListToolbar
              query={view.query}
              onQueryChange={(query) => onView({ query })}
              searchLabel="Search profiles"
              placeholder="Search profiles…"
              count={count}
              trailing={<Select aria-label="Show profiles" className="w-28" size="sm" value={view.filter} onValueChange={(value) => onView({ filter: value as ListView["filter"] })} options={[{ value: "all", label: "All" }, { value: "active", label: "Active" }]} />}
            />
          </div>
        ) : null}
        {profiles.length === 0 ? (
          <EmptyState
            icon={Bot}
            action={
              <Button size={24} variant="secondary" disabled={busy} onClick={() => void restoreDefaults()}>
                Restore built-in profiles
              </Button>
            }
          >
            No profiles yet. Works has nothing to hand tasks to.
          </EmptyState>
        ) : null}
        {profiles.length > 0 && matched.length === 0 ? (
          <EmptyState
            icon={needle ? Search : Bot}
            action={
              needle ? (
                <Button size={24} variant="plain" onClick={() => onView({ query: "" })}>
                  Clear search
                </Button>
              ) : undefined
            }
          >
            {needle ? `No profiles match “${view.query.trim()}”.` : "No active profiles. Turn one on to offer it to Works."}
          </EmptyState>
        ) : null}
        {shown.map((profile) => {
          const dim = profile.enabled ? "" : "opacity-70"; // keputusan pemilik 2026-11-19 (A): redup 70% hanya avatar, nama, sakelar; teks abu tetap penuh (kontras >= 4,5:1)
          const warning = profile.warnings?.length ? "Risky tool mix" : profile.availability_warnings?.length ? "Not fully available" : null;
          return (
            <Row
              key={profile.id}
              onClick={() => go(profile.id)}
              icon={<SubagentAvatar name={profile.name} icon={profile.icon} tint={profile.tint} className={dim} />}
              label={
                <span className="flex min-w-0 items-center gap-2">
                  <span className={cn("truncate", dim)}>{profile.name}</span>
                  {profile.id === settings.default_profile ? <Badge tone="good">Default</Badge> : null}
                  {profile.enabled ? null : <Badge>Off</Badge>}
                  {warning ? (
                    <span role="img" aria-label={warning} title={warning} className="inline-flex text-warning-text">
                      <TriangleAlert className="icon-sm" aria-hidden />
                    </span>
                  ) : null}
                </span>
              }
            >
              <span className="max-w-60 truncate text-footnote text-muted-foreground">
                {profile.model ?? "Default model"} · {toolWord(profile.tools.length)}
              </span>
              <ChevronRight aria-hidden className="icon-sm shrink-0 text-muted-foreground" />
            </Row>
          );
        })}
        {shown.length < matched.length ? (
          <CardButton onClick={() => onView({ showAll: true })} className="min-h-11 cursor-pointer text-callout text-accent-link">
            Show all {matched.length}
          </CardButton>
        ) : null}
      </PaneCard>
      <SubagentsSettingsCard key={JSON.stringify(settings)} settings={settings} profiles={profiles} />
      <PaneCard title="More">
        <Row label="Import profiles" description="From a JSON file. You see a preview first.">
          <FilePickButton size={24} label="Import" accept="application/json,.json" onPick={(file) => void onFile(file ?? undefined)} />
        </Row>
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
        <Row label="Restore built-in profiles" description="Your own profiles stay.">
          <Button size={24} variant="secondary" disabled={busy} onClick={() => void restoreDefaults()}>
            Restore
          </Button>
        </Row>
        <Row label="Forget dismissed suggestions" description="Profiles you dismissed can be suggested again.">
          <Button size={24} variant="secondary" disabled={busy} onClick={() => void forgetDismissed()}>
            Forget
          </Button>
        </Row>
      </PaneCard>
    </div>
  );
}

function NewProfilePage() {
  const { go } = useSubagentsNav();
  const { tools, skills, models } = useFormData();
  return tools ? <ProfileForm tools={tools} skills={skills} models={models} onDone={() => go()} /> : null;
}

function ProfilePage({ profile, settings }: { profile: SubagentProfile; settings: SubagentSettings }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const { go } = useSubagentsNav();
  const { tools, skills, models } = useFormData();
  const [duplicating, setDuplicating] = useState(false);
  const isDefault = profile.id === settings.default_profile;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["subagent-profiles"] });
  const action = "min-h-11 cursor-pointer justify-between gap-2 py-[9px] text-callout font-medium";

  return (
    <div className="flex flex-col gap-3">
      <PaneCard>
        <Row
          label={profile.name}
          description={profile.builtin ? "Built-in profile. Your changes stay until you restore the built-in profiles." : undefined}
          icon={<SubagentAvatar name={profile.name} icon={profile.icon} tint={profile.tint} />}
        >
          <Switch
            aria-label={`${profile.name}: turned on`}
            checked={profile.enabled}
            disabled={busy || isDefault}
            onCheckedChange={async (value) => {
              if (await run(() => subagentsApi.update(profile.id, { enabled: value }), value ? "Profile turned on" : "Profile turned off")) await refresh();
            }}
          />
        </Row>
        {profile.availability_warnings?.map((item) => (
          <p key={`${item.code}-${item.message}`} role="alert" className="px-5 pb-2 text-footnote text-warning-text">
            <WarningText>{item.message}</WarningText>
          </p>
        ))}
      </PaneCard>
      {tools ? <ProfileForm key={profile.id} initial={profile} tools={tools} skills={skills} models={models} onDone={() => go()} /> : null}
      <PaneCard>
        <CardButton
          className={action}
          disabled={busy || isDefault || !profile.enabled}
          onClick={async () => {
            if (await run(() => subagentsApi.saveSettings({ ...settings, default_profile: profile.id }), `${profile.name} is now the default`)) await queryClient.invalidateQueries({ queryKey: ["subagent-settings"] });
          }}
        >
          Make default
          <span className="text-footnote font-normal text-muted-foreground">{isDefault ? "This is the default profile" : profile.enabled ? "Used when Works does not pick a helper" : "Turn this profile on first"}</span>
        </CardButton>
        <CardButton className={action} disabled={busy} onClick={() => setDuplicating(true)}>
          Duplicate profile…
        </CardButton>
        <Row label="Delete profile">
          <Button
            size={24}
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              if ((await confirmAction(`"${profile.name}" is deleted.`, { title: "Delete profile?", confirmLabel: "Delete", destructive: true })) && (await run(() => subagentsApi.remove(profile.id), "Profile deleted"))) {
                go(undefined, { replace: true, ignoreBlocker: true });
                await refresh();
              }
            }}
          >
            Delete
          </Button>
        </Row>
      </PaneCard>
      <PromptDialog
        open={duplicating}
        title="Duplicate profile"
        label="ID for the copy (lowercase letters, digits and -)"
        initialValue={`${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "profile"}-copy`}
        confirmLabel="Duplicate"
        onCancel={() => setDuplicating(false)}
        onSubmit={async (newId) => {
          setDuplicating(false);
          if (await run(() => subagentsApi.duplicate(profile.id, newId), "Profile duplicated")) {
            await refresh();
            go();
          }
        }}
      />
    </div>
  );
}

export function SubagentsSection() {
  const settings = useQuery({ queryKey: ["subagent-settings"], queryFn: subagentsApi.settings });
  const profiles = useQuery({ queryKey: ["subagent-profiles"], queryFn: subagentsApi.profiles });
  const { profile: openId, go } = useSubagentsNav();
  // Di sini, bukan di daftar: kembali dari halaman profil memulihkan daftar seperti ditinggalkan (N-9).
  const [view, setView] = useState<ListView>({ query: "", filter: "all", showAll: false });
  const open = profiles.data?.find((item) => item.id === openId);
  const gone = Boolean(openId && openId !== NEW_KEY && profiles.data && !profiles.isFetching && !open);
  useEffect(() => {
    if (gone) go(undefined, { replace: true, ignoreBlocker: true });
  }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps -- `go` baru tiap render
  if (!settings.data || !profiles.data) return <PaneQuery query={settings.data ? profiles : settings}>{null}</PaneQuery>;
  if (openId === NEW_KEY) return <NewProfilePage />;
  if (open) return <ProfilePage key={open.id} profile={open} settings={settings.data} />;
  return <ListPage profiles={profiles.data} settings={settings.data} view={view} onView={(patch) => setView((current) => ({ ...current, ...patch }))} />;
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
        <Button size={24} type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button size={24}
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
