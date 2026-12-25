/** Tab Notifications pada halaman Bot (35.7b): bisukan dan tiga jenis notifikasi; bawaan semua menyala. */

import { useState } from "react";
import { PaneCard } from "@/components/kit";
import { PaneNote, PaneSwitch } from "@/components/settings/pane-form";
import { useSaver } from "@/components/settings/team-form";
import { Button } from "@/components/ui/button";
import { botTeamsApi, type BotNotifyPrefs, type BotRecord, type TeamQuietHours } from "@/lib/bot-teams-api";

const KINDS: { key: "needs_attention" | "done" | "failed"; label: string }[] = [
  { key: "needs_attention", label: "Needs permission or an answer" },
  { key: "done", label: "Task finished" },
  { key: "failed", label: "Task failed" },
];

export function BotAlerts({ bot, quietHours }: { bot: BotRecord; quietHours?: TeamQuietHours | null }) {
  const { busy, errors, save } = useSaver();
  const [attempt, setAttempt] = useState<BotNotifyPrefs>({});
  const prefs = bot.notify_prefs ?? {};
  const muted = prefs.muted === true;
  const store = (next: BotNotifyPrefs) => {
    setAttempt(next);
    void save("notify", () => botTeamsApi.updateBot(bot.id, { notify_prefs: next }));
  };
  const hours = quietHours?.enabled && quietHours.start && quietHours.end ? ` (${quietHours.start}–${quietHours.end})` : "";

  return (
    <PaneCard title="Notifications">
      <PaneSwitch label={`Mute ${bot.name}`} description="The sidebar dot still shows." checked={muted} disabled={busy} onCheckedChange={(value) => store({ ...prefs, muted: value })} />
      {KINDS.map(({ key, label }) => (
        <PaneSwitch key={key} label={label} checked={prefs[key] !== false} disabled={busy || muted} onCheckedChange={(value) => store({ ...prefs, [key]: value })} />
      ))}
      {errors.notify ? (
        <PaneNote role="alert" className="text-destructive-text">
          Notification settings were not saved.{" "}
          <Button size={24} variant="secondary" disabled={busy} onClick={() => store(attempt)}>
            Save again
          </Button>
        </PaneNote>
      ) : null}
      <PaneNote>{muted ? `Muted: no alerts, even when ${bot.name} needs your permission.` : `Team mute and quiet hours${hours} still apply.`}</PaneNote>
    </PaneCard>
  );
}
