import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Users } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/channel-icons";
import { Button } from "@/components/ui/button";
import { Badge, Card, Checkbox, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { SwitchRow } from "@/components/ui/switch";
import { EmptyState } from "@/components/ui/empty-state";
import { apiJson } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";

export type WhatsAppStatus = {
  enabled: boolean;
  acknowledged: boolean;
  allowed_numbers: string[];
  supported: boolean;
  unsupported_reason: string | null;
  component_installed: boolean;
  running: boolean;
  state: "stopped" | "starting" | "qr" | "connecting" | "connected" | "logged_out" | "error";
  qr: string | null;
  jid: string;
  error: string | null;
};

const STATE_LABEL: Record<WhatsAppStatus["state"], string> = {
  stopped: "Stopped",
  starting: "Starting",
  qr: "Waiting for you to scan the code",
  connecting: "Reconnecting",
  connected: "Linked",
  logged_out: "Unlinked from the phone",
  error: "Stopped after repeated errors",
};

function Qr({ text }: { text: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let current = true;
    QRCode.toString(text, { type: "svg", margin: 1, width: 224 }).then(
      (markup) => current && setSvg(markup),
      () => current && setSvg(""),
    );
    return () => {
      current = false;
    };
  }, [text]);
  return <div role="img" aria-label="WhatsApp link code" className="inline-block rounded-lg bg-paper p-2" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function WhatsAppCard() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["whatsapp"],
    queryFn: () => apiJson<WhatsAppStatus>("/api/whatsapp"),
    refetchInterval: (state) => (state.state.data?.state === "qr" || state.state.data?.state === "starting" ? 2_000 : 10_000),
  });
  const { busy, run } = useAction();
  const [number, setNumber] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["whatsapp"] });
  const data = query.data;

  return (
    <Card title="WhatsApp" titleIcon={<WhatsAppIcon />} description="Chat with Works from WhatsApp by linking a phone, like WhatsApp Web. Only numbers you list can talk to it, only in private chats; anyone else gets no reply.">
      <QueryState query={query}>
        {data ? (
          <div className="space-y-4">
            <p className="rounded-lg border border-warning/40 bg-warning-bg p-3 text-body text-warning-text" role="note">
              This is not an official WhatsApp feature. WhatsApp can block a number that uses it. Link a second number, not the one you depend on.
            </p>
            {!data.supported ? <p className="text-body text-muted-foreground">{data.unsupported_reason}</p> : null}
            <Checkbox
              checked={data.acknowledged}
              disabled={busy || !data.supported}
              label="I understand the risk and will use a second number"
              onChange={async (value) => (await run(() => apiJson("/api/whatsapp", { method: "PUT", json: { whatsapp_acknowledged: value } }))) && (await refresh())}
            />
            <div className="flex flex-wrap items-center gap-2 text-body">
              {data.component_installed ? <Badge tone="good">Component installed</Badge> : <Badge tone="neutral">Component not installed</Badge>}
              {!data.component_installed ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !data.supported}
                  onClick={async () => {
                    if (await confirmAction("Works downloads the WhatsApp library and its dependencies from PyPI, checks each file against a fixed hash, and keeps them in its own folder. Nothing runs until you turn the channel on.", { title: "Install the WhatsApp component?", confirmLabel: "Install" })) {
                      if (await run(() => apiJson("/api/whatsapp/install", { method: "POST" }), "Component installed")) await refresh();
                    }
                  }}
                >
                  Install component
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if (await confirmAction("The linked phone session and the downloaded component are deleted.", { title: "Remove the WhatsApp component?", confirmLabel: "Remove", destructive: true })) {
                      if (await run(() => apiJson("/api/whatsapp/install", { method: "DELETE" }), "Component removed")) await refresh();
                    }
                  }}
                >
                  Remove component
                </Button>
              )}
            </div>
            <SwitchRow
              checked={data.enabled}
              disabled={busy || (!data.enabled && (!data.acknowledged || !data.component_installed))}
              label="Enable the WhatsApp channel"
              onCheckedChange={async (value) => (await run(() => apiJson("/api/whatsapp", { method: "PUT", json: { whatsapp_enabled: value } }))) && (await refresh())}
            />
            {data.enabled ? (
              <p className="text-body">
                <Badge tone={data.state === "connected" ? "good" : data.state === "error" || data.state === "logged_out" ? "bad" : "warn"}>{STATE_LABEL[data.state]}</Badge>{" "}
                {data.error ? <span className="text-muted-foreground">{data.error}</span> : null}
              </p>
            ) : null}
            {data.state === "qr" && data.qr ? (
              <div className="space-y-2">
                <Qr text={data.qr} />
                <p className="text-footnote text-muted-foreground">On the phone: WhatsApp, Settings, Linked devices, Link a device, then scan this code. It refreshes by itself.</p>
              </div>
            ) : null}
            {data.state === "connected" ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={async () => {
                  if (await confirmAction("The phone is unlinked and the saved session is deleted. A new code appears so you can link again.", { title: "Unlink the phone?", confirmLabel: "Unlink" })) {
                    if (await run(() => apiJson("/api/whatsapp/unlink", { method: "POST" }), "Phone unlinked")) await refresh();
                  }
                }}
              >
                Unlink phone
              </Button>
            ) : null}
            <p className="text-footnote text-muted-foreground">
              Approvals arrive as a numbered message: reply 1 to approve or 2 to deny within 2 minutes. Any other reply cancels. Shell commands need an approval each time and Auto mode is off for WhatsApp. Only text is read: photos, voice notes, and files are ignored.
            </p>
            <div>
              <h3 className="mb-2 text-body font-semibold">Allowed numbers</h3>
              <form
                className="mb-3 flex flex-wrap items-end gap-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const next = [...data.allowed_numbers, number.trim()];
                  if (await run(() => apiJson("/api/whatsapp", { method: "PUT", json: { whatsapp_allowed_numbers: next } }), "Number added")) {
                    setNumber("");
                    await refresh();
                  }
                }}
              >
                <Field label="Your phone number" hint="International format, for example +62 812 3456 789. This is the number you write from, not the linked one." className="min-w-56 flex-1">
                  <input className={inputClass} value={number} onChange={(event) => setNumber(event.target.value)} inputMode="tel" autoComplete="off" />
                </Field>
                <Button type="submit" size="sm" variant="secondary" disabled={busy || number.replace(/\D/g, "").length < 8}>
                  Add number
                </Button>
              </form>
              {data.allowed_numbers.length === 0 ? (
                <EmptyState icon={Users}>No numbers added.</EmptyState>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {data.allowed_numbers.map((item) => (
                    <li key={item} className="flex items-center justify-between gap-2 p-3 text-body">
                      <span>+{item}</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={async () => (await run(() => apiJson("/api/whatsapp", { method: "PUT", json: { whatsapp_allowed_numbers: data.allowed_numbers.filter((value) => value !== item) } }), "Number removed")) && (await refresh())}
                      >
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
