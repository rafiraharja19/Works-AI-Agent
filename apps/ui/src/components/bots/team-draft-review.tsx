import { useId, useRef, useState } from "react";
import { Info, Plus, TriangleAlert, X } from "lucide-react";
import { AVATAR_TEMPLATES, BotAvatarContent } from "@/components/bots/bot-avatar";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, type SelectOption } from "@/components/ui/select";
import {
  BOT_AVATAR_COLORS,
  avatarStyle,
  extractBotApiError,
  formatStyleLabel,
  formatWorkModeLabel,
  getTeamInitials,
  useBotTeams,
  type BotRecord,
  type BotTeamSummary,
  type DraftBot,
  type TeamDraft,
  type TeamDraftResponse,
} from "@/lib/bot-teams-api";
import { cn } from "@/lib/utils";

const MAX_BOTS = 8;
const inputClass =
  "h-8 w-full rounded-control border-[0.5px] border-emphasis bg-background px-2.5 text-body text-foreground placeholder:text-muted-foreground";
const areaClass =
  "w-full resize-y rounded-control border-[0.5px] border-emphasis bg-background px-2.5 py-2 text-body text-foreground placeholder:text-muted-foreground";
const chipClass = "rounded-full border-[0.5px] border-border bg-surface px-2 py-0.5 text-caption text-muted-foreground";

const STYLE_OPTIONS: SelectOption[] = (["short", "balanced", "detailed"] as const).map((value) => ({ value, label: formatStyleLabel(value) }));
// Full access sengaja tidak ada: draf tidak pernah boleh mengisinya (TB-10).
const MODE_OPTIONS: SelectOption[] = (["plan", "manual", "auto"] as const).map((value) => ({ value, label: formatWorkModeLabel(value) }));
const PHOTO_OPTIONS: SelectOption[] = [{ value: "", label: "Initials" }, ...AVATAR_TEMPLATES.map((item) => ({ value: item.id, label: item.label }))];
const COLOR_OPTIONS: SelectOption[] = BOT_AVATAR_COLORS.map((item) => ({ value: item.from, label: item.label }));

const colorPair = (index: number) => {
  const color = BOT_AVATAR_COLORS[index % BOT_AVATAR_COLORS.length]!;
  return { color_from: color.from, color_to: color.to };
};

/** Foto templat menurut tag peran di manifest; tanpa kecocokan, foto berikutnya yang belum dipakai. */
export function assignLooks(bots: DraftBot[]): DraftBot[] {
  const used = new Set<string>();
  return bots.map((bot, index) => {
    const words = `${bot.role_tag} ${bot.name}`.toLowerCase().split(/[^a-z]+/);
    const free = AVATAR_TEMPLATES.filter((item) => !used.has(item.id));
    const pick = free.find((item) => item.tags.some((tag) => words.includes(tag))) ?? free[0] ?? AVATAR_TEMPLATES[0]!;
    used.add(pick.id);
    return { ...bot, avatar_ref: pick.id, ...colorPair(index) };
  });
}

function Field({ label, children }: { label: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-footnote text-muted-foreground">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

export function Initials({ name, colorFrom, colorTo, avatarRef }: { name: string; colorFrom: string; colorTo: string; avatarRef?: string | null }) {
  const style = avatarStyle(colorFrom, colorTo);
  return (
    <span
      aria-hidden="true"
      style={style.hasGradient ? { background: style.background } : undefined}
      className={cn(
        "flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-callout font-semibold select-none",
        style.isLight ? "text-foreground" : "text-white",
      )}
    >
      <BotAvatarContent
        avatar={{ avatar_kind: avatarRef ? "preset" : "initials", avatar_ref: avatarRef ?? null, avatar_poster_ref: null, avatar_mime: null }}
        fallback={getTeamInitials(name || "?")}
      />
    </span>
  );
}

type Row = { key: number; bot: DraftBot; warnings: string[] };

export type TeamDraftReviewProps = {
  initial: TeamDraftResponse;
  onBack: () => void;
  onDraftAgain: () => void;
  onSaved: (team: BotTeamSummary, boss: BotRecord | null) => void;
  onBusyChange: (busy: boolean) => void;
};

/** Layar tinjau draf (Fase 35.6d, mockup-tim-bot.html Layar 4). Tidak ada yang tersimpan sebelum tombol Simpan. */
export function TeamDraftReview({ initial, onBack, onDraftAgain, onSaved, onBusyChange }: TeamDraftReviewProps) {
  const { createTeamFromDraft } = useBotTeams();
  const [team, setTeam] = useState<TeamDraft["team"]>(() => ({ ...initial.draft.team, ...colorPair(0) }));
  const [rows, setRows] = useState<Row[]>(() =>
    assignLooks(initial.draft.bots).map((bot, index) => ({
      key: index,
      bot,
      warnings: initial.warnings.filter((warning) => warning.bot === index).map((warning) => warning.message),
    })),
  );
  const [openKey, setOpenKey] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextKey = useRef(initial.draft.bots.length);
  const inFlight = useRef(false);

  const patch = (key: number, change: Partial<DraftBot>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, bot: { ...row.bot, ...change } } : row)));

  const addBot = () => {
    const key = nextKey.current++;
    setRows((current) => [
      ...current,
      {
        key,
        warnings: [],
        bot: {
          name: "",
          role_tag: "",
          description: "",
          soul: "",
          ...colorPair(current.length),
          avatar_ref: null,
          engine: "works",
          style: "balanced",
          work_mode: "manual",
          tools: [],
          skills: [],
          mcp: [],
          folders: [],
        },
      },
    ]);
    setOpenKey(key);
  };

  const count = `${rows.length} ${rows.length === 1 ? "bot" : "bots"}`;
  const canSave = !saving && team.name.trim().length > 0 && rows.every((row) => row.bot.name.trim().length > 0);

  const save = async () => {
    if (!canSave || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    onBusyChange(true);
    setError(null);
    try {
      const created = await createTeamFromDraft({ team, bots: rows.map((row) => row.bot) });
      onSaved(created.team, created.boss);
    } catch (err) {
      setError(extractBotApiError(err, "Could not save the team. Try again."));
    } finally {
      inFlight.current = false;
      setSaving(false);
      onBusyChange(false);
    }
  };

  return (
    <div data-team-draft-review="" className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Review draft</DialogTitle>
        <DialogDescription>Nothing is saved yet. Change any field before saving.</DialogDescription>
      </DialogHeader>

      <section aria-label="Team" className="flex items-start gap-3 rounded-control border-[0.5px] border-border p-3">
        <Initials name={team.name} colorFrom={team.color_from} colorTo={team.color_to} />
        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
          <Field label="Team name">
            {(id) => <input id={id} maxLength={80} value={team.name} onChange={(event) => setTeam({ ...team, name: event.target.value })} className={inputClass} />}
          </Field>
          <Field label="Team color">
            {(id) => (
              <Select
                id={id}
                aria-label="Team color"
                value={team.color_from}
                options={COLOR_OPTIONS}
                onValueChange={(value) => setTeam({ ...team, ...colorPair(BOT_AVATAR_COLORS.findIndex((item) => item.from === value)) })}
              />
            )}
          </Field>
          <div className="sm:col-span-2">
            <Field label="Team description">
              {(id) => <textarea id={id} rows={2} maxLength={500} value={team.description} onChange={(event) => setTeam({ ...team, description: event.target.value })} className={areaClass} />}
            </Field>
          </div>
        </div>
      </section>

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-callout font-semibold text-foreground">{count}</h3>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" size={28} onClick={onDraftAgain} disabled={saving}>
            Draft again
          </Button>
          <Button type="button" variant="secondary" size={28} onClick={addBot} disabled={rows.length >= MAX_BOTS || saving}>
            <Plus aria-hidden="true" />
            Add bot
          </Button>
        </div>
      </div>

      <ul className="flex flex-col gap-2">
        {rows.map(({ key, bot, warnings }, index) => {
          const open = openKey === key;
          const label = bot.name.trim() || `Bot ${index + 1}`;
          const access = [
            ...(["tools", "skills", "mcp", "folders"] as const).flatMap((field) => bot[field].map((item) => ({ field, item }))),
          ];
          return (
            <li key={key} data-draft-bot="" className="flex items-start gap-3 rounded-control border-[0.5px] border-border p-3">
              <Initials name={bot.name} colorFrom={bot.color_from} colorTo={bot.color_to} avatarRef={bot.avatar_ref} />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <span className="truncate text-callout font-semibold text-foreground">{label}</span>
                  {bot.role_tag ? <span className={chipClass}>{bot.role_tag}</span> : null}
                  <span className="flex-1" />
                  <Button type="button" variant="secondary" size={24} aria-expanded={open} aria-label={`${open ? "Done editing" : "Edit"} ${label}`} onClick={() => setOpenKey(open ? null : key)}>
                    {open ? "Done" : "Edit"}
                  </Button>
                </div>
                {!open && bot.soul ? <p className="line-clamp-2 text-footnote text-muted-foreground">{bot.soul}</p> : null}

                {open ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Field label="Bot name">{(id) => <input id={id} autoFocus maxLength={80} value={bot.name} onChange={(event) => patch(key, { name: event.target.value })} className={inputClass} />}</Field>
                    <Field label="Role">{(id) => <input id={id} maxLength={40} value={bot.role_tag} onChange={(event) => patch(key, { role_tag: event.target.value })} className={inputClass} />}</Field>
                    <div className="sm:col-span-2">
                      <Field label="Short role description">{(id) => <input id={id} maxLength={500} value={bot.description} onChange={(event) => patch(key, { description: event.target.value })} className={inputClass} />}</Field>
                    </div>
                    <div className="sm:col-span-2">
                      <Field label="Soul">{(id) => <textarea id={id} rows={4} maxLength={8000} value={bot.soul} onChange={(event) => patch(key, { soul: event.target.value })} className={areaClass} />}</Field>
                    </div>
                    <Field label="Answer style">{(id) => <Select id={id} aria-label="Answer style" value={bot.style} options={STYLE_OPTIONS} onValueChange={(style) => patch(key, { style })} />}</Field>
                    <Field label="Permission mode">{(id) => <Select id={id} aria-label="Permission mode" value={bot.work_mode} options={MODE_OPTIONS} onValueChange={(work_mode) => patch(key, { work_mode })} />}</Field>
                    <Field label="Photo">{(id) => <Select id={id} aria-label="Photo" value={bot.avatar_ref ?? ""} options={PHOTO_OPTIONS} onValueChange={(value) => patch(key, { avatar_ref: value || null })} />}</Field>
                    <Field label="Color">
                      {(id) => (
                        <Select
                          id={id}
                          aria-label="Color"
                          value={bot.color_from}
                          options={COLOR_OPTIONS}
                          onValueChange={(value) => patch(key, colorPair(BOT_AVATAR_COLORS.findIndex((item) => item.from === value)))}
                        />
                      )}
                    </Field>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-1">
                  <span className={chipClass}>Works</span>
                  <span className={chipClass}>{formatStyleLabel(bot.style)}</span>
                  <span className={chipClass}>{formatWorkModeLabel(bot.work_mode)}</span>
                  {access.map(({ field, item }) => (
                    <span key={`${field}:${item}`} className={cn(chipClass, "flex min-w-0 items-center gap-1")}>
                      <span className="max-w-60 truncate" title={item}>
                        {item}
                      </span>
                      {open ? (
                        <Button type="button" variant="plain" size={24} square aria-label={`Remove ${item}`} onClick={() => patch(key, { [field]: bot[field].filter((entry) => entry !== item) })}>
                          <X aria-hidden="true" />
                        </Button>
                      ) : null}
                    </span>
                  ))}
                </div>

                {warnings.map((warning) => (
                  <p key={warning} data-draft-warning="" className="flex items-start gap-2 rounded-control bg-status-warning-bg px-2.5 py-1.5 text-footnote text-status-warning-text">
                    <TriangleAlert className="icon-sm mt-0.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="min-w-0 break-words">{warning}</span>
                  </p>
                ))}

                {open && rows.length > 1 ? (
                  <div>
                    <Button type="button" variant="secondary" size={24} onClick={() => setRows((current) => current.filter((row) => row.key !== key))}>
                      Remove bot
                    </Button>
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex items-start gap-2 rounded-control bg-surface px-3 py-2 text-footnote text-muted-foreground">
        <Info className="icon-sm mt-0.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>A Boss bot is added automatically. It gets every tool, skill, MCP entry, and folder listed above, and the highest permission mode among these bots.</span>
      </div>

      {error ? (
        <p role="alert" data-draft-error="" className="rounded-control bg-status-danger-bg px-3 py-2 text-footnote text-status-danger-text">
          {error}
        </p>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onBack} disabled={saving}>
          Back
        </Button>
        <Button type="button" variant="primary" onClick={() => void save()} disabled={!canSave} loading={saving}>
          {saving ? "Saving…" : `Save team and ${count}`}
        </Button>
      </DialogFooter>
    </div>
  );
}
