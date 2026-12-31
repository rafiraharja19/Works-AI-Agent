/** Halaman Bot (35.7, mockup Layar 3): nilai efektif dari `bot_policy`, tanda diwarisi/ditimpa, Reset; satu halaman panjang. */

import { useState, type ReactNode } from "react";
import { FullAccessPill } from "@/components/chat-toolbar-actions";
import { BotAlerts } from "@/components/settings/bot-alerts";
import { BotAutomation } from "@/components/settings/bot-automation";
import { BotDocs } from "@/components/settings/bot-docs";
import { PaneCard, Row, Badge } from "@/components/kit";
import { AvatarPicker } from "@/components/bots/avatar-picker";
import { PANE_SELECT, PaneNote, PaneQuery, StaleNotice } from "@/components/settings/pane-form";
import { DraftText, ListSetting, SaveError, useSaver } from "@/components/settings/team-form";
import { EntityAvatar, ModelSelect, STYLE_OPTIONS, WorkModeControl, connectorLogo } from "@/components/settings/team-controls";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  botTeamsApi,
  formatRoleTag,
  formatStyleLabel,
  formatWorkModeLabel,
  teamDisplayName,
  useBotDetail,
  useBotTeams,
  type BotDetailResponse,
  type BotStyle,
  type BotTeamSummary,
  type BotUpdateInput,
  type PolicyField,
} from "@/lib/bot-teams-api";
import { confirmAction } from "@/lib/confirm";
import { renameBotWorkspaceTabs } from "@/lib/workspace";

type Props = {
  botId: string;
  team: BotTeamSummary;
  onMoved: (teamId: string) => void;
  onArchived: (name: string) => void;
  onOpenTeam: () => void;
};

/** Halaman Bot: satu halaman panjang. Jejak di header menggantikan judul dan tombol kembali. */
export function BotPage({ botId, team, onMoved, onArchived, onOpenTeam }: Props) {
  const detail = useBotDetail(botId);
  return (
    <>
      {/* Muat ulang yang gagal tidak mengosongkan halaman yang sudah terisi. */}
      <StaleNotice query={detail} />
      {detail.data ? (
        <BotSettings key={botId} data={detail.data} team={team} onMoved={onMoved} onArchived={() => onArchived(detail.data.bot.name)} onOpenTeam={onOpenTeam} />
      ) : (
        <PaneQuery query={detail}>{null}</PaneQuery>
      )}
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
  const patch = (key: string, changes: BotUpdateInput) => save(key, () => botTeamsApi.updateBot(bot.id, changes));
  const teamName = teamDisplayName(team);
  const others = teams.filter((item) => item.id !== team.id).map((item) => ({ value: item.id, label: teamDisplayName(item) }));

  async function rename(next: string) {
    const name = next.trim();
    if (!name) {
      fail("name", "Name cannot be empty.");
      return false;
    }
    const saved = await patch("name", { name });
    if (saved) renameBotWorkspaceTabs(bot.id, bot.name, name, team.id);
    return saved;
  }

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
  // Mode tersimpan bisa di atas batas bila Team diturunkan belakangan; `value` = mode yang berlaku.
  const storedMode = fields?.work_mode.bot_override;
  const usd = (value: number | null) => (value == null ? "no limit" : `$${value}`);

  return (
    <>
      <PaneCard title="Profile" badge={fields?.work_mode.value === "full_access" ? <FullAccessPill /> : null}>
        <Row label="Photo" icon={<EntityAvatar entity={bot} name={bot.name} />}>
          <Button size={24} variant="secondary" aria-label="Change photo" onClick={() => setAvatarOpen(true)}>
            Change
          </Button>
        </Row>
        <SaveError message={errors.photo} />
        <Row label="Name" htmlFor="bot-name">
          <DraftText id="bot-name" className="w-60 max-sm:w-40" value={bot.name} maxLength={80} onCommit={rename} />
        </Row>
        <SaveError message={errors.name} />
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
            <Select aria-label="Answer style" className={PANE_SELECT} value={fields.style.value} options={STYLE_OPTIONS} onValueChange={(style) => style !== fields.style.value && void patch("style", { style_override: style as BotStyle })} />
          </Row>
          <SaveError message={errors.style} />
          <Row
            label="Permission mode"
            description={
              <>
                {origin(fields.work_mode, formatWorkModeLabel)}
                {storedMode && storedMode !== fields.work_mode.value ? (
                  <span className="block">{`${formatWorkModeLabel(storedMode)} is not applied. In effect: ${formatWorkModeLabel(fields.work_mode.value)}.`}</span>
                ) : null}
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
              value={storedMode ?? fields.work_mode.value}
              teamMode={team.default_work_mode}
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

      <BotDocs bot={bot} docs={data.docs}>
        <PaneCard title="Memory layers">
          <Row label="Works memory" description="Read by every team.">
            <Badge>Read only</Badge>
          </Row>
          <Row label="Team notes" description={`${teamName} notes, quoted as notes.`}>
            <Button size={24} variant="secondary" aria-label="Open team notes" onClick={onOpenTeam}>
              Open
            </Button>
          </Row>
        </PaneCard>
        <BotAutomation bot={bot} teamArchived={team.archived} />
        <BotAlerts bot={bot} quietHours={team.quiet_hours} />
      </BotDocs>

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
