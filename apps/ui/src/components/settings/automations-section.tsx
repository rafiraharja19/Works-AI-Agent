import { ProactiveCard } from "@/components/settings/proactive-card";
import { ToolHooksCard } from "@/components/settings/tool-hooks-card";
import { WebhooksCard } from "@/components/settings/webhooks-card";

/** Pane Automations (14b 8.2e): semua yang jalan tanpa diketik pengguna; kartunya dipindah dari Subagents dan Approvals. */
export function AutomationsSection() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-footnote text-muted-foreground">Everything that runs without you typing, in one place. Scheduled jobs stay in Tasks.</p>
      <WebhooksCard />
      <ProactiveCard />
      <ToolHooksCard />
    </div>
  );
}
