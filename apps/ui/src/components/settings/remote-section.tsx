import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, PaneSwitch, PANE_SELECT, paneInput } from "@/components/settings/pane-form";
import { Smartphone, Users } from "lucide-react";
import { TelegramIcon } from "@/components/icons/channel-icons";
import { EmptyState } from "@/components/ui/empty-state";
import { apiJson } from "@/lib/api";
import { EmailCard } from "@/components/settings/email-card";
import { WhatsAppCard } from "@/components/settings/whatsapp-card";
import { Select } from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { InlineCode } from "@/components/inline-code";

type Device = { id: string; name: string; created_at: string; expires_at: string; last_seen_at: string | null; revoked_at: string | null };
type RemoteStatus = {
  enabled: boolean;
  hostname: string;
  listener: { running: boolean; port: number; error: string | null; ui_available: boolean };
  serve_command: string;
  url: string | null;
  devices: Device[];
};
type VoiceReplies = "off" | "voice_notes" | "always";
type ProgressLevel = "off" | "summary" | "detail";
type TelegramStatus = { enabled: boolean; token_set: boolean; allowed_ids: number[]; running: boolean; error: string | null; voice_replies: VoiceReplies; progress: ProgressLevel };
const PROGRESS_OPTIONS = [
  { value: "off", label: "Off" },
  { value: "summary", label: "Summary" },
  { value: "detail", label: "Detailed" },
] as const;
const PROGRESS_PREVIEW: Record<Exclude<ProgressLevel, "off">, string> = {
  summary: "⏳ Working…\nRun command npm test\n2 steps done",
  detail: "⏳ Working…\n✓ Read package.json (0.1s)\n✓ Search src (0.4s)\n… Run command npm test\n   ↳ ✓ 41 passed, running api tests",
};

function when(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "never";
}

function Qr({ text }: { text: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let current = true;
    QRCode.toString(text, { type: "svg", margin: 1, width: 224 }).then((markup) => current && setSvg(markup), () => current && setSvg(""));
    return () => {
      current = false;
    };
  }, [text]);
  return svg ? <div role="img" aria-label="Pairing QR code" className="size-56 rounded-lg bg-paper p-1" dangerouslySetInnerHTML={{ __html: svg }} /> : null;
}

function RemoteAccess() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["remote"], queryFn: () => apiJson<RemoteStatus>("/api/remote"), refetchInterval: 10_000 });
  const { busy, run } = useAction();
  const [hostname, setHostname] = useState<string | null>(null);
  const [pairing, setPairing] = useState<{ url: string; expires_at: string } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["remote"] });
  const data = query.data;
  const shownHost = hostname ?? data?.hostname ?? "";

  return (
    <div className="flex flex-col gap-3">
      <PaneCard title="Remote access">
        <PaneNote>Open Works from your phone over your private Tailscale network. Off by default; only paired devices can connect, and settings, keys, folders and MCP stay desktop-only.</PaneNote>
        <PaneQuery query={query}>
          {data ? (
            <>
              <FormRow label="Tailscale host name" description="The full name of this computer on your tailnet, e.g. laptop.tailnet-name.ts.net" htmlFor="remote-host">
                <input id="remote-host" className={paneInput} value={shownHost} onChange={(event) => setHostname(event.target.value)} placeholder="laptop.tailnet-name.ts.net" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              </FormRow>
              {shownHost.trim() !== data.hostname && !data.enabled ? (
                <PaneBlock className="pt-0">
                  <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => apiJson("/api/remote", { method: "PUT", json: { remote_hostname: shownHost.trim() } }), "Host name saved")) && (setHostname(null), await refresh())}>
                    Save host name
                  </Button>
                </PaneBlock>
              ) : null}
              <PaneSwitch
                checked={data.enabled}
                disabled={busy || (!data.enabled && !shownHost.trim())}
                label="Allow remote access"
                onCheckedChange={async (value) => {
                  if (await run(() => apiJson("/api/remote", { method: "PUT", json: { remote_hostname: shownHost.trim(), remote_enabled: value } }))) {
                    setHostname(null);
                    await refresh();
                  }
                }}
              />
              {data.enabled ? (
                <>
                  <Row label="Listener" description={`on 127.0.0.1:${data.listener.port}${data.listener.error ? ` (${data.listener.error})` : ""}`}>
                    <Badge tone={data.listener.running ? "good" : "warn"}>{data.listener.running ? "Listening" : "Not listening"}</Badge>
                  </Row>
                  <Row label="Publish it to your tailnet once (never use Funnel)" description={!data.listener.ui_available ? "The interface build was not found, so phones will see an API only. Build apps/ui first." : undefined}>
                    <InlineCode className="break-all px-2 py-1 text-footnote">{data.serve_command}</InlineCode>
                    <Button variant="secondary" size="sm" onClick={() => navigator.clipboard?.writeText(data.serve_command).catch(() => undefined)}>
                      Copy
                    </Button>
                  </Row>
                  <Row label="Pair a device">
                    <Button size="sm"
                      disabled={busy}
                      onClick={async () => {
                        let created: { url: string; expires_at: string } | null = null;
                        if (await run(async () => (created = await apiJson("/api/remote/pairing", { method: "POST" })))) setPairing(created);
                      }}
                    >
                      Pair a device
                    </Button>
                  </Row>
                </>
              ) : null}
              {pairing ? (
                <PaneBlock className="flex flex-col gap-2">
                  <p className="text-callout">Scan with your phone camera. The code works once and expires at {new Date(pairing.expires_at).toLocaleTimeString()}.</p>
                  <Qr text={pairing.url} />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={() => navigator.clipboard?.writeText(pairing.url).catch(() => undefined)}>
                      Copy link
                    </Button>
                    <Button variant="plain" size="sm" onClick={() => setPairing(null)}>
                      Hide
                    </Button>
                  </div>
                </PaneBlock>
              ) : null}
            </>
          ) : null}
        </PaneQuery>
      </PaneCard>
      {data ? (
        <PaneCard title="Paired devices">
          {data.devices.filter((device) => !device.revoked_at).length === 0 ? (
            <PaneBlock>
              <EmptyState icon={Smartphone}>No devices paired.</EmptyState>
            </PaneBlock>
          ) : (
            data.devices
              .filter((device) => !device.revoked_at)
              .map((device) => (
                <Row key={device.id} label={device.name} description={`Last seen ${when(device.last_seen_at)} · expires ${when(device.expires_at)}`}>
                  <Button variant="secondary" size="sm" disabled={busy} onClick={async () => (await run(() => apiJson(`/api/remote/devices/${device.id}`, { method: "DELETE" }), "Device revoked")) && (await refresh())}>
                    Revoke
                  </Button>
                </Row>
              ))
          )}
        </PaneCard>
      ) : null}
    </div>
  );
}

function Telegram() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["telegram"], queryFn: () => apiJson<TelegramStatus>("/api/telegram"), refetchInterval: 10_000 });
  const { busy, run } = useAction();
  const [token, setToken] = useState("");
  const [code, setCode] = useState<{ code: string; expires_at: string } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["telegram"] });
  const data = query.data;

  return (
    <div className="flex flex-col gap-3">
      <PaneCard title="Telegram" badge={<TelegramIcon />}>
        <PaneNote>Chat with Works from Telegram. Only Telegram accounts you pair can talk to it; anyone else gets no reply.</PaneNote>
        <PaneQuery query={query}>
          {data ? (
            <>
              <FormRow label="Bot token" description={data.token_set ? "A token is stored (encrypted). Paste a new one to replace it." : "Create a bot with @BotFather and paste its token."} htmlFor="telegram-token">
                <div className="flex gap-2">
                  <input id="telegram-token" className={paneInput} type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} placeholder={data.token_set ? "••••••••" : "123456:ABC…"} />
                  <Button size="sm"
                    variant="secondary"
                    disabled={busy || !token.trim()}
                    onClick={async () => {
                      if (await run(() => apiJson("/api/secrets/telegram_bot_token", { method: "PUT", json: { value: token.trim() } }), "Token saved")) {
                        setToken("");
                        await refresh();
                      }
                    }}
                  >
                    Save
                  </Button>
                </div>
              </FormRow>
              <PaneSwitch
                checked={data.enabled}
                disabled={busy || (!data.enabled && !data.token_set)}
                label="Enable the Telegram channel"
                onCheckedChange={async (value) => (await run(() => apiJson("/api/telegram", { method: "PUT", json: { telegram_enabled: value } }))) && (await refresh())}
              />
              {data.enabled ? (
                <Row label="Status" description={data.error ?? undefined}>
                  <Badge tone={data.running ? "good" : "warn"}>{data.running ? "Connected" : "Not running"}</Badge>
                </Row>
              ) : null}
              <PaneNote>Writing files and other actions ask for your approval with buttons in the chat, and shell commands are off for Telegram.</PaneNote>
              <Row label="Voice replies" description="After the text answer, short answers are also read aloud. A voice message needs ffmpeg on this computer; without it the audio arrives as a WAV file. Each spoken reply uses text-to-speech quota.">
                <Select
                  aria-label="Voice replies"
                  className={PANE_SELECT}
                  selectorIcon
                  value={data.voice_replies}
                  disabled={busy}
                  onValueChange={async (value) => (await run(() => apiJson("/api/telegram", { method: "PUT", json: { telegram_voice_replies: value } }), "Voice replies saved")) && (await refresh())}
                  options={[
                    { value: "off", label: "Off" },
                    { value: "voice_notes", label: "Only when I send a voice message" },
                    { value: "always", label: "Always" },
                  ]}
                />
              </Row>
              <Row label="Progress updates" description="One message that updates while Works works. Removed when the answer arrives.">
                <SegmentedControl
                  label="Progress updates"
                  variant="pane"
                  value={data.progress}
                  options={PROGRESS_OPTIONS}
                  onChange={async (value) => !busy && (await run(() => apiJson("/api/telegram", { method: "PUT", json: { telegram_progress: value } }), "Progress updates saved")) && (await refresh())}
                />
              </Row>
              {data.progress === "off" ? (
                <PaneNote>No progress message. Works only sends the final answer.</PaneNote>
              ) : (
                <PaneBlock>
                  <div data-testid="telegram-progress-preview" className="max-w-[320px] whitespace-pre-line rounded-2xl bg-surface-2 px-3 py-2 text-callout">
                    {PROGRESS_PREVIEW[data.progress]}
                  </div>
                </PaneBlock>
              )}
              <Row label="Pair my Telegram account">
                <Button size="sm"
                  variant="secondary"
                  disabled={busy || !data.enabled}
                  onClick={async () => {
                    let created: { code: string; expires_at: string } | null = null;
                    if (await run(async () => (created = await apiJson("/api/telegram/pairing", { method: "POST" })))) setCode(created);
                  }}
                >
                  Pair my Telegram account
                </Button>
              </Row>
              {code ? (
                <PaneNote className="text-callout text-foreground">
                  Send <InlineCode className="font-medium">/pair {code.code}</InlineCode> to your bot. It works once until {new Date(code.expires_at).toLocaleTimeString()}.
                </PaneNote>
              ) : null}
            </>
          ) : null}
        </PaneQuery>
      </PaneCard>
      {data ? (
        <PaneCard title="Allowed accounts">
          {data.allowed_ids.length === 0 ? (
            <PaneBlock>
              <EmptyState icon={Users}>No accounts paired.</EmptyState>
            </PaneBlock>
          ) : (
            data.allowed_ids.map((id) => (
              <Row key={id} label={`Telegram ID ${id}`}>
                <Button variant="secondary" size="sm" disabled={busy} onClick={async () => (await run(() => apiJson(`/api/telegram/ids/${id}`, { method: "DELETE" }), "Account removed")) && (await refresh())}>
                  Remove
                </Button>
              </Row>
            ))
          )}
        </PaneCard>
      ) : null}
    </div>
  );
}

export function RemoteSection() {
  return (
    <div className="flex flex-col gap-3">
      <Telegram />
      <RemoteAccess />
      <EmailCard />
      <WhatsAppCard />
    </div>
  );
}
