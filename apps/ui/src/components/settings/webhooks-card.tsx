import { Fragment, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Webhook } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { Switch } from "@/components/ui/switch";
import { PaneBlock, PaneNote, PaneQuery, paneInput, paneTextarea } from "@/components/settings/pane-form";
import { getConnection } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { useAutomationPause } from "@/lib/automation-paused";
import { hooksApi, type HookCreated } from "@/lib/settings-api";

const SEARCH_MIN_ROWS = 10; // aturan 13e: kolom cari hanya bila daftar > 10 baris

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
  const { paused } = useAutomationPause();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [instruction, setInstruction] = useState("");
  const [fresh, setFresh] = useState<HookCreated | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["hooks"] });
  const base = getConnection().apiBase;
  const hooks = query.data?.hooks ?? [];
  const [search, setSearch] = useState("");
  const [resultFilter, setResultFilter] = useState("all");
  const needle = search.trim().toLowerCase();
  const shown = hooks.filter((hook) => (resultFilter === "all" || (hook.last_status ?? "never") === resultFilter) && `${hook.name} ${hook.instruction}`.toLowerCase().includes(needle));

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
      title="Start from another app"
      actions={
        <Button size={24} variant="secondary" aria-expanded={adding} onClick={() => setAdding((open) => !open)}>
          Add app trigger
        </Button>
      }
    >
      <PaneQuery query={query}>
        <PaneNote>Let another app start Works with a web request; what it sends is only data, and risky actions still wait for your approval.</PaneNote>
        {fresh ? (
          <PaneBlock className="text-callout" >
          <div role="status">
            <p className="font-medium">Token for {fresh.name}. It is shown only once.</p>
            <p className="mt-1 break-all font-mono text-footnote">{fresh.token}</p>
            <p className="mt-2 text-footnote text-muted-foreground">
              Send <span className="font-mono">POST {base}{fresh.path}</span> with the header <span className="font-mono">Authorization: Bearer &lt;token&gt;</span>. Limit: {query.data?.rate_limit_per_minute ?? 30} requests per minute.
            </p>
            <div className="mt-2 flex gap-2">
              <Button size={24} variant="secondary" onClick={() => void copy(fresh.token)}>
                Copy token
              </Button>
              <Button size={24} variant="secondary" onClick={() => setFresh(null)}>
                I saved it
              </Button>
            </div>
          </div>
          </PaneBlock>
        ) : null}
        {hooks.length > SEARCH_MIN_ROWS ? (
          <PaneBlock>
            <ListToolbar query={search} onQueryChange={setSearch} searchLabel="Search app triggers" placeholder="Search app triggers…"
              count={`${shown.length} of ${hooks.length}`}
              filter={{ label: "Last result", groups: [{ label: "Last result", value: resultFilter, all: "all", onChange: setResultFilter, options: [{ value: "all", label: "All" }, ...Object.entries(STATUS_TEXT).map(([value, label]) => ({ value, label })), { value: "never", label: "Not run yet" }] }] }}
            />
          </PaneBlock>
        ) : null}
        {hooks.length === 0 ? (
          <PaneNote>No app triggers yet.</PaneNote>
        ) : shown.length === 0 ? (
          <PaneBlock>
            <p className="text-callout text-muted-foreground">No results</p>
          </PaneBlock>
        ) : (
          shown.map((hook) => {
            const last = ago(hook.last_triggered_at);
            return (
              <Fragment key={hook.id}>
                <Row label={hook.name} description={paused ? "Callers get “Works is paused”" : `runs in Manual${last ? ` · last ${last}` : ""}`} icon={<Webhook aria-hidden="true" className="icon-md text-muted-foreground" />}>
                  {paused ? <Badge tone="warn">Paused</Badge> : null}
                  {hook.last_status ? <Badge tone={hook.last_status === "failed" ? "bad" : hook.last_status === "needs_approval" ? "warn" : "neutral"}>{STATUS_TEXT[hook.last_status] ?? hook.last_status}</Badge> : null}
                  <span className="text-footnote text-muted-foreground">{hook.trigger_count} calls</span>
                  <Button
                    size={24}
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
                    size={24}
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                      if ((await confirmAction("Anything still using its token will get an error.", { title: `Delete ${hook.name}?`, confirmLabel: "Delete", destructive: true })) && (await run(() => hooksApi.remove(hook.id), "App trigger deleted"))) await refresh();
                    }}
                  >
                    Delete
                  </Button>
                  <Switch
                    aria-label={`App trigger ${hook.name}`}
                    checked={hook.enabled}
                    disabled={busy}
                    onCheckedChange={async (enabled) => (await run(() => hooksApi.update(hook.id, { enabled }), enabled ? "App trigger on" : "App trigger off")) && (await refresh())}
                  />
                </Row>
                <p className="break-all px-3.5 pb-2 text-footnote text-muted-foreground">
                  <span className="font-mono">POST {base}{hook.path}</span> · {hook.instruction}
                </p>
              </Fragment>
            );
          })
        )}
        {adding ? (
        <form
          className="border-t-[0.5px] border-border"
          onSubmit={async (event) => {
            event.preventDefault();
            try {
              setFresh(await hooksApi.create(name.trim(), instruction.trim()));
              setName("");
              setInstruction("");
              await refresh();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not create the app trigger.");
            }
          }}
        >
          <FormRow label="Name" htmlFor="webhook-name">
            <input id="webhook-name" className={paneInput} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
          </FormRow>
          <FormRow label="What should Works do?" description="For example: Summarise the deploy result in two sentences and tell me if anything failed." htmlFor="webhook-instruction">
            <textarea id="webhook-instruction" className={paneTextarea} rows={3} maxLength={4000} value={instruction} onChange={(event) => setInstruction(event.target.value)} />
          </FormRow>
          <div className="border-t-[0.5px] border-border px-3.5 py-2.5">
            <Button size={24} type="submit" variant="secondary" disabled={busy || !name.trim() || !instruction.trim()}>
              Create app trigger
            </Button>
          </div>
        </form>
        ) : null}
      </PaneQuery>
    </PaneCard>
  );
}
