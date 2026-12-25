/** Halaman pertama Teams & bots (satu daftar semua Team dengan Bot-nya) dan baris Bot yang juga dipakai halaman Team. */

import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { FullAccessPill } from "@/components/chat-toolbar-actions";
import { Badge, PaneCard, Row } from "@/components/kit";
import { PaneBlock, PaneNote } from "@/components/settings/pane-form";
import { EntityAvatar } from "@/components/settings/team-controls";
import { Button } from "@/components/ui/button";
import { formatRoleTag, formatWorkModeLabel, sortBotsBossFirst, teamDisplayName, useTeamBots, type BotPolicyFields, type BotTeamSummary } from "@/lib/bot-teams-api";

const PREVIEW = 5;
const NEW_BOT = "New bot";
const chevron = <ChevronRight aria-hidden="true" className="icon-sm text-muted-foreground" />;

/** `limit`: daftar di halaman rincian menampilkan 5 baris lalu "Show all <n>" (N-5). */
export function BotRows({ team, limit, onOpen, onNewBot }: { team: BotTeamSummary; limit?: boolean; onOpen: (botId: string) => void; onNewBot: () => void }) {
  const [all, setAll] = useState(false);
  const bots = sortBotsBossFirst(team.bots);
  const shown = limit && !all ? bots.slice(0, PREVIEW) : bots;
  // Bot hanya bisa Full access bila Timnya Full access; asal nilai diambil dari server (`policy.fields.work_mode`).
  const teamFull = team.default_work_mode === "full_access";
  const listed = useTeamBots(team.id).data;
  const modeOf = (id: string) => (teamFull ? (listed?.find((bot) => bot.id === id)?.policy?.fields as BotPolicyFields | undefined)?.work_mode : undefined);

  return (
    <>
      {shown.map((bot) => {
        const mode = modeOf(bot.id);
        const note = mode && (mode.source === "overridden" ? `Set on the bot: ${formatWorkModeLabel(mode.value)}` : "Inherited from the team");
        return (
          <Row key={bot.id} label={bot.name} description={note ? `${formatRoleTag(bot.role_tag)} · ${note}` : formatRoleTag(bot.role_tag)} icon={<EntityAvatar entity={bot} name={bot.name} />} onClick={() => onOpen(bot.id)}>
            {mode?.value === "full_access" ? <FullAccessPill /> : null}
            {bot.is_boss ? <Badge>Boss</Badge> : null}
            {chevron}
          </Row>
        );
      })}
      {limit && bots.length > PREVIEW ? (
        <PaneBlock>
          <Button size={24} variant="plain" aria-expanded={all} onClick={() => setAll((open) => !open)}>
            {all ? "Show less" : `Show all ${bots.length}`}
          </Button>
        </PaneBlock>
      ) : null}
      <Row label={NEW_BOT} icon={<Plus aria-hidden="true" className="size-4 text-muted-foreground" />} onClick={onNewBot} />
    </>
  );
}

/** Petunjuk pencarian ke bagian halaman Bot saat belum ada Bot terbuka. */
export const BotPickHint = ({ wanted }: { wanted: string }) => (
  <PaneNote role="status">
    <span data-bot-pick-hint="">Choose a bot to see its {wanted}.</span>
  </PaneNote>
);

export function TeamsList({
  teams,
  wanted,
  onOpen,
  onNewBot,
  onNewTeam,
}: {
  teams: BotTeamSummary[];
  wanted: string | null;
  onOpen: (teamId: string, botId?: string) => void;
  onNewBot: (teamId: string) => void;
  onNewTeam: () => void;
}) {
  return (
    <>
      <header className="flex flex-col gap-1">
        <h2 className="text-settings-title font-semibold text-foreground">Teams &amp; bots</h2>
        <p className="text-settings-page-desc text-muted-foreground">Set up each team and the bots that work in it.</p>
      </header>
      {wanted ? (
        <PaneCard>
          <BotPickHint wanted={wanted} />
        </PaneCard>
      ) : null}
      {teams.map((team) => (
        <PaneCard key={team.id}>
          <Row label={teamDisplayName(team)} description={team.description || undefined} icon={<EntityAvatar entity={team} name={teamDisplayName(team)} />} onClick={() => onOpen(team.id)}>
            {team.default_work_mode === "full_access" ? <FullAccessPill /> : null}
            {chevron}
          </Row>
          <BotRows team={team} onOpen={(botId) => onOpen(team.id, botId)} onNewBot={() => onNewBot(team.id)} />
        </PaneCard>
      ))}
      <Button size={24} variant="secondary" className="self-start" onClick={onNewTeam}>
        New team
      </Button>
    </>
  );
}
