import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, PaneSwitch } from "@/components/settings/pane-form";
import { Switch } from "@/components/ui/switch";
import { DependenciesCard } from "@/components/settings/dependencies-card";
import type { DesktopBridge, DesktopSettingsPatch, DesktopSettingsView, UpdateStatus } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";

const STARTUP_TEXT: Record<DesktopSettingsView["startup"], { tone: "good" | "warn" | "neutral"; text: string }> = {
  on: { tone: "good", text: "Windows will start Works when you sign in." },
  off: { tone: "neutral", text: "Works does not start with Windows." },
  blocked: { tone: "warn", text: "Windows has blocked Works from starting at sign-in. Turn it back on in Task Manager > Startup apps." },
  unavailable: { tone: "neutral", text: "Not available in a development build." },
};

const PLATFORM_NAME: Record<string, string> = { win32: "Windows", darwin: "macOS", linux: "Linux" };

const toMB = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);

export function updateText(status: UpdateStatus, installed: string): string {
  switch (status.phase) {
    case "checking":
      return "Checking…";
    case "downloading": {
      const parts = [`Downloading ${status.version ?? "update"}`, `${status.percent ?? 0}%`];
      if (status.total) parts.push(`${toMB(status.transferred ?? 0)} of ${toMB(status.total)} MB`);
      return parts.join(" · ");
    }
    case "ready":
      return "Ready to install";
    case "installing":
      return "Installing…";
    default:
      return status.upToDate ? `Works ${installed} is up to date` : `Works ${installed}`;
  }
}

/** Baris Updates (P8): status teks + bar tipis + satu tombol. Status datang dari proses utama (push), bukan dari renderer. */
let lastStatus: UpdateStatus = { phase: "idle" }; // bertahan antar pasang-lepas baris (kartu dimuat ulang) agar tidak berkedip ke "idle"

function UpdatesRow({ bridge, packaged }: { bridge: DesktopBridge; packaged: boolean }) {
  const [status, setStatusState] = useState<UpdateStatus>(lastStatus);
  const setStatus = (next: UpdateStatus) => setStatusState((lastStatus = next));
  const { busy, run } = useAction();
  useEffect(() => {
    void bridge.getUpdateStatus?.().then(setStatus, () => {});
    return bridge.onUpdateStatus?.(setStatus);
  }, [bridge]);
  const bar = status.phase === "downloading" ? (status.percent ?? 0) : status.phase === "ready" || status.phase === "installing" ? 100 : null;
  const ready = status.phase === "ready" || status.phase === "installing";
  return (
    <Row
      label="Updates"
      description={
        <>
          <span aria-live="polite">{updateText(status, bridge.version)}</span>
          {bar !== null ? (
            <span role="progressbar" aria-label="Update progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={bar} className="mt-1.5 block h-1 overflow-hidden rounded-full bg-border">
              <span className="block h-full rounded-full bg-accent transition-[width] duration-(--duration-base) ease-(--ease-standard) motion-reduce:transition-none" style={{ width: `${bar}%` }} />
            </span>
          ) : null}
        </>
      }
    >
      <Button size={24}
        variant="secondary"
        disabled={!packaged || busy || (ready ? status.phase === "installing" : status.phase !== "idle")}
        onClick={() => run(() => (ready ? bridge.installUpdate() : bridge.checkUpdates()))}
      >
        {ready ? "Restart and install" : "Check for updates"}
      </Button>
    </Row>
  );
}

function Behaviour({ bridge }: { bridge: DesktopBridge }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["desktop-settings"], queryFn: () => bridge.getSettings() });
  const { busy, run } = useAction();
  const save = async (patch: DesktopSettingsPatch) => {
    if (await run(() => bridge.setSettings(patch))) await queryClient.invalidateQueries({ queryKey: ["desktop-settings"] });
  };

  return (
    <PaneCard title="Desktop app" note={`Works ${bridge.version} for ${PLATFORM_NAME[bridge.platform] ?? bridge.platform}`}>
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
              <Switch id="desktop-autostart" aria-label="Start Works when I sign in to Windows" checked={query.data.settings.autostart} disabled={busy || !query.data.packaged} onCheckedChange={(value) => save({ autostart: value })} />
            </Row>
            <PaneSwitch
              checked={query.data.settings.startInTray}
              disabled={busy || !query.data.settings.autostart}
              label="Start in the tray without opening the window"
              description="Only applies when Works starts with Windows."
              onCheckedChange={(value) => save({ startInTray: value })}
            />
            <UpdatesRow bridge={bridge} packaged={query.data.packaged} />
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
  const [advanced, setAdvanced] = useState(false);
  return (
    <PaneCard title="Maintenance">
      <PaneNote>Where Works keeps its files, and quick fixes if something looks stuck.</PaneNote>
      <PaneBlock className="flex flex-wrap gap-2">
        <Button size={24}
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if (await run(() => bridge.openFolder("data"))) setOpened(true);
          }}
        >
          Open data folder
        </Button>
        <Button size={24} variant="secondary" disabled={busy} onClick={() => run(() => bridge.openFolder("logs"))}>
          Open logs folder
        </Button>
        <Button size={24}
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if ((await confirmAction("Running tasks are stopped and the window reloads.", { title: "Restart local agent?", confirmLabel: "Restart", destructive: true }))) await run(() => bridge.restartBackend());
          }}
        >
          Restart the agent
        </Button>
      </PaneBlock>
      {opened ? <PaneNote>Backups are in the “backups” folder inside the data folder.</PaneNote> : null}
      <PaneBlock>
        <Button size={24} variant="secondary" aria-expanded={advanced} onClick={() => setAdvanced((open) => !open)}>
          Advanced
        </Button>
      </PaneBlock>
      {advanced ? (
        <PaneNote>
          <Badge>Privacy</Badge> The app only talks to the local agent. Pages cannot load code or images from the internet, except Python packages from the official Pyodide CDN when your code imports them.
        </PaneNote>
      ) : null}
    </PaneCard>
  );
}

function Quit({ bridge }: { bridge: DesktopBridge }) {
  const { busy, run } = useAction();
  return (
    <PaneCard title="Quit">
      <Row label="Quit Works" description="Stops the local agent and scheduled tasks. If tasks are running, you are asked first.">
        <Button size={24} variant="destructive" disabled={busy} onClick={() => run(() => bridge.quit())}>
          Quit Works
        </Button>
      </Row>
    </PaneCard>
  );
}

export function DesktopSection() {
  const bridge = typeof window !== "undefined" ? window.works?.desktop : undefined;
  if (!bridge) return <PaneCard title="Desktop app"><PaneNote>Open Works from the desktop app to see these settings.</PaneNote></PaneCard>;
  return (
    <div className="flex flex-col gap-4">
      <Behaviour bridge={bridge} />
      <DependenciesCard />
      <Tools bridge={bridge} />
      <Quit bridge={bridge} />
    </div>
  );
}

export function desktopAvailable(): boolean {
  return typeof window !== "undefined" && Boolean(window.works?.desktop);
}
