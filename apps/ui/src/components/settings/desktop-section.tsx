import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { Badge, PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, PaneSwitch } from "@/components/settings/pane-form";
import { Switch } from "@/components/ui/switch";
import type { DesktopBridge, DesktopSettingsPatch, DesktopSettingsView } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";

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
    <PaneCard title="Desktop app" note={`Works ${bridge.version} on ${bridge.platform}`}>
      <PaneQuery query={query}>
        {query.data ? (
          <>
            <PaneNote>These settings belong to this computer.</PaneNote>
            <PaneSwitch
              checked={query.data.settings.keepRunningOnClose}
              disabled={busy}
              label="Keep Works running in the tray when I close the window"
              description="Scheduled tasks and notifications keep working. When off, closing the window quits Works. Use Quit from the tray icon to stop it completely."
              onCheckedChange={(value) => save({ keepRunningOnClose: value })}
            />
            <Row label="Start Works when I sign in to Windows" htmlFor="desktop-autostart" description={STARTUP_TEXT[query.data.startup].text}>
              <Badge tone={STARTUP_TEXT[query.data.startup].tone}>{query.data.startup === "on" ? "On" : query.data.startup === "blocked" ? "Blocked" : "Off"}</Badge>
              <Switch id="desktop-autostart" aria-label="Start Works when I sign in to Windows" checked={query.data.settings.autostart} disabled={busy || !query.data.packaged} onCheckedChange={(value) => save({ autostart: value })} />
            </Row>
            <PaneSwitch
              checked={query.data.settings.startInTray}
              disabled={busy || !query.data.settings.autostart}
              label="Start in the tray without opening the window"
              description="Only applies when Works starts with Windows."
              onCheckedChange={(value) => save({ startInTray: value })}
            />
            <PaneNote>
              Notification preferences moved to <Link to="/settings" search={{ section: "notifications" }} replace className="text-accent-link underline">Settings › Notifications</Link>.
            </PaneNote>
            <PaneSwitch
              checked={query.data.settings.allowRemoteImages}
              disabled={busy}
              label="Show images from the web in answers"
              description="Off by default: an answer can contain an image link that quietly sends data from your files to another server."
              onCheckedChange={(value) => save({ allowRemoteImages: value })}
            />
          </>
        ) : null}
      </PaneQuery>
    </PaneCard>
  );
}

function Tools({ bridge }: { bridge: DesktopBridge }) {
  const { busy, run } = useAction();
  const [opened, setOpened] = useState(false);
  return (
    <PaneCard title="Maintenance">
      <PaneNote>Where Works keeps its files, and quick fixes if something looks stuck.</PaneNote>
      <PaneBlock className="flex flex-wrap gap-2">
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
      </PaneBlock>
      {opened ? <PaneNote>Backups are in the “backups” folder inside the data folder.</PaneNote> : null}
      <PaneNote>Quit Works stops the local agent and scheduled tasks. If tasks are running, you are asked first.</PaneNote>
      <PaneNote>
        <Badge>Privacy</Badge> The app only talks to the local agent. Pages cannot load code or images from the internet, except Python packages from the official Pyodide CDN when your code imports them.
      </PaneNote>
    </PaneCard>
  );
}

export function DesktopSection() {
  const bridge = typeof window !== "undefined" ? window.works?.desktop : undefined;
  if (!bridge) return <PaneCard title="Desktop app"><PaneNote>Open Works from the desktop app to see these settings.</PaneNote></PaneCard>;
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
