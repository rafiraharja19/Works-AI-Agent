/** Galeri templat Tim dan Bot (35.8b, mockup-tim-bot.html Layar 5): lihat isinya dulu, baru salin sekali. */

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Initials } from "@/components/bots/team-draft-review";
import { connectorLogo } from "@/components/settings/team-controls";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  botTeamsApi,
  extractBotApiError,
  formatWorkModeLabel,
  useBotTeams,
  type BotRecord,
  type BotTeamSummary,
  type BotWorkMode,
  type TemplateBot,
} from "@/lib/bot-teams-api";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function cadence({ kind, spec }: NonNullable<TemplateBot["schedule"]>): string {
  const time = typeof spec.time === "string" ? ` at ${spec.time}` : "";
  if (kind === "weekly" && Array.isArray(spec.days)) return `Weekly on ${spec.days.map((day) => DAYS[Number(day)]).join(", ")}${time}`;
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)}${time}`;
}

function ScheduleChip({ name }: { name: string }) {
  return (
    <span className="inline-flex items-center gap-1 self-start rounded-full bg-surface-2 px-2 py-0.5 text-caption text-muted-foreground">
      <Bell className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
      {`${name} (off)`}
    </span>
  );
}

function Listed({ label, items, icon }: { label: string; items: string[]; icon?: (item: string) => ReactNode }) {
  if (items.length === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="text-muted-foreground">{`${label}:`}</span>
      {items.map((item) => (
        <span key={item} className="inline-flex items-center gap-1">
          {icon?.(item)}
          {item}
        </span>
      ))}
    </p>
  );
}

function BotDetails({ bot, warnings }: { bot: TemplateBot; warnings: string[] }) {
  return (
    <li className="flex gap-3 rounded-xl border-hairline bg-surface p-3">
      <Initials name={bot.name} colorFrom={bot.color_from} colorTo={bot.color_to} avatarRef={bot.avatar_ref} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-footnote break-words">
        <p className="text-callout font-medium">{bot.name}</p>
        <p className="text-muted-foreground">{`${bot.description} Permission mode: ${formatWorkModeLabel(bot.work_mode as BotWorkMode)}.`}</p>
        <p className="whitespace-pre-wrap">{bot.soul}</p>
        <Listed label="Tools" items={bot.tools} />
        <Listed label="Skills" items={bot.skills} />
        <Listed label="Connectors" items={bot.mcp} icon={connectorLogo} />
        {bot.schedule ? (
          <div className="flex flex-col gap-1">
            <ScheduleChip name={bot.schedule.name} />
            <p className="text-muted-foreground">{`${cadence(bot.schedule)}: ${bot.schedule.instruction}`}</p>
          </div>
        ) : null}
        {warnings.map((message) => (
          <p key={message} className="rounded-control bg-status-warning-bg px-2 py-1 text-status-warning-text">
            {message}
          </p>
        ))}
      </div>
    </li>
  );
}

export type TemplateGalleryProps = {
  kind: "team" | "bot";
  /** Tim tujuan untuk templat Bot. */
  teamId?: string;
  modeSwitch: ReactNode;
  onCreatedTeam?: (team: BotTeamSummary, boss: BotRecord | null) => void;
  onCreatedBot?: (bot: BotRecord, teamId: string) => void;
  onBusyChange: (busy: boolean) => void;
  onCancel: () => void;
};

export function TemplateGallery({ kind, teamId, modeSwitch, onCreatedTeam, onCreatedBot, onBusyChange, onCancel }: TemplateGalleryProps) {
  const { createTeamFromTemplate, createBotFromTemplate } = useBotTeams();
  const catalog = useQuery({ queryKey: ["bot-templates"], queryFn: () => botTeamsApi.listTemplates(), retry: false });
  const [openId, setOpenId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const templates =
    kind === "team"
      ? (catalog.data?.teams ?? []).map((item) => ({ id: item.id, name: item.name, description: item.description, bots: item.bots, warnings: item.warnings }))
      : (catalog.data?.bots ?? []).map((item) => ({ id: item.id, name: item.bot.name, description: item.bot.description, bots: [item.bot], warnings: item.warnings }));
  const opened = templates.find((item) => item.id === openId);
  const title = kind === "team" ? "Team templates" : "Bot templates";

  async function use(templateId: string) {
    setSaving(true);
    onBusyChange(true);
    setError(null);
    try {
      if (kind === "team") {
        const created = await createTeamFromTemplate(templateId);
        onCreatedTeam?.(created.team, created.boss);
      } else if (teamId) {
        const created = await createBotFromTemplate({ templateId, teamId });
        onCreatedBot?.(created.bot, teamId);
      }
    } catch (err) {
      setError(extractBotApiError(err, "Could not use the template. Try again."));
    } finally {
      setSaving(false);
      onBusyChange(false);
    }
  }

  return (
    <div data-template-gallery="" className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{opened ? opened.name : title}</DialogTitle>
        <DialogDescription>
          A template is copied once: bots, Soul seeds, skills, and schedules that start turned off. Later template updates never change your
          team. Events that need your own folder or channel are offered in each bot&apos;s first chat.
        </DialogDescription>
      </DialogHeader>

      {modeSwitch}

      {catalog.isPending ? <p className="text-footnote text-muted-foreground">Loading templates…</p> : null}
      {catalog.isError ? (
        <div role="alert" className="flex items-center gap-2 text-footnote text-status-danger-text">
          {extractBotApiError(catalog.error, "Could not load the templates.")}
          <Button size={24} variant="secondary" onClick={() => void catalog.refetch()}>
            Try again
          </Button>
        </div>
      ) : null}

      {opened ? (
        <ul className="flex flex-col gap-2">
          {opened.bots.map((bot, index) => (
            <BotDetails key={bot.name} bot={bot} warnings={opened.warnings.filter((item) => item.bot === index).map((item) => item.message)} />
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((item) => (
            <li key={item.id} data-template={item.id} className="flex flex-col gap-2 rounded-xl border-hairline bg-surface p-3">
              <p className="text-callout font-medium">{item.name}</p>
              <p className="text-footnote text-muted-foreground">{item.description}</p>
              <div className="flex flex-wrap gap-1">
                {item.bots.map((bot) => (
                  <Initials key={bot.name} name={bot.name} colorFrom={bot.color_from} colorTo={bot.color_to} avatarRef={bot.avatar_ref} />
                ))}
              </div>
              {item.bots.map((bot) => (bot.schedule ? <ScheduleChip key={bot.name} name={bot.schedule.name} /> : null))}
              <Button size={24} variant="secondary" className="mt-auto self-start" aria-label={`Use template: ${item.name}`} onClick={() => setOpenId(item.id)}>
                Use template
              </Button>
            </li>
          ))}
        </ul>
      )}

      {error ? (
        <p role="alert" className="rounded-control bg-status-danger-bg px-3 py-2 text-footnote text-status-danger-text">
          {error}
        </p>
      ) : null}

      <DialogFooter>
        {opened ? (
          <>
            <Button variant="secondary" disabled={saving} onClick={() => { setOpenId(null); setError(null); }}>
              Back
            </Button>
            <Button variant="primary" disabled={kind === "bot" && !teamId} loading={saving} onClick={() => void use(opened.id)}>
              {kind === "team" ? "Create team" : "Add bot"}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}
