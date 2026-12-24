/** Navigasi Settings › Teams & bots: sub-halaman di URL (`team`, `bot`) dan jejaknya (N-2, N-8). */

import { Fragment } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { UnstyledButton } from "@/components/ui/unstyled";
import { teamDisplayName, useBotTeams } from "@/lib/bot-teams-api";
import { cn } from "@/lib/utils";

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
  return crumbs.map((crumb, index) => {
    // < md: hanya induk langsung dan halaman aktif.
    const far = index < crumbs.length - 2;
    const last = index === crumbs.length - 1;
    return (
      <Fragment key={index}>
        {index > 0 ? <ChevronRight aria-hidden="true" className={cn("icon-sm shrink-0", index <= crumbs.length - 2 && "max-md:hidden")} /> : null}
        {last ? (
          <span aria-current="page" className="truncate font-medium text-foreground">
            {crumb.label}
          </span>
        ) : (
          <UnstyledButton type="button" onClick={() => go(crumb.to)} className={cn("cursor-pointer truncate rounded-md hover:text-foreground", far && "max-md:hidden")}>
            {crumb.label}
          </UnstyledButton>
        )}
      </Fragment>
    );
  });
}
