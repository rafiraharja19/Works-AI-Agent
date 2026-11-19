import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PaneCard, useAction } from "@/components/kit";
import { PaneNote } from "@/components/settings/pane-form";
import { ProactiveCard } from "@/components/settings/proactive-card";
import { ToolHooksCard } from "@/components/settings/tool-hooks-card";
import { WebhooksCard } from "@/components/settings/webhooks-card";
import { Switch } from "@/components/ui/switch";
import { apiJson } from "@/lib/api";
import { formatWhen } from "@/lib/format-when";

type UiSettings = { automation_paused?: boolean; automation_paused_since?: string | null };

/** Henti darurat (22.6-b, M-80, K-V5): satu sakelar untuk semua yang mulai sendiri. Keadaan sama dengan menu tray dan perintah /pause di Telegram dan WhatsApp. */
function PauseCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["ui-settings"], queryFn: () => apiJson<UiSettings>("/api/ui-settings") });
  const { busy, run } = useAction();
  const paused = query.data?.automation_paused === true;
  const since = query.data?.automation_paused_since;
  const toggle = async (value: boolean) => {
    if (await run(() => apiJson("/api/ui-settings", { method: "PUT", json: { automation_paused: value } }), value ? "Automations paused" : "Automations resumed")) await queryClient.invalidateQueries({ queryKey: ["ui-settings"] });
  };
  return (
    <PaneCard title="Pause automations" actions={<Switch aria-label="Pause automations" checked={paused} disabled={busy || !query.data} onCheckedChange={toggle} />}>
      <PaneNote>
        {paused
          ? `${since ? `Paused ${formatWhen(since, { time: true })}. ` : ""}Schedules, proactive checks, webhooks, background learning, and messages from Telegram, WhatsApp, and email wait. Tasks that are already running continue; stop those from the chat.`
          : "Stops everything that starts on its own, in one step. Also in the tray menu, and as /pause in Telegram and WhatsApp."}
      </PaneNote>
    </PaneCard>
  );
}

/** Pane Automations (14b 8.2e): semua yang jalan tanpa diketik pengguna. */
export function AutomationsSection() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-footnote text-muted-foreground">Everything that runs without you typing, in one place. Scheduled jobs stay in Tasks.</p>
      <PauseCard />
      <WebhooksCard />
      <ProactiveCard />
      <ToolHooksCard />
    </div>
  );
}
