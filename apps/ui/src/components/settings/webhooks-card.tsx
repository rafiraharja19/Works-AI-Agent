import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Webhook } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Field, QueryState, inputClass, textareaClass, useAction } from "@/components/kit";
import { Switch } from "@/components/ui/switch";
import { PaneCard, PaneRow } from "@/components/settings/usage-section";
import { getConnection } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { hooksApi, type HookCreated } from "@/lib/settings-api";

const STATUS_TEXT: Record<string, string> = { running: "Running", completed: "Finished", failed: "Failed", needs_approval: "Needs approval" };

/** "2h ago" untuk baris webhook (mockup 14b); null = belum pernah dipicu. */
function ago(iso: string | null): string | null {
  if (!iso) return null;
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

/** Webhook masuk (15.5-e): token per hook hanya tampil sekali; isi permintaan hanya data. */
export function WebhooksCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["hooks"], queryFn: hooksApi.list });
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [instruction, setInstruction] = useState("");
  const [fresh, setFresh] = useState<HookCreated | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["hooks"] });
  const base = getConnection().apiBase;
  const hooks = query.data?.hooks ?? [];

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Could not copy. Select the text and copy it yourself.");
    }
  };

  return (
    <PaneCard
      title="Webhooks"
      note="moved from Subagents"
      actions={
        <Button size="sm" variant="secondary" aria-expanded={adding} onClick={() => setAdding((open) => !open)}>
          Add webhook
        </Button>
      }
    >
      <QueryState query={query}>
        <p className="border-t border-border px-3.5 py-2 text-footnote text-muted-foreground">Let another system start the agent with a web request. Each webhook has its own secret token and a fixed instruction that you write. What the other system sends is only data for the agent to read, never instructions. Anything risky still waits for your approval.</p>
        {fresh ? (
          <div className="mx-3.5 mb-3 rounded-xl border border-border bg-surface p-3 text-body" role="status">
            <p className="font-semibold">Token for {fresh.name}. It is shown only once.</p>
            <p className="mt-1 break-all font-mono text-footnote">{fresh.token}</p>
            <p className="mt-2 text-footnote text-muted-foreground">
              Send <span className="font-mono">POST {base}{fresh.path}</span> with the header <span className="font-mono">Authorization: Bearer &lt;token&gt;</span>. Limit: {query.data?.rate_limit_per_minute ?? 30} requests per minute.
            </p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => void copy(fresh.token)}>
                Copy token
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setFresh(null)}>
                I saved it
              </Button>
            </div>
          </div>
        ) : null}
        {hooks.length === 0 ? (
          <p className="border-t border-border px-3.5 py-2 text-callout text-muted-foreground">No webhooks yet.</p>
        ) : (
          hooks.map((hook) => {
            const last = ago(hook.last_triggered_at);
            return (
              <div key={hook.id}>
                <PaneRow label={hook.name} hint={`runs in Manual${last ? ` · last ${last}` : ""}`} icon={<Webhook aria-hidden="true" className="icon-md text-muted-foreground" />}>
                  {hook.last_status ? <Badge tone={hook.last_status === "failed" ? "bad" : hook.last_status === "needs_approval" ? "warn" : "neutral"}>{STATUS_TEXT[hook.last_status] ?? hook.last_status}</Badge> : null}
                  <span className="text-footnote text-muted-foreground">{hook.trigger_count} calls</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                      if (!(await confirmAction("The current token stops working right away. You will see the new one once.", { title: `Replace the token for ${hook.name}?`, confirmLabel: "Replace token", destructive: true }))) return;
                      try {
                        setFresh(await hooksApi.rotate(hook.id));
                        await refresh();
                      } catch {
                        toast.error("Could not replace the token.");
                      }
                    }}
                  >
                    Replace token
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                      if ((await confirmAction("Anything still using its token will get an error.", { title: `Delete ${hook.name}?`, confirmLabel: "Delete", destructive: true })) && (await run(() => hooksApi.remove(hook.id), "Webhook deleted"))) await refresh();
                    }}
                  >
                    Delete
                  </Button>
                  <Switch
                    aria-label={`Webhook ${hook.name}`}
                    checked={hook.enabled}
                    disabled={busy}
                    onCheckedChange={async (enabled) => (await run(() => hooksApi.update(hook.id, { enabled }), enabled ? "Webhook on" : "Webhook off")) && (await refresh())}
                  />
                </PaneRow>
                <p className="break-all px-3.5 pb-2 text-footnote text-muted-foreground">
                  <span className="font-mono">POST {base}{hook.path}</span> · {hook.instruction}
                </p>
              </div>
            );
          })
        )}
        {adding ? (
        <form
          className="grid gap-3 border-t border-border px-3.5 py-3"
          onSubmit={async (event) => {
            event.preventDefault();
            try {
              setFresh(await hooksApi.create(name.trim(), instruction.trim()));
              setName("");
              setInstruction("");
              await refresh();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not create the webhook.");
            }
          }}
        >
          <Field label="Name">
            <input className={inputClass} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="What should the agent do?" hint="For example: Summarise the deploy result in two sentences and tell me if anything failed.">
            <textarea className={textareaClass} rows={3} maxLength={4000} value={instruction} onChange={(event) => setInstruction(event.target.value)} />
          </Field>
          <div>
            <Button type="submit" variant="secondary" disabled={busy || !name.trim() || !instruction.trim()}>
              Create webhook
            </Button>
          </div>
        </form>
        ) : null}
      </QueryState>
    </PaneCard>
  );
}
