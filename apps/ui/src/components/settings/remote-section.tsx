import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { Smartphone, Users } from "lucide-react";
import { TelegramIcon } from "@/components/icons/channel-icons";
import { EmptyState } from "@/components/ui/empty-state";
import { apiJson } from "@/lib/api";
import { EmailCard } from "@/components/settings/email-card";
import { WhatsAppCard } from "@/components/settings/whatsapp-card";
import { Select } from "@/components/ui/select";
import { SwitchRow } from "@/components/ui/switch";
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
type TelegramStatus = { enabled: boolean; token_set: boolean; allowed_ids: number[]; running: boolean; error: string | null; voice_replies: VoiceReplies };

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
    <Card title="Remote access" description="Open Works from your phone over your private Tailscale network. Off by default; only paired devices can connect, and settings, keys, folders and MCP stay desktop-only.">
      <QueryState query={query}>
        {data ? (
          <div className="space-y-4">
            <Field label="Tailscale host name" hint="The full name of this computer on your tailnet, e.g. laptop.tailnet-name.ts.net">
              <input className={inputClass} value={shownHost} onChange={(event) => setHostname(event.target.value)} placeholder="laptop.tailnet-name.ts.net" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            </Field>
            <SwitchRow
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
            {shownHost.trim() !== data.hostname && !data.enabled ? (
              <Button variant="secondary" disabled={busy} onClick={async () => (await run(() => apiJson("/api/remote", { method: "PUT", json: { remote_hostname: shownHost.trim() } }), "Host name saved")) && (setHostname(null), await refresh())}>
                Save host name
              </Button>
            ) : null}
            {data.enabled ? (
              <div className="space-y-2 text-body">
                <p>
                  <Badge tone={data.listener.running ? "good" : "warn"}>{data.listener.running ? "Listening" : "Not listening"}</Badge>{" "}
                  <span className="text-muted-foreground">on 127.0.0.1:{data.listener.port}{data.listener.error ? ` (${data.listener.error})` : ""}</span>
                </p>
                <p className="text-muted-foreground">Publish it to your tailnet once (never use Funnel):</p>
                <div className="flex flex-wrap items-center gap-2">
                  <InlineCode className="break-all px-2 py-1 text-footnote">{data.serve_command}</InlineCode>
                  <Button variant="secondary" size="sm" onClick={() => navigator.clipboard?.writeText(data.serve_command).catch(() => undefined)}>
                    Copy
                  </Button>
                </div>
                {!data.listener.ui_available ? <p className="text-footnote text-muted-foreground">The interface build was not found, so phones will see an API only. Build apps/ui first.</p> : null}
                <Button
                  disabled={busy}
                  onClick={async () => {
                    let created: { url: string; expires_at: string } | null = null;
                    if (await run(async () => (created = await apiJson("/api/remote/pairing", { method: "POST" })))) setPairing(created);
                  }}
                >
                  Pair a device
                </Button>
              </div>
            ) : null}
            {pairing ? (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-body">Scan with your phone camera. The code works once and expires at {new Date(pairing.expires_at).toLocaleTimeString()}.</p>
                <Qr text={pairing.url} />
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => navigator.clipboard?.writeText(pairing.url).catch(() => undefined)}>
                    Copy link
                  </Button>
                  <Button variant="plain" size="sm" onClick={() => setPairing(null)}>
                    Hide
                  </Button>
                </div>
              </div>
            ) : null}
            <div>
              <h3 className="mb-2 text-body font-semibold">Paired devices</h3>
              {data.devices.filter((device) => !device.revoked_at).length === 0 ? (
                <EmptyState icon={Smartphone}>No devices paired.</EmptyState>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {data.devices
                    .filter((device) => !device.revoked_at)
                    .map((device) => (
                      <li key={device.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-body">
                        <div className="min-w-0">
                          <p className="font-semibold">{device.name}</p>
                          <p className="text-footnote text-muted-foreground">Last seen {when(device.last_seen_at)} · expires {when(device.expires_at)}</p>
                        </div>
                        <Button variant="secondary" size="sm" disabled={busy} onClick={async () => (await run(() => apiJson(`/api/remote/devices/${device.id}`, { method: "DELETE" }), "Device revoked")) && (await refresh())}>
                          Revoke
                        </Button>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </QueryState>
    </Card>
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
    <Card title="Telegram" titleIcon={<TelegramIcon />} description="Chat with Works from Telegram. Only Telegram accounts you pair can talk to it; anyone else gets no reply.">
      <QueryState query={query}>
        {data ? (
          <div className="space-y-4">
            <Field label="Bot token" hint={data.token_set ? "A token is stored (encrypted). Paste a new one to replace it." : "Create a bot with @BotFather and paste its token."}>
              <div className="flex gap-2">
                <input className={inputClass} type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} placeholder={data.token_set ? "••••••••" : "123456:ABC…"} />
                <Button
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
            </Field>
            <SwitchRow
              checked={data.enabled}
              disabled={busy || (!data.enabled && !data.token_set)}
              label="Enable the Telegram channel"
              onCheckedChange={async (value) => (await run(() => apiJson("/api/telegram", { method: "PUT", json: { telegram_enabled: value } }))) && (await refresh())}
            />
            {data.enabled ? (
              <p className="text-body">
                <Badge tone={data.running ? "good" : "warn"}>{data.running ? "Connected" : "Not running"}</Badge> {data.error ? <span className="text-muted-foreground">{data.error}</span> : null}
              </p>
            ) : null}
            <p className="text-footnote text-muted-foreground">Writing files and other actions ask for your approval with buttons in the chat, and shell commands are off for Telegram.</p>
            <Field label="Voice replies" hint="After the text answer, short answers are also read aloud. A voice message needs ffmpeg on this computer; without it the audio arrives as a WAV file. Each spoken reply uses text-to-speech quota.">
              <Select
                aria-label="Voice replies"
                value={data.voice_replies}
                disabled={busy}
                onValueChange={async (value) => (await run(() => apiJson("/api/telegram", { method: "PUT", json: { telegram_voice_replies: value } }), "Voice replies saved")) && (await refresh())}
                options={[
                  { value: "off", label: "Off" },
                  { value: "voice_notes", label: "Only when I send a voice message" },
                  { value: "always", label: "Always" },
                ]}
              />
            </Field>
            <div className="space-y-2">
              <Button
                variant="secondary"
                disabled={busy || !data.enabled}
                onClick={async () => {
                  let created: { code: string; expires_at: string } | null = null;
                  if (await run(async () => (created = await apiJson("/api/telegram/pairing", { method: "POST" })))) setCode(created);
                }}
              >
                Pair my Telegram account
              </Button>
              {code ? (
                <p className="text-body">
                  Send <InlineCode className="font-semibold">/pair {code.code}</InlineCode> to your bot. It works once until {new Date(code.expires_at).toLocaleTimeString()}.
                </p>
              ) : null}
            </div>
            <div>
              <h3 className="mb-2 text-body font-semibold">Allowed accounts</h3>
              {data.allowed_ids.length === 0 ? (
                <EmptyState icon={Users}>No accounts paired.</EmptyState>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {data.allowed_ids.map((id) => (
                    <li key={id} className="flex items-center justify-between gap-2 p-3 text-body">
                      <span>Telegram ID {id}</span>
                      <Button variant="secondary" size="sm" disabled={busy} onClick={async () => (await run(() => apiJson(`/api/telegram/ids/${id}`, { method: "DELETE" }), "Account removed")) && (await refresh())}>
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </QueryState>
    </Card>
  );
}

export function RemoteSection() {
  return (
    <div className="flex flex-col gap-4">
      <RemoteAccess />
      <Telegram />
      <EmailCard />
      <WhatsAppCard />
    </div>
  );
}
