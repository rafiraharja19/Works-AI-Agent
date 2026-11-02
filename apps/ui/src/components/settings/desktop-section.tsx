import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Card, Checkbox, QueryState, useAction } from "@/components/kit";
import type { DesktopBridge, DesktopSettingsPatch, DesktopSettingsView, NotifyEvent } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";

const EVENTS: { id: NotifyEvent; label: string }[] = [
  { id: "completed", label: "A task finishes" },
  { id: "failed", label: "A task fails" },
  { id: "needs_approval", label: "A task needs your approval" },
  { id: "missed", label: "A scheduled run was missed" },
];

const STARTUP_TEXT: Record<DesktopSettingsView["startup"], { tone: "good" | "warn" | "neutral"; text: string }> = {
  on: { tone: "good", text: "Windows will start Works when you sign in." },
  off: { tone: "neutral", text: "Works does not start with Windows." },
  blocked: { tone: "warn", text: "Windows has blocked Works from starting at sign-in. Turn it back on in Task Manager > Startup apps." },
  unavailable: { tone: "neutral", text: "Not available in a development build." },
};

function Behaviour({ bridge }: { bridge: DesktopBridge }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["desktop-settings"], queryFn: () => bridge.getSettings() });
  const { busy, run } = useAction();
  const save = async (patch: DesktopSettingsPatch) => {
    if (await run(() => bridge.setSettings(patch))) await queryClient.invalidateQueries({ queryKey: ["desktop-settings"] });
  };

  return (
    <Card title="Desktop app" description={`Works ${bridge.version} on ${bridge.platform}. These settings belong to this computer.`}>
      <QueryState query={query}>
        {query.data ? (
          <ul className="space-y-4">
            <li>
              <Checkbox
                checked={query.data.settings.keepRunningOnClose}
                disabled={busy}
                label="Keep Works running in the tray when I close the window"
                onChange={(value) => save({ keepRunningOnClose: value })}
              />
              <p className="ml-6 text-footnote text-muted-foreground">
                Scheduled tasks and notifications keep working. When off, closing the window quits Works. Use Quit from the tray icon to stop it completely.
              </p>
            </li>
            <li>
              <Checkbox
                checked={query.data.settings.autostart}
                disabled={busy || !query.data.packaged}
                label="Start Works when I sign in to Windows"
                onChange={(value) => save({ autostart: value })}
              />
              <p className="ml-6 text-footnote text-muted-foreground">
                <Badge tone={STARTUP_TEXT[query.data.startup].tone}>{query.data.startup === "on" ? "On" : query.data.startup === "blocked" ? "Blocked" : "Off"}</Badge>{" "}
                {STARTUP_TEXT[query.data.startup].text}
              </p>
            </li>
            <li>
              <Checkbox
                checked={query.data.settings.startInTray}
                disabled={busy || !query.data.settings.autostart}
                label="Start in the tray without opening the window"
                onChange={(value) => save({ startInTray: value })}
              />
              <p className="ml-6 text-footnote text-muted-foreground">Only applies when Works starts with Windows.</p>
            </li>
            <li>
              <Checkbox
                checked={query.data.settings.notifications}
                disabled={busy}
                label="Show desktop notifications for scheduled tasks"
                onChange={(value) => save({ notifications: value })}
              />
              <fieldset className="ml-6 mt-2 space-y-2" disabled={busy || !query.data.settings.notifications}>
                <legend className="text-footnote text-muted-foreground">Notify me when… (each task also chooses which events it sends)</legend>
                {EVENTS.map((event) => (
                  <Checkbox
                    key={event.id}
                    checked={query.data.settings.notifyEvents[event.id]}
                    disabled={busy || !query.data.settings.notifications}
                    label={event.label}
                    onChange={(value) => save({ notifyEvents: { [event.id]: value } })}
                  />
                ))}
              </fieldset>
            </li>
            <li>
              <Checkbox
                checked={query.data.settings.allowRemoteImages}
                disabled={busy}
                label="Show images from the web in answers"
                onChange={(value) => save({ allowRemoteImages: value })}
              />
              <p className="ml-6 text-footnote text-muted-foreground">Off by default: an answer can contain an image link that quietly sends data from your files to another server.</p>
            </li>
          </ul>
        ) : null}
      </QueryState>
    </Card>
  );
}

function Tools({ bridge }: { bridge: DesktopBridge }) {
  const { busy, run } = useAction();
  const [opened, setOpened] = useState(false);
  return (
    <Card title="Maintenance" description="Where Works keeps its files, and quick fixes if something looks stuck.">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => run(() => bridge.testNotification(), "Test notification sent")}>
          Send a test notification
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if (await run(() => bridge.openFolder("data"))) setOpened(true);
          }}
        >
          Open data folder
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => run(() => bridge.openFolder("logs"))}>
          Open logs folder
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => run(() => bridge.checkUpdates())}>
          Check for updates
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if ((await confirmAction("Running tasks are stopped and the window reloads.", { title: "Restart local agent?", confirmLabel: "Restart", destructive: true }))) await run(() => bridge.restartBackend());
          }}
        >
          Restart the agent
        </Button>
        <Button variant="destructive" disabled={busy} onClick={() => run(() => bridge.quit())}>
          Quit Works
        </Button>
      </div>
      {opened ? <p className="mt-2 text-footnote text-muted-foreground">Backups are in the “backups” folder inside the data folder.</p> : null}
      <p className="mt-3 text-footnote text-muted-foreground">
        Quit Works stops the local agent and scheduled tasks. If tasks are running, you are asked first.
      </p>
      <p className="mt-3 text-footnote text-muted-foreground">
        <Badge>Privacy</Badge> The app only talks to the local agent. Pages cannot load code or images from the internet, except Python packages from the official Pyodide CDN when your code imports them.
      </p>
    </Card>
  );
}

export function DesktopSection() {
  const bridge = typeof window !== "undefined" ? window.works?.desktop : undefined;
  if (!bridge) return <Card title="Desktop app" description="Open Works from the desktop app to see these settings.">{null}</Card>;
  return (
    <div className="flex flex-col gap-4">
      <Behaviour bridge={bridge} />
      <Tools bridge={bridge} />
    </div>
  );
}

export function desktopAvailable(): boolean {
  return typeof window !== "undefined" && Boolean(window.works?.desktop);
}
