import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, PaneSwitch, PANE_SELECT, paneInput } from "@/components/settings/pane-form";
import { MoreHorizontal, Smartphone, Users } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { IconButton } from "@/components/icon-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BrandLogo } from "@/components/provider-logo";
import { CannotOpenRow, useUnreadable } from "@/components/secret-key-warning";
import { EmptyState } from "@/components/ui/empty-state";
import { apiJson } from "@/lib/api";
import { EmailCard } from "@/components/settings/email-card";
import { WhatsAppCard } from "@/components/settings/whatsapp-card";
import { Select } from "@/components/ui/select";
import { ProgressUpdatesRows, type ProgressLevel } from "@/components/settings/progress-updates";
import { InlineCode } from "@/components/inline-code";
import { formatClock, formatWhen } from "@/lib/format-when";

type Device = { id: string; name: string; created_at: string; expires_at: string; last_seen_at: string | null; revoked_at: string | null; can_approve: boolean; notifications: boolean };
type RemoteStatus = {
  enabled: boolean;
  hostname: string;
  new_devices_can_approve: boolean;
  listener: { running: boolean; port: number; error: string | null; ui_available: boolean };
  serve_command: string;
  url: string | null;
  devices: Device[];
};
type VoiceReplies = "off" | "voice_notes" | "always";
type TelegramStatus = { enabled: boolean; token_set: boolean; allowed_ids: number[]; running: boolean; error: string | null; voice_replies: VoiceReplies; progress: ProgressLevel };

function when(value: string | null): string {
  return value ? formatWhen(value, { time: true }) : "never";
}

/** R-02: umpan balik "Copied" yang terlihat dan diumumkan pembaca layar; kembali ke label asal setelah 1,5 detik. */
function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <Button variant="secondary" size={24} aria-live="polite" onClick={() => void Promise.resolve(navigator.clipboard?.writeText(text)).then(() => setCopied(true), () => undefined)}>
      {copied ? "Copied" : label}
    </Button>
  );
}

/** R-01: lencana status di kepala kartu kanal. */
function ChannelBadge({ enabled, running }: { enabled: boolean; running: boolean }) {
  if (!enabled) return <Badge>Off</Badge>;
  return <Badge tone={running ? "good" : "warn"}>{running ? "Running" : "Not running"}</Badge>;
}

/** Rincian teknis terlipat (R-01, KU-2). */
function Advanced({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Row label="Technical details" description="Setup information for this computer.">
        <Button size={24} variant="secondary" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          Advanced
        </Button>
      </Row>
      {open ? children : null}
    </>
  );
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
  const [revoking, setRevoking] = useState<Device | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["remote"] });
  const data = query.data;
  const shownHost = hostname ?? data?.hostname ?? "";

  return (
    <div className="flex flex-col gap-3">
      <PaneCard title="Remote access" badge={<BrandLogo name="tailscale" />} actions={data ? <ChannelBadge enabled={data.enabled} running={data.listener.running} /> : undefined}>
        <PaneNote>Open Works from your phone over your private Tailscale network. Only paired devices can connect, and settings, keys, folders and MCP stay on this computer.</PaneNote>
        <PaneQuery query={query}>
          {data ? (
            <>
              <FormRow label="Tailscale host name" description="The full name of this computer on your tailnet, e.g. laptop.tailnet-name.ts.net" htmlFor="remote-host">
                <input id="remote-host" className={paneInput} value={shownHost} onChange={(event) => setHostname(event.target.value)} placeholder="laptop.tailnet-name.ts.net" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              </FormRow>
              {shownHost.trim() !== data.hostname && !data.enabled ? (
                <PaneBlock className="pt-0">
                  <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => apiJson("/api/remote", { method: "PUT", json: { remote_hostname: shownHost.trim() } }), "Host name saved")) && (setHostname(null), await refresh())}>
                    Save host name
                  </Button>
                </PaneBlock>
              ) : null}
              <PaneSwitch
                checked={data.enabled}
                disabled={busy || (!data.enabled && !shownHost.trim())}
                label="Allow remote access"
                description={!data.enabled && !shownHost.trim() ? "Enter your Tailscale host name first." : undefined}
                onCheckedChange={async (value) => {
                  if (await run(() => apiJson("/api/remote", { method: "PUT", json: { remote_hostname: shownHost.trim(), remote_enabled: value } }))) {
                    setHostname(null);
                    await refresh();
                  }
                }}
              />
              {data.enabled ? (
                <>
                  <Row label="Pair a device" description="Shows a QR code that works once.">
                    <Button variant="primary" size={24}
                      disabled={busy}
                      onClick={async () => {
                        let created: { url: string; expires_at: string } | null = null;
                        if (await run(async () => (created = await apiJson("/api/remote/pairing", { method: "POST" })))) setPairing(created);
                      }}
                    >
                      Show pairing code
                    </Button>
                  </Row>
                  <PaneSwitch
                    checked={data.new_devices_can_approve}
                    disabled={busy}
                    label="New devices can approve actions"
                    description="Turn off to pair a device that can only read and send messages."
                    onCheckedChange={async (value) => (await run(() => apiJson("/api/remote", { method: "PUT", json: { new_devices_can_approve: value } }))) && (await refresh())}
                  />
                  <Advanced>
                    <Row label="Listener" description={`on 127.0.0.1:${data.listener.port}${data.listener.error ? ` (${data.listener.error})` : ""}`}>
                      <Badge tone={data.listener.running ? "good" : "warn"}>{data.listener.running ? "Listening" : "Not listening"}</Badge>
                    </Row>
                    <Row label="Tailscale command" description={!data.listener.ui_available ? "The interface build was not found, so phones will see an API only. Build apps/ui first." : "Run it once to publish Works to your tailnet. Never use Funnel."}>
                      <InlineCode className="break-all px-2 py-1 text-footnote">{data.serve_command}</InlineCode>
                      <CopyButton text={data.serve_command} />
                    </Row>
                  </Advanced>
                </>
              ) : null}
              {pairing ? (
                <PaneBlock className="flex flex-col gap-2">
                  <p className="text-callout">Scan with your phone camera. The code works once and expires at {formatClock(pairing.expires_at)}.</p>
                  <Qr text={pairing.url} />
                  <div className="flex flex-wrap items-center gap-2">
                    <CopyButton text={pairing.url} label="Copy link" />
                    <Button variant="plain" size={24} onClick={() => setPairing(null)}>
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
                  {device.notifications ? <Badge tone="good">Notifications</Badge> : null}
                  {device.can_approve ? null : <Badge>View only</Badge>}
                  <span aria-hidden="true" className="text-footnote text-muted-foreground">
                    Can approve
                  </span>
                  <Switch
                    size="sm"
                    aria-label={`Can approve, ${device.name}`}
                    checked={device.can_approve}
                    disabled={busy}
                    onCheckedChange={async (value) => (await run(() => apiJson(`/api/remote/devices/${device.id}`, { method: "PATCH", json: { can_approve: value } }))) && (await refresh())}
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton size={28} label={`More actions for ${device.name}`}>
                        <MoreHorizontal />
                      </IconButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setRevoking(device)}>Revoke…</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </Row>
              ))
          )}
          <PaneNote>A device that cannot approve can still read chats and send messages. Only this computer can change that.</PaneNote>
        </PaneCard>
      ) : null}
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title={`Revoke ${revoking?.name ?? "this device"}?`}
        description="It is signed out right away and has to be paired again to connect."
        confirmLabel="Revoke"
        cancelLabel="Cancel"
        destructive
        onConfirm={async () => {
          const target = revoking;
          setRevoking(null);
          if (target && (await run(() => apiJson(`/api/remote/devices/${target.id}`, { method: "DELETE" }), "Device revoked"))) await refresh();
        }}
      />
    </div>
  );
}

function Telegram() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["telegram"], queryFn: () => apiJson<TelegramStatus>("/api/telegram"), refetchInterval: 10_000 });
  const { busy, run } = useAction();
  const [token, setToken] = useState("");
  const unreadable = useUnreadable();
  const [code, setCode] = useState<{ code: string; expires_at: string } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["telegram"] });
  const data = query.data;

  return (
    <div className="flex flex-col gap-3">
      <PaneCard title="Telegram" badge={<BrandLogo name="telegram" />} actions={data ? <ChannelBadge enabled={data.enabled} running={data.running} /> : undefined}>
        <PaneNote>Chat with Works from Telegram. Only Telegram accounts you pair can talk to it; anyone else gets no reply.</PaneNote>
        <PaneQuery query={query}>
          {data ? (
            <>
              <CannotOpenRow label="Saved bot token" show={unreadable.secrets.has("telegram_bot_token")} />
              <FormRow label="Bot token" description={data.token_set ? "A token is stored (encrypted). Paste a new one to replace it." : "Create a bot with @BotFather and paste its token."} htmlFor="telegram-token">
                <div className="flex gap-2">
                  <input id="telegram-token" className={paneInput} type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} placeholder={data.token_set ? "••••••••" : "123456:ABC…"} />
                  <Button size={24}
                    variant="secondary"
                    disabled={busy || !token.trim()}
                    onClick={async () => {
                      if (await run(() => apiJson("/api/secrets/telegram_bot_token", { method: "PUT", json: { value: token.trim() } }), "Token saved")) {
                        setToken("");
                        await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ["secrets"] })]);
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
              <Row label="Voice replies" description="Short answers are also read aloud after the text answer.">
                <Select
                  aria-label="Voice replies"
                  className={PANE_SELECT}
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
              <ProgressUpdatesRows
                testId="telegram-progress-preview"
                value={data.progress}
                busy={busy}
                onChange={async (value) => (await run(() => apiJson("/api/telegram", { method: "PUT", json: { telegram_progress: value } }), "Progress updates saved")) && (await refresh())}
              />
              <Advanced>
                <PaneNote>A voice message needs ffmpeg on this computer; without it the audio arrives as a WAV file. Each spoken reply uses text-to-speech quota.</PaneNote>
              </Advanced>
              <Row label="Pair my Telegram account">
                <Button size={24}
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
                  Send <InlineCode className="font-medium">/pair {code.code}</InlineCode> to your bot. It works once until {formatClock(code.expires_at)}.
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
                <Button variant="secondary" size={24} disabled={busy} onClick={async () => (await run(() => apiJson(`/api/telegram/ids/${id}`, { method: "DELETE" }), "Account removed")) && (await refresh())}>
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
    <div className="flex flex-col gap-10">
      <Telegram />
      <RemoteAccess />
      <EmailCard />
      <WhatsAppCard />
    </div>
  );
}
