import { ChevronDown, ChevronRight, Crown, Star } from "lucide-react";
import { subDays } from "date-fns";
import { TeamAvatar } from "@/components/bots/team-list";
import { teamSizeProps } from "@/lib/team-size";
import { ChannelFilterBar, ChannelIcon } from "@/components/sidebar-recents";
import { StatusIcon } from "@/components/ui/status-icon";
import type { ConversationRow } from "@/lib/conversations";
import { arrangeRecents, arrangeTeams, type SidebarLayout } from "@/lib/sidebar-layout";
import { cn } from "@/lib/utils";

/**
 * Isi Teams dan Recents pada pratinjau Settings › Sidebar: contoh karangan dari `docs/design/mockup-sidebar-kustom.html`,
 * disusun dengan fungsi yang sama dengan sidebar asli. Tidak ada data pengguna dan tidak ada panggilan API.
 */

type Bot = { name: string; line: string; unread?: boolean };
type Team = { name: string; line: string; time: string; busy: boolean; waiting: number; latest: number; bots: Bot[] };

// Urutan "My order" sengaja berbeda dari ketiga urutan lain supaya tiap pilihan terlihat.
const TEAMS: Team[] = [
  { name: "Old crew", line: "Old team chat", time: "Dec 12", busy: false, waiting: 0, latest: 1, bots: [] },
  { name: "General", line: "Noted", time: "6:48 PM", busy: true, waiting: 0, latest: 2, bots: [] },
  {
    name: "Video",
    line: "Narrator: Narrator setup",
    time: "6:50 PM",
    busy: false,
    waiting: 2,
    latest: 3,
    bots: [
      { name: "Boss Video", line: "Noted" },
      { name: "Editor", line: "Editor setup" },
      { name: "Narrator", line: "Narrator setup", unread: true },
    ],
  },
];

export function PreviewTeams({ layout, rail = false }: { layout: SidebarLayout; rail?: boolean }) {
  const teams = arrangeTeams(TEAMS, layout, (team) => ({ ...team, active: false, pinned: false }));
  const sub = layout.size?.sub ?? "below";
  return (
    <div data-team-list={rail ? "rail" : "expanded"} {...(rail ? {} : teamSizeProps(layout.size, layout.row, true))} className={cn("flex flex-col gap-0.5", rail ? "items-center py-2" : "px-0.5")}>
      {teams.map((team) => {
        const Chevron = team.bots.length ? ChevronDown : ChevronRight;
        const avatar = (
          <TeamAvatar name={team.name} colorFrom="" colorTo="" size={rail ? "rail" : "md"} active={team.name === "Video"} signal={team.waiting ? "approval" : "idle"} counts={{ approval: team.waiting, question: 0, working: 0, unread: 0, failed: 0 }} still />
        );
        return (
          <div key={team.name} data-preview-team={team.name} className={cn("flex flex-col", rail && "items-center gap-0.5")}>
            {rail ? (
              avatar
            ) : (
              // Susunan sama dengan baris asli, supaya aturan ukuran di `styles.css` berlaku juga di sini.
              <div data-team-row="" className={cn("flex items-center rounded-control px-1 py-1", team.name === "Video" && "bg-shell-selected")}>
                <span data-team-select="" className="flex min-w-0 flex-1 items-center gap-2 px-1 py-0.5">
                  {avatar}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-baseline gap-1">
                      <span data-row-name="" className="min-w-0 flex-1 truncate text-callout font-medium text-foreground">{team.name}</span>
                      <span className="shrink-0 text-caption tabular-nums text-muted-foreground">{team.time}</span>
                    </span>
                    {sub === "below" ? <span data-row-sub="" className="truncate text-caption text-muted-foreground">{team.line}</span> : null}
                  </span>
                </span>
                <Chevron className="icon-sm mx-1 shrink-0 text-muted-foreground" strokeWidth={1.75} />
              </div>
            )}
            {team.bots.length === 0 ? null : (
              <div data-team-bots="" className={cn("flex flex-col gap-0.5", rail ? "items-center" : "ml-4 mt-0.5 border-l border-border-strong pb-1 pl-2.5")}>
                {team.bots.map((bot) =>
                  rail ? (
                    <TeamAvatar key={bot.name} name={bot.name} colorFrom="" colorTo="" size="sm" />
                  ) : (
                    <div key={bot.name} data-bot-row="" className="flex min-h-8 items-center gap-2 px-1.5 py-1">
                      <TeamAvatar name={bot.name} colorFrom="" colorTo="" size="sm" />
                      <span data-row-text="" className="flex min-w-0 flex-1 flex-col">
                        <span data-row-name="" className="flex items-center gap-1 text-footnote font-medium text-foreground">
                          {bot.name.startsWith("Boss") ? <Crown className="icon-sm shrink-0 text-status-warning-text" strokeWidth={1.75} /> : null}
                          <span className="min-w-0 truncate">{bot.name}</span>
                        </span>
                        {sub !== "none" ? <span data-row-sub="" className="truncate text-caption text-muted-foreground">{bot.line}</span> : null}
                      </span>
                      {bot.unread ? <StatusIcon state="unread" /> : null}
                    </div>
                  ),
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const chat = (title: string, daysAgo: number, order: number, origin_channel: ConversationRow["origin_channel"] = "desktop", pinned = false) => {
  const at = new Date(subDays(new Date(), daysAgo).getTime() - order).toISOString();
  return { title, origin_channel, pinned, last_message_at: at, updated_at: at };
};

const chats = () => [
  chat("Budget 2027", 1, 0, "desktop", true),
  chat("Narrator setup", 0, 1),
  chat("Noted", 0, 2),
  chat("Fix the export script", 0, 3),
  chat("Release notes", 1, 4),
  chat("Invoice draft", 1, 5, "telegram"),
  chat("Garden plan", 3, 6, "telegram"),
  chat("Compare laptops", 3, 7),
  chat("Trip to Bandung", 3, 8),
  chat("Meeting summary", 3, 9),
];

const row = (title: string, indent: boolean) => (
  <div key={title} data-preview-chat="" className={cn("flex min-h-[30px] items-center rounded-control text-callout text-muted-foreground", indent ? "pl-7 pr-2.5" : "px-2.5")}>
    <span className="min-w-0 truncate">{title}</span>
  </div>
);

export function PreviewRecents({ layout }: { layout: SidebarLayout }) {
  const { pinned, showFilter, filterOptions, grouped, sections } = arrangeRecents(chats(), layout, "all");
  return (
    <div data-sidebar-recents="" className="flex flex-col space-y-0.5 px-1">
      {pinned.length === 0 ? null : (
        <div>
          <p className="flex items-center gap-1.5 px-2.5 pb-1 pt-1 text-footnote text-muted-foreground">
            <Star className="icon-sm shrink-0" />
            Starred
          </p>
          {pinned.map((entry) => row(entry.title, false))}
        </div>
      )}
      {showFilter ? (
        <div data-preview-filter="">
          <ChannelFilterBar value="all" options={filterOptions} onChange={() => {}} />
        </div>
      ) : null}
      {sections.map((section) => (
        <div key={section.id}>
          {grouped ? (
            <p className="flex items-center gap-2 px-2.5 py-1.5 text-footnote text-muted-foreground">
              <ChevronDown className="icon-sm" />
              <ChannelIcon id={section.id} />
              <span className="min-w-0 flex-1 truncate">{section.label}</span>
              <span>{section.count}</span>
            </p>
          ) : null}
          {section.groups.map(([label, rows]) => (
            <div key={label}>
              {label ? <p className={cn("pb-0.5 pr-2.5 pt-1 text-caption text-muted-foreground", grouped ? "pl-7" : "pl-2.5")}>{label}</p> : null}
              {rows.map((entry) => row(entry.title, grouped))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
