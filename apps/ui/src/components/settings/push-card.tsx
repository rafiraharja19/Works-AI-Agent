import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, PaneCard, Row } from "@/components/kit";
import { PaneNote } from "@/components/settings/pane-form";
import { isRemoteBrowser } from "@/lib/api";
import { PushError, disablePush, enablePush, readPushState, type PushState } from "@/lib/web-push";

const COPY: Record<PushState, { badge: string; tone?: "good" | "warn"; description: string }> = {
  off: { badge: "Off", description: "Get a short alert on this phone when something is waiting for you. It shows only a count, never message text." },
  on: { badge: "On", tone: "good", description: "This phone gets a short alert when something is waiting for you, even when Works is closed." },
  blocked: { badge: "Blocked", tone: "warn", description: "Notifications are blocked for Works in this browser. Allow them in the browser or phone settings, then check again." },
  install: { badge: "Needs install", tone: "warn", description: "On iPhone, add Works to your Home Screen first: tap Share, then Add to Home Screen. Open Works from its new icon, pair this phone again and come back here." },
  unsupported: { badge: "Not available", description: "This browser cannot receive notifications from Works." },
};

/** 32.3: kartu notifikasi di halaman remote (HP). Tidak tampil di jendela desktop. */
export function PushCard() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remote = isRemoteBrowser();

  useEffect(() => {
    if (!remote) return;
    let current = true;
    readPushState().then((value) => current && setState(value), () => current && setState("unsupported"));
    return () => {
      current = false;
    };
  }, [remote]);

  if (!remote || !state) return null;
  const copy = COPY[state];

  async function act(work: () => Promise<PushState>) {
    setBusy(true);
    setError(null);
    try {
      setState(await work());
    } catch (caught) {
      setError(caught instanceof PushError ? caught.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PaneCard title="Notifications" icon={<Bell aria-hidden="true" className="icon-md shrink-0" />}>
      <Row label="Alerts on this phone" description={copy.description}>
        <Badge tone={copy.tone}>{copy.badge}</Badge>
        {state === "off" ? (
          <Button variant="secondary" size={24} disabled={busy} onClick={() => void act(enablePush)}>
            Turn on
          </Button>
        ) : null}
        {state === "on" ? (
          <Button variant="secondary" size={24} disabled={busy} onClick={() => void act(async () => (await disablePush(), "off"))}>
            Turn off
          </Button>
        ) : null}
        {state === "blocked" ? (
          <Button variant="secondary" size={24} disabled={busy} onClick={() => void act(readPushState)}>
            Check again
          </Button>
        ) : null}
      </Row>
      {error ? <PaneNote role="alert">{error}</PaneNote> : null}
    </PaneCard>
  );
}
