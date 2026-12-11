import { useState } from "react";
import { BrandLogo } from "@/components/provider-logo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { PaneCard, QueryState, Row, useAction } from "@/components/kit";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { apiJson, type DesktopBridge, DesktopSettings, DesktopSettingsPatch, NotifyEvent } from "@/lib/api";
import { formatClock } from "@/lib/format-when";
import { cn } from "@/lib/utils";

type Item = { event: NotifyEvent; label: string; description?: string };

/** Kelompok kategori menurut mockup `notifications` (jenis kejadian = kunci `notifyEvents`). */
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Chat",
    items: [
      { event: "response_done", label: "Finished responses", description: "Long answers that finish while you are away." },
      { event: "needs_answer", label: "Needs your answer", description: "A question is waiting." },
      { event: "background_done", label: "Background tasks", description: "Delegated work that finished or failed." },
    ],
  },
  {
    title: "Scheduled work",
    items: [
      { event: "completed", label: "Task finished" },
      { event: "failed", label: "Task failed" },
      { event: "needs_approval", label: "Needs approval (chat and tasks)" },
      { event: "missed", label: "Missed run" },
      { event: "reminder", label: "Reminders due" },
    ],
  },
  {
    title: "Inbox and app",
    items: [
      { event: "inbox", label: "New items in Inbox", description: "Skill suggestions and summaries." },
      { event: "update", label: "Update ready", description: "A new version of Works is downloaded." },
    ],
  },
];

/** Pilihan jam per 30 menit ("HH:MM"), sama dengan nilai yang diterima `quietHours` di proses utama. */
const TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const value = `${String(Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`;
  // Nilai tetap "HH:MM" (dibaca proses utama); hanya label yang memakai jam 12 ("10:00 PM").
  return { value, label: formatClock(new Date(2000, 0, 1, Math.floor(index / 2), index % 2 ? 30 : 0)) };
});

/** Kartu grup; yang bergantung pada saklar desktop meredup saat saklar itu mati (`group-data-[off=true]`). */
function PaneGroup({ title, dependent, children }: { title: string; dependent?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("mb-3 transition-opacity duration-(--duration-fast) ease-(--ease-standard)", dependent && "group-data-[off=true]:opacity-40")}>
      <PaneCard title={title}>{children}</PaneCard>
    </div>
  );
}

function Pane({ bridge }: { bridge: DesktopBridge }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["desktop-settings"], queryFn: () => bridge.getSettings() });
  const { busy, run } = useAction();
  const [customize, setCustomize] = useState(false);
  // Simpan otomatis: tiap perubahan langsung ditulis ke proses utama dan menampilkan toast "Saved".
  const save = async (patch: DesktopSettingsPatch) => {
    if (await run(() => bridge.setSettings(patch), "Saved")) await queryClient.invalidateQueries({ queryKey: ["desktop-settings"] });
  };
  // Saklar Telegram global ada di backend (`/api/ui-settings`), karena pengirim Telegram ada di sana.
  const ui = useQuery({ queryKey: ["ui-settings"], queryFn: () => apiJson<{ notify_telegram: boolean }>("/api/ui-settings") });
  const saveTelegram = async (value: boolean) => {
    if (await run(() => apiJson("/api/ui-settings", { method: "PUT", json: { notify_telegram: value } }), "Saved")) await queryClient.invalidateQueries({ queryKey: ["ui-settings"] });
  };
  const toggle = (label: string, key: keyof Pick<DesktopSettings, "notifications" | "notifyOnlyUnfocused" | "notifySound">, settings: DesktopSettings, hint?: string, disabled = busy) => (
    <Row label={label} description={hint}>
      <Switch aria-label={label} checked={settings[key]} disabled={disabled} onCheckedChange={(value) => save({ [key]: value })} />
    </Row>
  );

  const off = query.data ? !query.data.settings.notifications : false;
  // Saklar di grup yang mati benar-benar `disabled` (tidak bisa difokus atau diubah lewat keyboard), bukan hanya diredupkan.
  const dependentOff = busy || off;
  return (
    <QueryState query={query}>
      {query.data ? (
        <div className="group" data-off={off}>
          <p className="px-1 pb-3 text-callout text-muted-foreground">Preferences for alerts from the desktop app. Items that need your decision always wait in Inbox.</p>
          <PaneGroup title="Channels">
            {toggle("Desktop notifications", "notifications", query.data.settings, "Windows notifications from Works.")}
            <Row label="Test notification" description="Sends one notification to check that Windows shows it.">
              <Button size={24} variant="secondary" disabled={busy || off} onClick={() => run(() => bridge.testNotification(), "Test notification sent")}>
                Send a test notification
              </Button>
            </Row>
            <Row
              label={
                <span className="inline-flex items-center gap-2">
                  <BrandLogo name="telegram" />
                  Telegram notifications
                </span>
              }
              description="Turns off every Telegram notification. Each scheduled task still picks its own channels in Tasks.">
              <Switch aria-label="Telegram notifications" checked={ui.data?.notify_telegram ?? true} disabled={busy || !ui.data} onCheckedChange={saveTelegram} />
            </Row>
          </PaneGroup>
          <div className="mb-3">
            <Button size={24} variant="secondary" aria-expanded={customize} onClick={() => setCustomize((open) => !open)}>
              Customize
            </Button>
          </div>
          {customize ? (
            <>
            <PaneGroup title="Delivery" dependent>
              {toggle("Only when Works is in the background", "notifyOnlyUnfocused", query.data.settings, "Skip alerts while the window is focused.", dependentOff)}
              {toggle("Play sound", "notifySound", query.data.settings, undefined, dependentOff)}
            </PaneGroup>
            <PaneGroup title="Quiet hours" dependent>
              <Row label="Pause desktop alerts on a schedule" description="Items that need you still appear in Inbox.">
                <Switch aria-label="Quiet hours" checked={query.data.settings.quietHours.enabled} disabled={dependentOff} onCheckedChange={(enabled) => save({ quietHours: { enabled } })} />
              </Row>
              {query.data.settings.quietHours.enabled ? (
                <div className="flex items-center gap-2.5 border-t-[0.5px] border-border px-3.5 py-[9px] text-callout">
                  {(["from", "to"] as const).map((field) => (
                    <span key={field} className="flex items-center gap-2.5 first:mr-3">
                      <span className="text-foreground">{field === "from" ? "From" : "To"}</span>
                      <Select
                        aria-label={field === "from" ? "Quiet hours from" : "Quiet hours to"}
                        className="w-[88px] text-footnote tabular-nums"
                        selectorIcon
                        disabled={dependentOff}
                        value={query.data.settings.quietHours[field]}
                        options={TIME_OPTIONS}
                        onValueChange={(value) => save({ quietHours: { [field]: value } })}
                      />
                    </span>
                  ))}
                </div>
              ) : null}
            </PaneGroup>
            {GROUPS.map((group) => (
              <PaneGroup key={group.title} title={group.title} dependent>
                {group.items.map((item) => (
                  <Row key={item.event} label={item.label} description={item.description}>
                    <Switch aria-label={item.label} checked={query.data.settings.notifyEvents[item.event]} disabled={dependentOff} onCheckedChange={(value) => save({ notifyEvents: { [item.event]: value } })} />
                  </Row>
                ))}
              </PaneGroup>
            ))}
            </>
          ) : null}
        </div>
      ) : null}
    </QueryState>
  );
}

/** Pane Notifications (14b.21k): preferensi notifikasi OS dan Telegram; tiap perubahan tersimpan otomatis. Hanya ada di aplikasi desktop. */
export function NotificationsSection() {
  const bridge = typeof window !== "undefined" ? window.works?.desktop : undefined;
  if (!bridge) return <PaneCard title="Notifications" note="Open Works from the desktop app to see these settings.">{null}</PaneCard>;
  return <Pane bridge={bridge} />;
}
