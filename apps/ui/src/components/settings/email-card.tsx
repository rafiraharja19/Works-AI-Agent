import { useState } from "react";
import { BrandLogo } from "@/components/provider-logo";
import { CannotOpenRow, useUnreadable } from "@/components/secret-key-warning";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, PaneSwitch } from "@/components/settings/pane-form";
import { EmptyState } from "@/components/ui/empty-state";
import { apiJson } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { InlineCode } from "@/components/inline-code";
import { formatClock } from "@/lib/format-when";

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
  const unreadable = useUnreadable();
  const [code, setCode] = useState<{ code: string; expires_at: string; address: string } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["email"] });
  const data = query.data;

  return (
    <div className="flex flex-col gap-3">
    <PaneCard title="Email" actions={data ? (data.enabled ? <Badge tone={data.running ? "good" : "warn"}>{data.running ? "Running" : "Not running"}</Badge> : <Badge>Off</Badge>) : undefined}>
      <PaneNote>Chat with Works by email through your own Gmail account. Only senders you pair can talk to it, and the sender must pass Gmail&apos;s DKIM and DMARC checks; anyone else gets no reply.</PaneNote>
      <PaneQuery query={query}>
        {data ? (
          <>
            <CannotOpenRow label="Saved Gmail sign-in" show={unreadable.secrets.has("gmail_refresh_token") && !data.google.connected} />
            {!data.google.client_configured ? (
              <Row
                label={<span className="inline-flex items-center gap-2">
                  <BrandLogo name="google" />
                  Google sign-in client
                </span>}
                description="Save one OAuth client (Desktop app) in Settings › Google to connect Gmail and Google Drive."
              >
                <Badge tone="neutral">Not set</Badge>
                <Button size={24} variant="secondary" asChild>
                  <Link to="/settings" search={{ section: "google" }} replace>
                    Set up in Settings › Google
                  </Link>
                </Button>
              </Row>
            ) : (
              <Row label={
                <span className="inline-flex items-center gap-2">
                  <BrandLogo name="gmail" />
                  {data.google.connected ? "Gmail connected" : "Gmail not connected"}
                </span>
              } description={data.address || undefined}>
                {data.google.connected ? <Badge tone="good">Connected</Badge> : <Badge tone="neutral">Not connected</Badge>}
                {!data.google.connected ? (
                  <Button
                    size={24}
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
                    size={24}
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
                <Button size={24} variant="plain" asChild>
                  <Link to="/settings" search={{ section: "google" }} replace>
                    Manage client
                  </Link>
                </Button>
              </Row>
            )}
            {data.google.error ? <PaneNote className="text-warning-text">{data.google.error.message}</PaneNote> : null}
            <PaneSwitch
              checked={data.enabled}
              disabled={busy || (!data.enabled && !data.google.connected)}
              label="Enable the Email channel"
              onCheckedChange={async (value) => (await run(() => apiJson("/api/email", { method: "PUT", json: { email_enabled: value } }))) && (await refresh())}
            />
            {data.enabled ? (
              <Row label="Status" description={data.error ?? undefined}>
                <Badge tone={data.running ? "good" : "warn"}>{data.running ? "Listening" : "Not running"}</Badge>
              </Row>
            ) : null}
            <PaneNote>
              Approvals cannot be answered by email: when a task needs one, Works stops and tells you to use the desktop app or Telegram. Shell commands and Auto mode are off for email. Text quoted from earlier messages, forwarded text, and attachments are treated as untrusted data; attachment contents are not read.
            </PaneNote>
            <PaneBlock className="flex flex-col gap-2">
              <div>
                <Button size={24}
                  variant="secondary"
                  disabled={busy || !data.running}
                  onClick={async () => {
                    let created: { code: string; expires_at: string; address: string } | null = null;
                    if (await run(async () => (created = await apiJson("/api/email/pairing", { method: "POST" })))) setCode(created);
                  }}
                >
                  Pair a sender
                </Button>
              </div>
              {code ? (
                <p className="text-callout">
                  From the address you want to pair, email <span className="font-medium">{code.address || "your Gmail address"}</span> with the text <InlineCode className="font-medium">/pair {code.code}</InlineCode>. It works once until{" "}
                  {formatClock(code.expires_at)}.
                </p>
              ) : null}
            </PaneBlock>
          </>
        ) : null}
      </PaneQuery>
    </PaneCard>
    {data ? (
      <PaneCard title="Paired senders">
        {data.allowed_senders.length === 0 ? (
          <PaneBlock>
            <EmptyState icon={Mail}>No senders paired.</EmptyState>
          </PaneBlock>
        ) : (
          data.allowed_senders.map((address) => (
            <Row key={address} label={<span className="break-all">{address}</span>}>
              <Button
                variant="secondary"
                size={24}
                disabled={busy}
                onClick={async () =>
                  (await run(() => apiJson("/api/email", { method: "PUT", json: { email_allowed_senders: data.allowed_senders.filter((item) => item !== address) } }), "Sender removed")) && (await refresh())
                }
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
