import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Card, Checkbox, QueryState, useAction } from "@/components/kit";
import type { DesktopBridge, DesktopPrefs } from "@/lib/api";

type Toggle = { key: Exclude<keyof DesktopPrefs, "packaged">; label: string; hint: string };

const TOGGLES: Toggle[] = [
  { key: "keepRunningOnClose", label: "Keep Works running in the tray when I close the window", hint: "Scheduled tasks and notifications keep working. Quit from the tray icon." },
  { key: "autostart", label: "Start Works when I sign in to Windows", hint: "Starts hidden in the tray. Only available in the installed app." },
  { key: "osNotifications", label: "Show desktop notifications for scheduled tasks", hint: "Which events notify you is chosen per task on the Tasks page." },
  { key: "allowRemoteImages", label: "Show images from the web in answers", hint: "Off by default: an answer can contain an image link that quietly sends data from your files to another server." },
];

function Prefs({ bridge }: { bridge: DesktopBridge }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["desktop-prefs"], queryFn: () => bridge.getPrefs() });
  const { busy, run } = useAction();

  return (
    <Card title="Desktop app" description={`Works ${bridge.version} on ${bridge.platform}. These settings belong to this computer.`}>
      <QueryState query={query}>
        {query.data ? (
          <ul className="space-y-3">
            {TOGGLES.map((toggle) => (
              <li key={toggle.key}>
                <Checkbox
                  checked={query.data[toggle.key]}
                  disabled={busy || (toggle.key === "autostart" && !query.data.packaged)}
                  label={toggle.label}
                  onChange={async (value) => {
                    if (await run(() => bridge.setPref(toggle.key, value))) await queryClient.invalidateQueries({ queryKey: ["desktop-prefs"] });
                  }}
                />
                <p className="ml-6 text-xs text-muted-foreground">
                  {toggle.hint}
                  {toggle.key === "autostart" && !query.data.packaged ? " (Development build: not available.)" : ""}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
      </QueryState>
    </Card>
  );
}

function Tools({ bridge }: { bridge: DesktopBridge }) {
  const { busy, run } = useAction();
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <Card title="Maintenance" description="Where Works keeps its files, and quick fixes if something looks stuck.">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => run(() => bridge.testNotification(), "Test notification sent")}>
          Send a test notification
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            if (await run(() => bridge.openFolder("data"))) setOpened("data");
          }}
        >
          Open data folder
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => run(() => bridge.openFolder("logs"))}>
          Open logs folder
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            if (window.confirm("Restart the local agent? Running tasks are stopped and the window reloads.")) await run(() => bridge.restartBackend());
          }}
        >
          Restart the agent
        </Button>
      </div>
      {opened ? <p className="mt-2 text-xs text-muted-foreground">Backups are in the “backups” folder inside the data folder.</p> : null}
      <p className="mt-3 text-xs text-muted-foreground">
        <Badge>Privacy</Badge> The app only talks to the local agent. Pages cannot load code or images from the internet, except Python packages from the official Pyodide CDN when your code imports them.
      </p>
    </Card>
  );
}

export function AppSection() {
  const bridge = typeof window !== "undefined" ? window.works?.desktop : undefined;
  if (!bridge) return <Card title="Desktop app" description="Open Works from the desktop app to see these settings.">{null}</Card>;
  return (
    <div className="flex flex-col gap-4">
      <Prefs bridge={bridge} />
      <Tools bridge={bridge} />
    </div>
  );
}

export function desktopAvailable(): boolean {
  return typeof window !== "undefined" && Boolean(window.works?.desktop);
}
