import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Users } from "lucide-react";
import { BrandLogo } from "@/components/provider-logo";
import { CannotOpenRow, useUnreadable } from "@/components/secret-key-warning";
import { Button } from "@/components/ui/button";
import { Badge, Checkbox, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { ProgressUpdatesRows, type ProgressLevel } from "@/components/settings/progress-updates";
import { PaneBlock, PaneNote, PaneQuery, PaneSwitch, paneInput } from "@/components/settings/pane-form";
import { EmptyState } from "@/components/ui/empty-state";
import { apiJson } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";

export type WhatsAppStatus = {
  enabled: boolean;
  acknowledged: boolean;
  allowed_numbers: string[];
  progress: ProgressLevel;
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
  const unreadable = useUnreadable();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["whatsapp"] });
  const data = query.data;

  return (
    <div className="flex flex-col gap-3">
      <PaneCard title="WhatsApp" badge={<BrandLogo name="whatsapp" />} actions={data ? (data.enabled ? <Badge tone={data.state === "connected" ? "good" : "warn"}>{data.state === "connected" ? "Running" : "Not running"}</Badge> : <Badge>Off</Badge>) : undefined}>
        <PaneNote>Chat with Works from WhatsApp by linking a phone, like WhatsApp Web. Only numbers you list can talk to it, only in private chats; anyone else gets no reply.</PaneNote>
        <PaneQuery query={query}>
          {data ? (
            <>
              <PaneNote role="note" className="text-warning-text">
                This is not an official WhatsApp feature. WhatsApp can block a number that uses it. Link a second number, not the one you depend on.
              </PaneNote>
              {!data.supported ? <PaneNote>{data.unsupported_reason}</PaneNote> : null}
              <PaneBlock>
                <Checkbox
                  checked={data.acknowledged}
                  disabled={busy || !data.supported}
                  label="I understand the risk and will use a second number"
                  onChange={async (value) => (await run(() => apiJson("/api/whatsapp", { method: "PUT", json: { whatsapp_acknowledged: value } }))) && (await refresh())}
                />
              </PaneBlock>
              <CannotOpenRow label="WhatsApp session" show={unreadable.whatsapp && data.state !== "connected"} />
              <Row label="Component">
                {data.component_installed ? <Badge tone="good">Component installed</Badge> : <Badge tone="neutral">Component not installed</Badge>}
                {!data.component_installed ? (
                  <Button
                    size={24}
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
                    size={24}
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
              </Row>
              <PaneSwitch
                checked={data.enabled}
                disabled={busy || (!data.enabled && (!data.acknowledged || !data.component_installed))}
                label="Enable the WhatsApp channel"
                onCheckedChange={async (value) => (await run(() => apiJson("/api/whatsapp", { method: "PUT", json: { whatsapp_enabled: value } }))) && (await refresh())}
              />
              {data.enabled ? (
                <Row label="Status" description={data.error ?? undefined}>
                  <Badge tone={data.state === "connected" ? "good" : data.state === "error" || data.state === "logged_out" ? "bad" : "warn"}>{STATE_LABEL[data.state]}</Badge>
                </Row>
              ) : null}
              <ProgressUpdatesRows
                testId="whatsapp-progress-preview"
                value={data.progress}
                busy={busy}
                onChange={async (value) => (await run(() => apiJson("/api/whatsapp", { method: "PUT", json: { whatsapp_progress: value } }), "Progress updates saved")) && (await refresh())}
              />
              {data.state === "qr" && data.qr ? (
                <PaneBlock className="flex flex-col gap-2">
                  <Qr text={data.qr} />
                  <p className="text-footnote text-muted-foreground">On the phone: WhatsApp, Settings, Linked devices, Link a device, then scan this code. It refreshes by itself.</p>
                </PaneBlock>
              ) : null}
              {data.state === "connected" ? (
                <Row label="Linked phone">
                  <Button
                    size={24}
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
                </Row>
              ) : null}
              <PaneNote>
                Approvals arrive as a numbered message: reply 1 to approve or 2 to deny within 2 minutes. Any other reply cancels. Shell commands need an approval each time and Auto mode is off for WhatsApp. Only text is read: photos, voice notes, and files are ignored.
              </PaneNote>
            </>
          ) : null}
        </PaneQuery>
      </PaneCard>
      {data ? (
        <PaneCard title="Allowed numbers">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const next = [...data.allowed_numbers, number.trim()];
              if (await run(() => apiJson("/api/whatsapp", { method: "PUT", json: { whatsapp_allowed_numbers: next } }), "Number added")) {
                setNumber("");
                await refresh();
              }
            }}
          >
            <FormRow label="Your phone number" description="International format, for example +62 812 3456 789. This is the number you write from, not the linked one." htmlFor="wa-number">
              <input id="wa-number" className={paneInput} value={number} onChange={(event) => setNumber(event.target.value)} inputMode="tel" autoComplete="off" />
            </FormRow>
            <PaneBlock className="pt-0">
              <Button type="submit" size={24} variant="secondary" disabled={busy || number.replace(/\D/g, "").length < 8}>
                Add number
              </Button>
            </PaneBlock>
          </form>
          {data.allowed_numbers.length === 0 ? (
            <PaneBlock>
              <EmptyState icon={Users}>No numbers added.</EmptyState>
            </PaneBlock>
          ) : (
            data.allowed_numbers.map((item) => (
              <Row key={item} label={`+${item}`}>
                <Button
                  variant="secondary"
                  size={24}
                  disabled={busy}
                  onClick={async () => (await run(() => apiJson("/api/whatsapp", { method: "PUT", json: { whatsapp_allowed_numbers: data.allowed_numbers.filter((value) => value !== item) } }), "Number removed")) && (await refresh())}
                >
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
