/** Activity insights (36.5): satu baris di Usage & budget membuka halaman hitungan. Hanya angka; tanpa isi pesan atau biaya. */

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BarChart3, ChevronRight } from "lucide-react";
import { Trail } from "@/components/trail";
import { BrandLogo } from "@/components/provider-logo";
import { PaneCard, QueryState, Row } from "@/components/kit";
import { PANE_SELECT } from "@/components/settings/pane-form";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/select";
import { requestActivityWindow } from "@/lib/activity-window";
import { usageApi, type ActivityBot, type ActivityStats } from "@/lib/settings-api";

const PERIODS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
];
const BLOCKS = ["00–04", "04–08", "08–12", "12–16", "16–20", "20–24"];
const SOURCES: Record<string, string> = { desktop: "Desktop", "web-remote": "Web remote", telegram: "Telegram", whatsapp: "WhatsApp" };
const KINDS: Record<string, string> = { chat: "Chat replies", scheduled: "Scheduled tasks", background: "Background tasks", subagent: "Subagents", workflow: "Workflows", coding: "Coding agent" };

const number = new Intl.NumberFormat("en-US");
const dayLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const formatDay = (day: string) => dayLabel.format(new Date(`${day}T00:00:00Z`));

const useActivity = (days: string) => useQuery({ queryKey: ["usage", "activity", days], queryFn: () => usageApi.activity(Number(days)) });

const runsOf = (data: ActivityStats) => data.results.filter((row) => row.kind !== "chat").reduce((sum, row) => sum + row.done + row.stopped + row.failed, 0);
const automatedFailedOf = (data: ActivityStats) => data.results.filter((row) => row.kind !== "chat").reduce((sum, row) => sum + row.failed, 0);
const isEmpty = (data: ActivityStats) => data.messages_sent === 0 && data.waiting_now === 0 && data.results.every((row) => row.done + row.stopped + row.failed === 0);

export function ActivityInsightsRow() {
  const navigate = useNavigate();
  const { data } = useActivity("30");
  const summary = !data
    ? "When and what you use Works for"
    : isEmpty(data)
      ? "Nothing yet"
      : `${number.format(data.messages_sent)} messages · active ${data.active_days} of ${data.days} days · ${data.waiting_now} waiting`;
  return (
    <PaneCard>
      <Row label="Activity insights" description={summary} onClick={() => void navigate({ to: "/settings", search: { section: "usage", page: "activity" } })}>
        <ChevronRight aria-hidden="true" className="icon-sm text-muted-foreground" />
      </Row>
    </PaneCard>
  );
}

/** Jejak header halaman (pola `TeamsTrail`). */
export function ActivityTrail() {
  const navigate = useNavigate();
  return <Trail crumbs={[{ label: "Usage & budget", onClick: () => void navigate({ to: "/settings", search: { section: "usage" } }) }, { label: "Activity insights" }]} />;
}

function Stat({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-footnote text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-title font-semibold tabular-nums text-foreground">{value}</dd>
      {children ? <dd className="text-footnote text-muted-foreground">{children}</dd> : null}
    </div>
  );
}

/** Batang mendatar dengan angka tertulis: terbaca tanpa warna. */
function Bars({ rows }: { rows: { key: string; label: ReactNode; count: number }[] }) {
  const max = Math.max(...rows.map((row) => row.count), 1);
  return (
    <ul className="flex flex-col gap-1.5 px-5 py-3">
      {rows.map((row) => (
        <li key={row.key} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-2 text-footnote">
          <span className="flex min-w-0 items-center gap-1.5 text-foreground">{row.label}</span>
          <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            <span className="block h-full rounded-full bg-chart-1" style={{ width: `${(row.count / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums text-foreground">{number.format(row.count)}</span>
        </li>
      ))}
    </ul>
  );
}

function Table({ caption, head, rows }: { caption: string; head: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return (
    <div className="overflow-x-auto px-5 py-2">
      <table className="w-full min-w-96 text-left text-body">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border text-footnote text-muted-foreground">
            {head.map((title, index) => (
              <th key={title} scope="col" className={index ? "py-2 pl-3 text-right font-semibold" : "py-2 font-semibold"}>
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, index) => (
                <td key={index} className={index ? "py-2 pl-3 text-right tabular-nums" : "py-2"}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const botName = (bot: ActivityBot) =>
  bot.state === "none" ? "Works (no Bot)" : bot.state === "deleted" ? "Deleted Bot" : `${bot.name}${bot.state === "archived" ? " (archived)" : ""}`;

function byTeam(bots: ActivityBot[]) {
  const teams = new Map<string, { key: string; name: string; messages: number; runs: number; failed: number; waiting: number }>();
  for (const bot of bots) {
    const team = teams.get(bot.team_id) ?? { key: bot.team_id, name: bot.team_name ?? "Deleted Team", messages: 0, runs: 0, failed: 0, waiting: 0 };
    for (const key of ["messages", "runs", "failed", "waiting"] as const) team[key] += bot[key];
    teams.set(bot.team_id, team);
  }
  return [...teams.values()].sort((a, b) => b.messages - a.messages || b.runs - a.runs);
}

function Note({ children }: { children: ReactNode }) {
  return <p className="px-5 py-2.5 text-footnote leading-[1.45] text-muted-foreground">{children}</p>;
}

function Details({ data }: { data: ActivityStats }) {
  const [group, setGroup] = useState("bot");
  const max = Math.max(...data.daily.map((item) => item.count), 0);
  const rows =
    group === "bot"
      ? data.bots.map((bot) => ({ ...bot, key: `${bot.team_id}/${bot.bot_id}`, name: botName(bot) }))
      : byTeam(data.bots);
  return (
    <>
      <PaneCard title="Messages per day">
        <div className="px-5 py-3">
          <div role="img" aria-label={`Messages per day. Highest ${max}. Table below.`} className="flex h-24 items-end gap-px">
            {data.daily.map((item) => (
              <span key={item.day} title={`${formatDay(item.day)}: ${item.count}`} className="min-w-0 flex-1 rounded-t-sm bg-chart-1" style={{ height: max ? `${(item.count / max) * 100}%` : 0 }} />
            ))}
          </div>
          <div aria-hidden="true" className="mt-1 flex justify-between border-t border-border pt-1 text-footnote text-muted-foreground">
            <span>{formatDay(data.from)}</span>
            <span>Highest {number.format(max)}</span>
            <span>{formatDay(data.to)}</span>
          </div>
          <details className="mt-2 text-footnote">
            <summary className="cursor-pointer text-muted-foreground">Show as table</summary>
            <Table caption="Messages per day" head={["Day", "Messages"]} rows={data.daily.filter((item) => item.count).map((item) => ({ key: item.day, cells: [formatDay(item.day), number.format(item.count)] }))} />
          </details>
        </div>
      </PaneCard>
      <PaneCard title="Time of day">
        <Bars rows={BLOCKS.map((label, index) => ({ key: label, label, count: data.hours[index] ?? 0 }))} />
        <Note>Messages you sent, in your local time.</Note>
      </PaneCard>
      {data.sources.length > 0 ? (
        <PaneCard title="Where you wrote from">
          <Bars
            rows={data.sources.map((source) => ({
              key: source.channel,
              count: source.count,
              label: (
                <>
                  <BrandLogo name={source.channel} size="sm" />
                  {SOURCES[source.channel] ?? source.channel}
                </>
              ),
            }))}
          />
        </PaneCard>
      ) : null}
      <PaneCard
        title="Bots and Teams"
        actions={
          <Select
            aria-label="Group by"
            className={`${PANE_SELECT} w-auto`}
            value={group}
            onValueChange={setGroup}
            options={[
              { value: "bot", label: "By Bot" },
              { value: "team", label: "By Team" },
            ]}
          />
        }
      >
        <Table
          caption={group === "bot" ? "Activity by Bot" : "Activity by Team"}
          head={[group === "bot" ? "Bot" : "Team", "Messages", "Runs", "Failed", "Waiting now"]}
          rows={rows.map((row) => ({ key: row.key, cells: [row.name, number.format(row.messages), number.format(row.runs), number.format(row.failed), number.format(row.waiting)] }))}
        />
      </PaneCard>
      <PaneCard title="How work ended">
        <Table
          caption="How work ended"
          head={["Kind", "Done", "Stopped", "Failed", "Waiting now"]}
          rows={data.results.map((row) => ({ key: row.kind, cells: [KINDS[row.kind] ?? row.kind, number.format(row.done), number.format(row.stopped), number.format(row.failed), number.format(row.waiting)] }))}
        />
      </PaneCard>
    </>
  );
}

export function ActivityInsightsPage() {
  const navigate = useNavigate();
  const [days, setDays] = useState("30");
  const query = useActivity(days);
  const data = query.data;
  const openActivity = () => {
    requestActivityWindow();
    void navigate({ to: "/chat" });
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 text-footnote text-muted-foreground">When and what you use Works for.</p>
        <Select aria-label="Period" className={`${PANE_SELECT} w-auto`} value={days} onValueChange={setDays} options={PERIODS} />
      </div>
      <QueryState query={query}>
        {data && isEmpty(data) ? (
          <PaneCard>
            <div className="px-5 py-3">
              <EmptyState icon={BarChart3}>No activity in this period yet. Send a message and it shows up here.</EmptyState>
            </div>
          </PaneCard>
        ) : data ? (
          <>
            <PaneCard title="Overview">
              <dl className="grid grid-cols-2 gap-3 px-5 py-3 sm:grid-cols-4">
                <Stat label="Messages you sent" value={number.format(data.messages_sent)} />
                <Stat label="Active days" value={number.format(data.active_days)}>{`of ${data.days}`}</Stat>
                <Stat label="Automated runs" value={number.format(runsOf(data))}>{automatedFailedOf(data) ? `${number.format(automatedFailedOf(data))} failed` : "None failed"}</Stat>
                <Stat label="Waiting for you now" value={number.format(data.waiting_now)}>
                  {data.waiting_now > 0 ? (
                    <Button type="button" variant="secondary" size={24} onClick={openActivity}>
                      Open Activity
                    </Button>
                  ) : (
                    "Nothing"
                  )}
                </Stat>
              </dl>
            </PaneCard>
            <Details data={data} />
          </>
        ) : null}
        {data ? (
          <p className="px-1 text-footnote leading-[1.45] text-muted-foreground">
            Counted on this computer from records Works already keeps. Message text is never shown. Run records are kept for {data.log_days} days
            {data.log_days < data.days ? `, so run counts cover only the last ${data.log_days} days` : ""}. Incognito and side chats are not counted.
          </p>
        ) : null}
      </QueryState>
    </div>
  );
}
