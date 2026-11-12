import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { SwitchRow } from "@/components/ui/switch";
import { EmptyState } from "@/components/ui/empty-state";
import { apiJson } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { InlineCode } from "@/components/inline-code";

export type EmailStatus = {
  enabled: boolean;
  allowed_senders: string[];
  running: boolean;
  error: string | null;
  address: string;
  google: { client_configured: boolean; connected: boolean; login_in_progress: boolean; error: { code: string; message: string } | null };
};

export function EmailCard() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["email"],
    queryFn: () => apiJson<EmailStatus>("/api/email"),
    refetchInterval: (state) => (state.state.data?.google.login_in_progress ? 3_000 : 10_000),
  });
  const { busy, run } = useAction();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [code, setCode] = useState<{ code: string; expires_at: string; address: string } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["email"] });
  const data = query.data;

  return (
    <Card
      title="Email"
      description="Chat with Works by email through your own Gmail account. Only senders you pair can talk to it, and the sender must pass Gmail's DKIM and DMARC checks; anyone else gets no reply."
    >
      <QueryState query={query}>
        {data ? (
          <div className="space-y-4">
            {!data.google.client_configured ? (
              <form
                className="grid gap-3 sm:grid-cols-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (await run(() => apiJson("/api/email/oauth-client", { method: "PUT", json: { client_id: clientId.trim(), client_secret: clientSecret.trim() } }), "Google client saved")) {
                    setClientId("");
                    setClientSecret("");
                    await refresh();
                  }
                }}
              >
                <Field label="Google client ID" hint="From your own Google Cloud project: an OAuth client of type Desktop app, with the consent screen published so the sign-in does not expire after 7 days.">
                  <input className={inputClass} value={clientId} onChange={(event) => setClientId(event.target.value)} autoComplete="off" spellCheck={false} />
                </Field>
                <Field label="Google client secret" hint="Stored encrypted and never shown again.">
                  <input className={inputClass} type="password" value={clientSecret} onChange={(event) => setClientSecret(event.target.value)} autoComplete="off" />
                </Field>
                <div className="flex justify-end sm:col-span-2">
                  <Button type="submit" variant="secondary" disabled={busy || clientId.trim().length < 10 || clientSecret.trim().length < 6}>
                    Save client
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-body">
                {data.google.connected ? <Badge tone="good">Gmail connected</Badge> : <Badge tone="neutral">Gmail not connected</Badge>}
                {data.address ? <span className="text-muted-foreground">{data.address}</span> : null}
                {!data.google.connected ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                      const started = { url: "" };
                      if (await run(async () => void (started.url = (await apiJson<{ auth_url: string }>("/api/email/connect", { method: "POST" })).auth_url))) {
                        window.open(started.url, "_blank", "noopener");
                        await refresh();
                      }
                    }}
                  >
                    {data.google.login_in_progress ? "Open the Google page again" : "Connect Gmail"}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                      if (await confirmAction("Works stops reading and answering email until you connect Gmail again.", { title: "Disconnect Gmail?", confirmLabel: "Disconnect" })) {
                        if (await run(() => apiJson("/api/email/disconnect", { method: "POST" }), "Gmail disconnected")) await refresh();
                      }
                    }}
                  >
                    Disconnect
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if (await confirmAction("The saved Google client and the Gmail sign-in are deleted.", { title: "Remove the Google client?", confirmLabel: "Remove", destructive: true })) {
                      if (await run(() => apiJson("/api/email/oauth-client", { method: "DELETE" }), "Google client removed")) await refresh();
                    }
                  }}
                >
                  Remove client
                </Button>
              </div>
            )}
            {data.google.error ? <p className="text-footnote text-warning-text">{data.google.error.message}</p> : null}
            <SwitchRow
              checked={data.enabled}
              disabled={busy || (!data.enabled && !data.google.connected)}
              label="Enable the Email channel"
              onCheckedChange={async (value) => (await run(() => apiJson("/api/email", { method: "PUT", json: { email_enabled: value } }))) && (await refresh())}
            />
            {data.enabled ? (
              <p className="text-body">
                <Badge tone={data.running ? "good" : "warn"}>{data.running ? "Listening" : "Not running"}</Badge> {data.error ? <span className="text-muted-foreground">{data.error}</span> : null}
              </p>
            ) : null}
            <p className="text-footnote text-muted-foreground">
              Approvals cannot be answered by email: when a task needs one, Works stops and tells you to use the desktop app or Telegram. Shell commands and Auto mode are off for email. Text quoted from earlier messages, forwarded text, and attachments are treated as untrusted data; attachment contents are not read.
            </p>
            <div className="space-y-2">
              <Button
                variant="secondary"
                disabled={busy || !data.running}
                onClick={async () => {
                  let created: { code: string; expires_at: string; address: string } | null = null;
                  if (await run(async () => (created = await apiJson("/api/email/pairing", { method: "POST" })))) setCode(created);
                }}
              >
                Pair a sender
              </Button>
              {code ? (
                <p className="text-body">
                  From the address you want to pair, email <span className="font-semibold">{code.address || "your Gmail address"}</span> with the text <InlineCode className="font-semibold">/pair {code.code}</InlineCode>. It works once until{" "}
                  {new Date(code.expires_at).toLocaleTimeString()}.
                </p>
              ) : null}
            </div>
            <div>
              <h3 className="mb-2 text-body font-semibold">Paired senders</h3>
              {data.allowed_senders.length === 0 ? (
                <EmptyState icon={Mail}>No senders paired.</EmptyState>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {data.allowed_senders.map((address) => (
                    <li key={address} className="flex items-center justify-between gap-2 p-3 text-body">
                      <span className="break-all">{address}</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={async () =>
                          (await run(() => apiJson("/api/email", { method: "PUT", json: { email_allowed_senders: data.allowed_senders.filter((item) => item !== address) } }), "Sender removed")) && (await refresh())
                        }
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
