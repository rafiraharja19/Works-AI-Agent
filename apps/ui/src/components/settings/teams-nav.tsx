/** Navigasi Settings › Teams & bots: sub-halaman di URL (`team`, `bot`) dan jejaknya (N-2, N-8). */

import { useNavigate, useSearch } from "@tanstack/react-router";
import { Trail } from "@/components/trail";
import { teamDisplayName, useBotTeams } from "@/lib/bot-teams-api";

export type TeamsPage = { team?: string; bot?: string };

export function useTeamsNav() {
  const navigate = useNavigate();
  const { team, bot } = useSearch({ strict: false }) as TeamsPage;
  /** `force`: pindah karena halamannya sudah tidak ada (diarsipkan, dihapus, dipindah), tanpa tanya draf. */
  const go = (to: TeamsPage, { replace = false, force = false } = {}) =>
    void navigate({ to: "/settings", search: { section: "teams", ...to }, replace, ignoreBlocker: force });
  return { team, bot, go };
}

export function TeamsTrail() {
  const { team: teamId, bot: botId, go } = useTeamsNav();
  const { teams } = useBotTeams();
  const team = teams.find((item) => item.id === teamId);
  const crumbs: { label: string; to: TeamsPage }[] = [{ label: "Teams & bots", to: {} }];
  if (teamId) crumbs.push({ label: team ? teamDisplayName(team) : "Team", to: { team: teamId } });
  if (teamId && botId) crumbs.push({ label: team?.bots.find((bot) => bot.id === botId)?.name ?? "Bot", to: { team: teamId, bot: botId } });
  return <Trail crumbs={crumbs.map((crumb) => ({ label: crumb.label, onClick: () => go(crumb.to) }))} />;
}
