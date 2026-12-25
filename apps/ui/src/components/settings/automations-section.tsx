import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, PaneCard, Row, useAction } from "@/components/kit";
import { PaneNote } from "@/components/settings/pane-form";
import { ProactiveCard } from "@/components/settings/proactive-card";
import { ToolHooksCard } from "@/components/settings/tool-hooks-card";
import { WebhooksCard } from "@/components/settings/webhooks-card";
import { Switch } from "@/components/ui/switch";
import { apiJson } from "@/lib/api";
import { useAutomationPause } from "@/lib/automation-paused";
import { formatClock, formatWhen } from "@/lib/format-when";
import { describeSchedule, scheduleApi } from "@/lib/tasks-api";

const DAY_MS = 86_400_000;

/** "14:02" hari ini; hari lain lewat `formatWhen` ("yesterday", "Nov 17, 3:05 PM"). */
export function sinceText(iso: string): string {
  const ms = new Date(iso).getTime();
  return Math.abs(Date.now() - ms) < DAY_MS && new Date(ms).toDateString() === new Date().toDateString() ? formatClock(iso) : formatWhen(iso, { time: true });
}

/** Henti darurat (22.6-b, M-80, K-V5): satu sakelar untuk semua yang mulai sendiri. Keadaan sama dengan menu tray dan perintah /pause di Telegram dan WhatsApp. */
function PauseCard() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const { paused, since, ready } = useAutomationPause();
  const toggle = async (value: boolean) => {
    if (await run(() => apiJson("/api/ui-settings", { method: "PUT", json: { automation_paused: value } }), value ? "Automations paused" : "Automations resumed")) await queryClient.invalidateQueries({ queryKey: ["ui-settings"] });
  };
  return (
    <PaneCard title="Pause automations" actions={<Switch aria-label="Pause automations" checked={paused} disabled={busy || !ready} onCheckedChange={toggle} />}>
      <PaneNote>
        {paused
          ? `${since ? `Paused since ${sinceText(since)}. ` : ""}Schedules, proactive checks, starts from other apps, background learning, and messages from Telegram, WhatsApp, and email wait. Running Full access tasks are stopped, and so are background programs started in Full access. Other running tasks and background work continue; stop those from the chat, Jobs, or Background.`
          : "Stops everything that starts on its own, any running Full access task, and background programs started in Full access, in one step. Also in the tray menu, and as /pause in Telegram and WhatsApp."}
      </PaneNote>
    </PaneCard>
  );
}

/** Jadwal aktif dan keadaannya saat dijeda (mockup 22.6-b): yang sudah jatuh tempo menunggu, lalu mengikuti catch_up setelah dilanjutkan. */
function ScheduledCard() {
  const { paused } = useAutomationPause();
  const query = useQuery({ queryKey: ["schedule-jobs"], queryFn: scheduleApi.list });
  const jobs = (query.data ?? []).filter((job) => job.status === "active");
  if (jobs.length === 0) return null;
  return (
    <PaneCard title="Scheduled tasks">
      {jobs.map((job) => {
        const overdue = paused && job.next_run_at !== null && new Date(job.next_run_at).getTime() <= Date.now();
        const description = overdue ? `Was due ${formatWhen(job.next_run_at, { time: true })} · ${job.catch_up === "skip" ? "skipped after you resume" : "runs once after you resume"}` : describeSchedule(job.schedule_kind, job.schedule_spec);
        return (
          <Row key={job.id} label={job.name} description={description}>
            {paused ? <Badge tone="warn">Paused</Badge> : null}
          </Row>
        );
      })}
    </PaneCard>
  );
}

/** Pane Automations (14b 8.2e): semua yang jalan tanpa diketik pengguna. */
export function AutomationsSection() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-footnote text-muted-foreground">Everything that runs without you typing, in one place. Scheduled jobs stay in Tasks.</p>
      <PauseCard />
      <ScheduledCard />
      <WebhooksCard />
      <ProactiveCard />
      <ToolHooksCard />
    </div>
  );
}
