/** Settings › Teams & bots tanpa tab (mockup navigasi): daftar → halaman Team (identitas, Bot, bawaan, budget, catatan, template, arsip/hapus) → halaman Bot. */

import { useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { PaneCard, Row } from "@/components/kit";
import { AvatarPicker } from "@/components/bots/avatar-picker";
import { BrandLogo } from "@/components/provider-logo";
import { FullAccessPill } from "@/components/chat-toolbar-actions";
import { CreateBotModal } from "@/components/bots/create-bot-modal";
import { CreateTeamModal } from "@/components/bots/create-team-modal";
import { BotPage } from "@/components/settings/bots-section";
import { BotPickHint, BotRows, TeamsList } from "@/components/settings/teams-list";
import { useTeamsNav, type TeamsPage } from "@/components/settings/teams-nav";
import { PANE_SELECT, PaneBlock, PaneNote, PaneQuery, PaneSwitch, StaleNotice } from "@/components/settings/pane-form";
import { DraftText, ListSetting, SaveError, useSaver } from "@/components/settings/team-form";
import { EntityAvatar, ModelSelect, WorkModeControl, STYLE_OPTIONS, connectorLogo } from "@/components/settings/team-controls";
import { TimeField } from "@/components/ui/date-time-field";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { UnstyledButton } from "@/components/ui/unstyled";
import {
  avatarStyle,
  BOT_AVATAR_COLORS,
  botTeamsApi,
  teamDisplayName,
  useBotDetail,
  useBotTeams,
  type BotStyle,
  type BotTeamSummary,
  type BotTeamUpdateInput,
  type TeamDetailResponse,
} from "@/lib/bot-teams-api";
import { ApiError } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { isDirty } from "@/lib/docx-edit";
import { isBotPageTarget, SettingsTargetContext } from "@/lib/settings-index";
import { downloadTextFile } from "@/lib/files/save-file";
import { cn } from "@/lib/utils";
import { getTeamLayout } from "@/lib/workspace/store";

const CHANNELS = [
  ["telegram", "Telegram", <BrandLogo name="telegram" />],
  ["whatsapp", "WhatsApp", <BrandLogo name="whatsapp" />],
  ["email", "Email", <Mail aria-hidden="true" className="size-4 text-muted-foreground" />],
] as const;

const isGone = (error: unknown) => error instanceof ApiError && error.status === 404;

export function TeamSection() {
  const { teams, isFallback } = useBotTeams();
  const { team: teamId, bot: botId, go } = useTeamsNav();
  const detail = useQuery({
    queryKey: ["bot-team", teamId ?? ""],
    queryFn: () => botTeamsApi.getTeam(teamId!),
    enabled: Boolean(teamId),
    retry: false,
  });
  const botDetail = useBotDetail(botId);
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [newBotIn, setNewBotIn] = useState<string | null>(null);

  // Pemberitahuan hanya tampil di halaman induk tempat ia mendarat.
  const [notice, setNotice] = useState<{ at: string; text: string } | null>(null);
  const leave = (to: TeamsPage, text: string) => {
    setNotice({ at: to.team ?? "", text });
    go(to, { replace: true, force: true });
  };
  useEffect(() => {
    if (!teamId) return;
    if (isGone(detail.error) || detail.data?.team.archived) leave({}, "That team is no longer available.");
    else if (botId && (isGone(botDetail.error) || botDetail.data?.bot.archived)) leave({ team: teamId }, "That bot is no longer available.");
    else if (botId && botDetail.data && botDetail.data.bot.team_id !== teamId) go({ team: botDetail.data.bot.team_id, bot: botId }, { replace: true, force: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `go`/`leave` baru tiap render; pemicunya data di bawah ini.
  }, [teamId, botId, detail.error, detail.data, botDetail.error, botDetail.data]);

  // Pencarian: bagian halaman Bot tanpa Bot terbuka memberi petunjuk; bagian Team membuka halaman Team.
  const target = useContext(SettingsTargetContext);
  const [wanted, setWanted] = useState<string | null>(null);
  useEffect(() => {
    if (!target || target.paneId !== "teams" || target.kind === "pane") return;
    if (isBotPageTarget(target)) setWanted(botId ? null : target.label);
    else if ((!teamId || botId) && !isFallback) go({ team: teamId ?? teams[0]?.id }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat target baru atau daftar Team selesai dimuat.
  }, [target, isFallback]);
  useEffect(() => {
    if (botId) setWanted(null);
  }, [botId]);

  // "Open team notes" di halaman Bot: buka halaman Team, gulir ke kartunya, pindahkan fokus.
  const [toNotes, setToNotes] = useState(false);
  const team = detail.data?.team;
  useEffect(() => {
    if (!toNotes || botId) return;
    const card = document.getElementById("team-notes");
    if (!card) return;
    setToNotes(false);
    card.tabIndex = -1;
    card.scrollIntoView?.({ block: "start" });
    card.focus({ preventScroll: true });
  }, [toNotes, botId, team]);

  const openBot = (inTeam: string, bot?: string) => go({ team: inTeam, bot });

  return (
    /* Kartu berjudul (PaneCard) menyerahkan jarak antar kartu ke induk. */
    <div className="flex flex-col gap-3">
      {notice && notice.at === (teamId ?? "") && !botId ? <PaneNote role="status">{notice.text}</PaneNote> : null}
      {!teamId ? (
        <TeamsList teams={teams} wanted={wanted} onOpen={openBot} onNewBot={setNewBotIn} onNewTeam={() => setCreatingTeam(true)} />
      ) : (
        <>
          <StaleNotice query={detail} />
          {!detail.data || !team ? (
            <PaneQuery query={detail}>{null}</PaneQuery>
          ) : botId ? (
            <BotPage
              botId={botId}
              team={team}
              onMoved={(target) => go({ team: target, bot: botId }, { replace: true, force: true })}
              onArchived={(name) => leave({ team: team.id }, `${name} was archived.`)}
              onOpenTeam={() => {
                setToNotes(true);
                go({ team: team.id });
              }}
            />
          ) : (
            <TeamSettings
              key={team.id}
              data={detail.data}
              onRemoved={(text) => leave({}, text)}
              bots={
                <PaneCard title="Bots">
                  {wanted ? <BotPickHint wanted={wanted} /> : null}
                  <BotRows team={team} limit onOpen={(bot) => openBot(team.id, bot)} onNewBot={() => setNewBotIn(team.id)} />
                </PaneCard>
              }
            />
          )}
        </>
      )}
      <CreateTeamModal open={creatingTeam} onOpenChange={setCreatingTeam} onCreated={(created) => go({ team: created.id })} />
      <CreateBotModal
        open={newBotIn !== null}
        onOpenChange={(next) => {
          if (!next) setNewBotIn(null);
        }}
        initialTeamId={newBotIn ?? undefined}
        onCreated={(created, inTeam) => go({ team: inTeam, bot: created.id })}
      />
    </div>
  );
}

function TeamSettings({ data, bots, onRemoved }: { data: TeamDetailResponse; bots: ReactNode; onRemoved: (notice: string) => void }) {
  const { team, ignored } = data;
  const { busy, errors, save, fail } = useSaver();
  const [avatarOpen, setAvatarOpen] = useState(false);
  const options = useQuery({ queryKey: ["bot-policy-options"], queryFn: () => botTeamsApi.policyOptions(), retry: false });
  const patch = (key: string, changes: BotTeamUpdateInput) => save(key, () => botTeamsApi.updateTeam(team.id, changes));
  const name = teamDisplayName(team);
  const quiet = team.quiet_hours;
  const quietOn = Boolean(quiet) && quiet?.enabled !== false;
  const routes = team.channel_routes ?? {};
  const botCount = team.non_boss_count;
  const locked = team.is_default || botCount > 0;

  const saveQuiet = (changes: { enabled?: boolean; start?: string; end?: string }) =>
    patch("quiet", { quiet_hours: { start: "22:00", end: "07:00", ...quiet, enabled: true, ...changes } });

  async function remove(hard: boolean) {
    // Team yang hilang membawa tabnya: suntingan di dalamnya tidak bisa dicapai lagi.
    if (Object.values(getTeamLayout(team.id).groups).some((group) => group.tabs.some((tab) => isDirty(tab.id)))) {
      return fail("remove", "Save or discard your file changes first.");
    }
    const ok = hard
      ? await confirmAction("The team, its Boss and its notes are removed. Chat history stays.", { title: `Delete ${name}?`, confirmLabel: "Delete team", destructive: true })
      : await confirmAction("The team is hidden from the sidebar. Chat history stays.", { title: `Archive ${name}?`, confirmLabel: "Archive team", destructive: true });
    if (ok && (await save("remove", () => botTeamsApi.removeTeam(team.id, hard)))) onRemoved(`${name} was ${hard ? "deleted" : "archived"}.`);
  }

  const listCount = (key: "allowed_tools" | "allowed_skills" | "allowed_mcp", available: string[] | undefined) => {
    const count = (team[key] ?? []).length - ignored[key].length;
    return available ? `${count} of ${available.length} allowed` : `${count} allowed`;
  };

  return (
    <>
      <PaneCard title="Identity" badge={team.default_work_mode === "full_access" ? <FullAccessPill /> : null}>
        <Row label="Photo and color" icon={<EntityAvatar entity={team} name={name} />}>
          <div role="group" aria-label="Team color" className="flex flex-wrap justify-end gap-1.5">
            {BOT_AVATAR_COLORS.map((swatch) => {
              const active = team.color_from === swatch.from && team.color_to === swatch.to;
              return (
                <UnstyledButton
                  key={swatch.id}
                  type="button"
                  aria-label={swatch.label}
                  aria-pressed={active}
                  className={cn("size-5 rounded-full border-hairline", active && "ring-2 ring-primary")}
                  style={{ background: avatarStyle(swatch.from, swatch.to).background }}
                  onClick={() => void patch("photo", { color_from: swatch.from, color_to: swatch.to })}
                />
              );
            })}
          </div>
          <Button size={24} variant="secondary" aria-label="Change photo" onClick={() => setAvatarOpen(true)}>
            Change
          </Button>
        </Row>
        <SaveError message={errors.photo} />
        <Row label="Name" htmlFor="team-name">
          <DraftText id="team-name" className="w-60 max-sm:w-40" value={name} onCommit={(next) => patch("name", { name: next })} />
        </Row>
        <SaveError message={errors.name} />
        <Row label="Description" htmlFor="team-description">
          <DraftText id="team-description" className="w-60 max-sm:w-40" value={team.description} onCommit={(next) => patch("description", { description: next })} />
        </Row>
        <SaveError message={errors.description} />
        <PaneSwitch label="Pinned in sidebar" description="Shown in the team switcher." checked={team.pinned} onCheckedChange={(pinned) => void patch("pinned", { pinned })} />
        <SaveError message={errors.pinned} />
      </PaneCard>
      <AvatarPicker open={avatarOpen} onOpenChange={setAvatarOpen} botName={name} value={team} onSelect={(avatar) => void patch("photo", avatar)} />

      {bots}

      <PaneCard title="Defaults for bots">
        <Row label="Engine and model" description="Engine: Works">
          <ModelSelect emptyLabel="Default routing" value={team.default_model ?? ""} onChange={(model) => void patch("model", { default_model: model || null })} />
        </Row>
        <SaveError message={errors.model} />
        <Row label="Answer style">
          <Select aria-label="Answer style" className={PANE_SELECT} value={team.default_style} options={STYLE_OPTIONS} onValueChange={(style) => style !== team.default_style && void patch("style", { default_style: style as BotStyle })} />
        </Row>
        <SaveError message={errors.style} />
        <Row
          label="Permission mode"
          description={
            team.default_work_mode === "full_access" ? (
              <span className="text-status-warning-text">Bots in this team never ask before acting, including scheduled runs. Shell commands can reach anything your Windows account can.</span>
            ) : (
              "Full access is never set by a draft or template."
            )
          }
        >
          <WorkModeControl value={team.default_work_mode} onChange={(mode) => void patch("mode", { default_work_mode: mode })} />
        </Row>
        <SaveError message={errors.mode} />
        <ListSetting
          label="Folders"
          description="Folders the bots may change."
          mode="lines"
          selected={team.allowed_folders ?? []}
          ignored={ignored.allowed_folders}
          busy={busy}
          error={errors.folders}
          onSave={(next) => patch("folders", { allowed_folders: next })}
        />
        <ListSetting
          label="Tools"
          description={listCount("allowed_tools", options.data?.tools)}
          selected={team.allowed_tools ?? []}
          options={options.data?.tools}
          ignored={ignored.allowed_tools}
          busy={busy}
          error={errors.tools}
          onSave={(next) => patch("tools", { allowed_tools: next })}
        />
        <ListSetting
          label="Skills"
          description={listCount("allowed_skills", options.data?.skills)}
          selected={team.allowed_skills ?? []}
          options={options.data?.skills}
          ignored={ignored.allowed_skills}
          busy={busy}
          error={errors.skills}
          onSave={(next) => patch("skills", { allowed_skills: next })}
        />
        <ListSetting
          label="Connectors"
          icon={connectorLogo}
          description={listCount("allowed_mcp", options.data?.mcp)}
          selected={team.allowed_mcp ?? []}
          options={options.data?.mcp}
          ignored={ignored.allowed_mcp}
          busy={busy}
          error={errors.mcp}
          onSave={(next) => patch("mcp", { allowed_mcp: next })}
        />
        <PaneNote>Every bot in this team starts with these. A bot can override any of them.</PaneNote>
      </PaneCard>

      <PaneCard title="Budget and notifications">
        <Row label="Monthly budget" htmlFor="team-budget" description="USD. Stops new runs in this team at the limit. The global budget still applies.">
          <DraftText
            id="team-budget"
            className="w-24 text-right"
            inputMode="decimal"
            placeholder="No limit"
            value={team.max_usd_per_month == null ? "" : String(team.max_usd_per_month)}
            onCommit={async (next) => {
              const amount = next.trim() ? Number(next) : null;
              if (amount !== null && !(Number.isFinite(amount) && amount > 0)) {
                fail("budget", "Enter an amount above 0, or leave it empty.");
                return false;
              }
              return patch("budget", { max_usd_per_month: amount });
            }}
          />
        </Row>
        <SaveError message={errors.budget} />
        <PaneSwitch label="Mute this team" checked={team.muted} onCheckedChange={(muted) => void patch("muted", { muted })} />
        <SaveError message={errors.muted} />
        <PaneSwitch label="Quiet hours" checked={quietOn} onCheckedChange={(enabled) => void saveQuiet({ enabled })} />
        {quietOn ? (
          <PaneBlock className="flex items-center justify-end gap-2">
            <TimeField aria-label="Quiet hours start" className="w-28" value={quiet?.start ?? ""} onChange={(start) => start !== quiet?.start && void saveQuiet({ start })} />
            <span aria-hidden="true">–</span>
            <TimeField aria-label="Quiet hours end" className="w-28" value={quiet?.end ?? ""} onChange={(end) => end !== quiet?.end && void saveQuiet({ end })} />
          </PaneBlock>
        ) : null}
        <SaveError message={errors.quiet} />
        {CHANNELS.map(([key, label, icon]) => {
          const entry = routes[key];
          // Daftar pengirim khusus (diisi lewat API) tidak ditimpa sakelar ini.
          const custom = entry !== undefined && typeof entry !== "boolean";
          return (
            <PaneSwitch
              key={key}
              icon={icon}
              label={`Default team for ${label}`}
              description={custom ? "Uses a custom sender list." : `Send /team ${team.slug} on ${label} to switch here at any time.`}
              checked={custom || entry === true}
              disabled={custom}
              onCheckedChange={(on) => {
                const next = { ...routes };
                if (on) next[key] = true;
                else delete next[key];
                void patch("channels", { channel_routes: next });
              }}
            />
          );
        })}
        <SaveError message={errors.channels} />
      </PaneCard>

      <PaneCard id="team-notes" title="Team notes">
        <PaneNote>Shared by every bot in this team. Quoted as notes, never as instructions.</PaneNote>
        <PaneBlock>
          <DraftText
            multiline
            aria-label="Team notes"
            value={data.docs.notes?.content ?? ""}
            onCommit={(content) => save("notes", () => botTeamsApi.saveTeamNotes(team.id, content))}
          />
        </PaneBlock>
        <SaveError message={errors.notes} />
      </PaneCard>

      <PaneCard title="Template">
        <Row label="Save as template" description="Exports the team, its bots and Soul seeds as a .md file. Soul text goes in as written; only recognized secret formats are masked. Memory is not exported.">
          <Button size={24} variant="secondary" disabled={busy} onClick={() => void save("export", async () => downloadTextFile(`${team.slug}.md`, await botTeamsApi.exportTeam(team.id), "text/markdown;charset=utf-8"))}>
            Export
          </Button>
        </Row>
        <SaveError message={errors.export} />
      </PaneCard>

      <PaneCard title="Archive or delete">
        <Row
          label="Delete team"
          description={
            team.is_default
              ? "The General team cannot be archived or deleted."
              : botCount > 0
                ? `Move or archive its ${botCount} ${botCount === 1 ? "bot" : "bots"} first. Chat history stays.`
                : "Chat history stays."
          }
        >
          <Button size={24} variant="secondary" disabled={locked || busy} onClick={() => void remove(false)}>
            Archive
          </Button>
          <Button size={24} variant="destructive" disabled={locked || busy} onClick={() => void remove(true)}>
            Delete team
          </Button>
        </Row>
        <SaveError message={errors.remove} />
      </PaneCard>
    </>
  );
}
