/** Tab Bots (35.7, mockup Layar 3): nilai efektif dari `bot_policy`, tanda diwarisi/ditimpa, Reset; tab Soul & memory (35.6b). */

import { useState, type ReactNode } from "react";
import { FullAccessPill } from "@/components/chat-toolbar-actions";
import { BotDocs } from "@/components/settings/bot-docs";
import { PaneCard, Row, Badge } from "@/components/kit";
import { AvatarPicker } from "@/components/bots/avatar-picker";
import { PANE_SELECT, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { DraftText, ListSetting, SaveError, useSaver } from "@/components/settings/team-form";
import { EntityAvatar, ModelSelect, STYLE_OPTIONS, WorkModeControl, connectorLogo } from "@/components/settings/team-controls";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import {
  botTeamsApi,
  formatRoleTag,
  formatStyleLabel,
  formatWorkModeLabel,
  sortBotsBossFirst,
  teamDisplayName,
  useBotDetail,
  useBotTeams,
  type BotDetailResponse,
  type BotTeamSummary,
  type BotUpdateInput,
  type PolicyField,
  useTeamBots,
  type BotPolicyFields,
} from "@/lib/bot-teams-api";
import { confirmAction } from "@/lib/confirm";

const BOT_TABS: { value: "profile" | "docs"; label: string }[] = [
  { value: "profile", label: "Profile" },
  { value: "docs", label: "Soul & memory" },
];

type Props = { team: BotTeamSummary; onTeamChange: (teamId: string) => void; onOpenTeam: () => void };

export function BotsSection({ team, onTeamChange, onOpenTeam }: Props) {
  const [botId, setBotId] = useState<string | null>(null);
  const bots = sortBotsBossFirst(team.bots);
  const open = bots.find((bot) => bot.id === botId);
  const detail = useBotDetail(open?.id);
  // Bot hanya bisa Full access bila Timnya Full access; asal nilai diambil dari server (`policy.fields.work_mode`).
  const teamFull = team.default_work_mode === "full_access";
  const listed = useTeamBots(team.id).data;
  const modeOf = (id: string) => (teamFull ? (listed?.find((bot) => bot.id === id)?.policy?.fields as BotPolicyFields | undefined)?.work_mode : undefined);

  if (!open) {
    return (
      <PaneCard title={`Bots in ${teamDisplayName(team)}`}>
        {bots.length === 0 ? <PaneNote>No bots in this team yet.</PaneNote> : null}
        {bots.map((bot) => {
          const mode = modeOf(bot.id);
          const note = mode && (mode.source === "overridden" ? `Set on the bot: ${formatWorkModeLabel(mode.value)}` : "Inherited from the team");
          return (
            <Row key={bot.id} label={bot.name} description={note ? `${formatRoleTag(bot.role_tag)} · ${note}` : formatRoleTag(bot.role_tag)} icon={<EntityAvatar entity={bot} name={bot.name} />}>
              {mode?.value === "full_access" ? <FullAccessPill /> : null}
              {bot.is_boss ? <Badge>Boss</Badge> : null}
              <Button size={24} variant="secondary" aria-label={`Open ${bot.name}`} onClick={() => setBotId(bot.id)}>
                Open
              </Button>
            </Row>
          );
        })}
      </PaneCard>
    );
  }

  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <Button size={24} variant="plain" onClick={() => setBotId(null)}>
          Back to bots
        </Button>
        <h2 className="text-headline font-semibold">{open.name}</h2>
      </div>
      <PaneQuery query={detail}>
        {detail.data ? (
          <BotSettings
            key={open.id}
            data={detail.data}
            team={team}
            onMoved={(teamId) => onTeamChange(teamId)}
            onArchived={() => setBotId(null)}
            onOpenTeam={onOpenTeam}
          />
        ) : null}
      </PaneQuery>
    </>
  );
}

function BotSettings({
  data,
  team,
  onMoved,
  onArchived,
  onOpenTeam,
}: {
  data: BotDetailResponse;
  team: BotTeamSummary;
  onMoved: (teamId: string) => void;
  onArchived: () => void;
  onOpenTeam: () => void;
}) {
  const { bot, policy } = data;
  const fields = policy?.fields;
  const { teams } = useBotTeams();
  const { busy, errors, save, fail } = useSaver();
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [tab, setTab] = useState<"profile" | "docs">("profile");
  const memory = data.docs?.memory?.content ?? "";
  const patch = (key: string, changes: BotUpdateInput) => save(key, () => botTeamsApi.updateBot(bot.id, changes));
  const teamName = teamDisplayName(team);
  const others = teams.filter((item) => item.id !== team.id).map((item) => ({ value: item.id, label: teamDisplayName(item) }));
  const notes = memory.split("\n").filter((line) => line.trim()).length;

  async function archive() {
    const ok = await confirmAction("The bot is hidden from its team. Chat history stays.", { title: `Archive ${bot.name}?`, confirmLabel: "Archive bot", destructive: true });
    if (ok && (await save("archive", () => botTeamsApi.archiveBot(bot.id)))) onArchived();
  }

  /** Tanda asal nilai + tombol Reset; semua dari server, tidak dihitung ulang di klien. */
  function origin<T>(field: PolicyField<T>, format: (value: T) => string): ReactNode {
    const text =
      field.source === "overridden"
        ? `Overridden · team: ${format(field.team_value)}`
        : field.source === "inherited"
          ? `Inherited from ${teamName}`
          : "Global default";
    return (
      <>
        {text}
        {field.clamped ? <span className="block">Limited by team or global settings.</span> : null}
      </>
    );
  }
  const reset = (field: PolicyField<unknown>, key: string, label: string, changes: BotUpdateInput) =>
    field.source === "overridden" ? (
      <Button size={24} variant="plain" disabled={busy} aria-label={`Reset ${label}`} onMouseDown={(event) => event.preventDefault()} onClick={() => void patch(key, changes)}>
        Reset
      </Button>
    ) : null;
  const count = (value: string[]) => `${value.length} allowed`;
  const usd = (value: number | null) => (value == null ? "no limit" : `$${value}`);

  const tabs = (
    <div className="mb-3">
      <SegmentedControl variant="pane" label="Bot page" value={tab} options={BOT_TABS} onChange={setTab} />
    </div>
  );
  if (tab === "docs") {
    return (
      <>
        {tabs}
        <BotDocs bot={bot} docs={data.docs} />
      </>
    );
  }

  return (
    <>
      {tabs}
      <PaneCard title="Bot">
        <Row label="Photo" icon={<EntityAvatar entity={bot} name={bot.name} />}>
          <Button size={24} variant="secondary" aria-label="Change photo" onClick={() => setAvatarOpen(true)}>
            Change
          </Button>
        </Row>
        <SaveError message={errors.photo} />
        {bot.is_boss ? (
          <Row label="Team" description="The Boss stays with its team." />
        ) : (
          <Row label="Team" description="Moving keeps its chats and memory.">
            <Select
              aria-label="Team"
              className={PANE_SELECT}
              value={team.id}
              options={[{ value: team.id, label: teamName }, ...others]}
              onValueChange={(target) => {
                if (target !== team.id) void save("team", () => botTeamsApi.moveBot(bot.id, target)).then((ok) => ok && onMoved(target));
              }}
            />
            <Select
              aria-label="Duplicate to"
              className={PANE_SELECT}
              placeholder="Duplicate to…"
              value=""
              options={others}
              onValueChange={(target) => void save("team", () => botTeamsApi.duplicateBot(bot, target))}
            />
          </Row>
        )}
        <SaveError message={errors.team} />
      </PaneCard>
      <AvatarPicker open={avatarOpen} onOpenChange={setAvatarOpen} botName={bot.name} value={bot} onSelect={(avatar) => void patch("photo", avatar)} />

      {fields ? (
        <PaneCard title="Settings">
          <Row label="Engine and model" description={origin(fields.model, (value) => value ?? "default routing")}>
            {reset(fields.model, "model", "model", { model_override: null })}
            <ModelSelect emptyLabel="Default routing" value={fields.model.value ?? ""} onChange={(model) => void patch("model", { model_override: model || null })} />
          </Row>
          <SaveError message={errors.model} />
          <Row label="Answer style" description={origin(fields.style, formatStyleLabel)}>
            {reset(fields.style, "style", "answer style", { style_override: null })}
            <SegmentedControl variant="pane" label="Answer style" value={fields.style.value} options={STYLE_OPTIONS} onChange={(style) => void patch("style", { style_override: style })} />
          </Row>
          <SaveError message={errors.style} />
          <Row
            label="Permission mode"
            description={
              <>
                {origin(fields.work_mode, formatWorkModeLabel)}
                {fields.work_mode.value === "full_access" ? (
                  <span className="block text-status-warning-text">Never asks before acting. Shell commands can reach anything your Windows account can.</span>
                ) : team.default_work_mode !== "full_access" ? (
                  <span className="block">{`A bot can never go above its team (${formatWorkModeLabel(team.default_work_mode)}).`}</span>
                ) : null}
              </>
            }
          >
            {reset(fields.work_mode, "mode", "permission mode", { work_mode_override: null })}
            <WorkModeControl
              value={fields.work_mode.value}
              fullAccessBlocked={team.default_work_mode === "full_access" ? undefined : `team is ${formatWorkModeLabel(team.default_work_mode)}`}
              onChange={(mode) => void patch("mode", { work_mode_override: mode })}
            />
          </Row>
          <SaveError message={errors.mode} />
          <ListSetting
            label="Folders"
            description={<>{origin(fields.allowed_folders, count)}<span className="block">Full access does not widen folders.</span></>}
            mode="lines"
            selected={fields.allowed_folders.bot_override ?? fields.allowed_folders.value}
            busy={busy}
            error={errors.folders}
            reset={reset(fields.allowed_folders, "folders", "folders", { allowed_folders_override: null })}
            onSave={(next) => patch("folders", { allowed_folders_override: next })}
          />
          {(
            [
              ["Tools", "tools", "allowed_tools", "allowed_tools_override"],
              ["Skills", "skills", "allowed_skills", "allowed_skills_override"],
              ["Connectors", "mcp", "allowed_mcp", "allowed_mcp_override"],
            ] as const
          ).map(([label, key, field, override]) => (
            <ListSetting
              key={key}
              label={label}
              icon={key === "mcp" ? connectorLogo : undefined}
              description={
                <>
                  {origin(fields[field], count)}
                  {key === "skills" ? null : <span className="block">Full access does not add tools.</span>}
                </>
              }
              selected={fields[field].value}
              options={fields[field].team_value}
              busy={busy}
              error={errors[key]}
              reset={reset(fields[field], key, label.toLowerCase(), { [override]: null })}
              onSave={(next) => patch(key, { [override]: next })}
            />
          ))}
          <Row
            label="Monthly budget"
            htmlFor="bot-budget"
            description={
              <>
                {origin(fields.max_usd_per_month, usd)}
                <span className="block">In effect: {usd(fields.max_usd_per_month.value)}</span>
              </>
            }
          >
            {reset(fields.max_usd_per_month, "budget", "budget", { max_usd_per_month_override: null })}
            <DraftText
              // Buang draf yang ditolak begitu nilai server berubah (Reset).
              key={String(fields.max_usd_per_month.bot_override)}
              id="bot-budget"
              className="w-28 text-right"
              inputMode="decimal"
              placeholder="Team limit"
              value={fields.max_usd_per_month.bot_override == null ? "" : String(fields.max_usd_per_month.bot_override)}
              onCommit={async (next) => {
                const amount = next.trim() ? Number(next) : null;
                if (amount !== null && !(Number.isFinite(amount) && amount > 0)) {
                  fail("budget", "Enter an amount above 0, or leave it empty.");
                  return false;
                }
                return patch("budget", { max_usd_per_month_override: amount });
              }}
            />
          </Row>
          <SaveError message={errors.budget} />
          <PaneNote>Each setting shows where its value comes from.</PaneNote>
        </PaneCard>
      ) : null}

      <PaneCard title="Memory layers">
        <Row label="Works memory" description="Read by every team.">
          <Badge>Read only</Badge>
        </Row>
        <Row label="Team notes" description={`${teamName} notes, quoted as notes.`}>
          <Button size={24} variant="secondary" aria-label="Open team notes" onClick={onOpenTeam}>
            Open
          </Button>
        </Row>
        <Row label="This bot's memory" description={`${notes} ${notes === 1 ? "note" : "notes"}`}>
          <Button size={24} variant="secondary" aria-label="Open this bot's memory" onClick={() => setTab("docs")}>
            Open
          </Button>
        </Row>
      </PaneCard>

      {bot.is_boss ? null : (
        <PaneCard title="Archive">
          <Row label="Archive bot" description="Chat history stays.">
            <Button size={24} variant="destructive" disabled={busy} onClick={() => void archive()}>
              Archive bot
            </Button>
          </Row>
          <SaveError message={errors.archive} />
        </PaneCard>
      )}
    </>
  );
}
