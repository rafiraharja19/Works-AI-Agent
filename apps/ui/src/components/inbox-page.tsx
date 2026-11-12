import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, QueryState, useAction } from "@/components/kit";
import { CircleCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { AppToolbar } from "@/components/app-toolbar";
import { KIND_LABEL, inboxApi, type InboxItem } from "@/lib/inbox-api";
import { mcpApi } from "@/lib/settings-api";
import { pluginsApi } from "@/lib/plugins-api";
import { toolsApi } from "@/lib/tools-api";
import { cn } from "@/lib/utils";

const linkClass = "inline-flex min-h-9 items-center rounded-md border border-border px-3 text-body hover:bg-surface-2 ";

/** Tautan ke tempat memutuskan: kartu persetujuan tetap di halaman masing-masing (Knowledge, Settings, chat). */
function ReviewLink({ item }: { item: InboxItem }) {
  const { link } = item;
  const label = item.actionable ? (item.kind === "skill" ? "Review and install" : "Review") : "Details";
  if (link.route === "chat") return <Link to="/chat" search={{ c: link.conversation }} className={linkClass}>{label}</Link>;
  if (link.route === "knowledge") return <Link to="/knowledge" search={{ tab: (link.tab ?? "skills") as "skills" }} className={linkClass}>{label}</Link>;
  if (link.route === "tasks") return <Link to="/tasks" search={{ tab: (link.tab ?? "scheduled") as "scheduled" }} className={linkClass}>{label}</Link>;
  return <Link to="/settings" search={{ section: (link.section ?? "models") as "models" }} className={linkClass}>{label}</Link>;
}

type Verdict = { label: string; run: () => Promise<unknown>; primary?: boolean };

/** Tombol keputusan per jenis item. Kartu izin memakai opsi kartunya; skill tetap lewat Review and install (kodenya dilihat dulu). */
function verdicts(item: InboxItem): Verdict[] {
  const key = item.id.slice(item.id.indexOf(":") + 1);
  const { decision } = item;
  if (decision) return decision.options.map((option) => ({ label: option.label, primary: option.tone === "primary", run: () => inboxApi.decide(decision, option.id) }));
  if (item.kind === "tool") return [{ label: "Approve", primary: true, run: () => toolsApi.approve(key) }, { label: "Reject", run: () => toolsApi.reject(key) }];
  if (item.kind === "plugin") return [{ label: "Approve", primary: true, run: () => pluginsApi.approve(key) }, { label: "Reject", run: () => pluginsApi.reject(key) }];
  if (item.kind === "mcp" && !key.endsWith(":changed")) return [{ label: "Approve", primary: true, run: () => mcpApi.approve(key) }, { label: "Deny", run: () => mcpApi.deny(key) }];
  return [];
}

function Row({ item, onDecided }: { item: InboxItem; onDecided: (item: InboxItem) => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const done = Boolean(item.done);
  const choices = item.actionable && !done ? verdicts(item) : [];
  return (
    <li className={cn("flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0", done && "opacity-45")} data-inbox-item={item.id} data-done={done || undefined}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={item.actionable ? "warn" : "neutral"}>{KIND_LABEL[item.kind]}</Badge>
          <span className="break-words text-body font-semibold">{item.title}</span>
          {done ? <Badge tone="good">Done</Badge> : null}
        </div>
        {item.detail ? <p className="mt-1 break-words text-body text-muted-foreground">{item.detail}</p> : null}
        {item.decision?.target ? <p className="mt-1 break-all font-mono text-footnote text-muted-foreground">{item.decision.target}</p> : null}
        {item.created_at ? <p className="mt-1 text-footnote text-muted-foreground">{new Date(item.created_at).toLocaleString()}</p> : null}
        {choices.length ? (
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={`Decide: ${item.title}`}>
            {choices.map((choice) => (
              <Button
                key={choice.label}
                size="sm"
                variant={choice.primary ? "primary" : "secondary"}
                disabled={busy}
                onClick={async () => {
                  if (await run(choice.run)) {
                    onDecided(item);
                    await queryClient.invalidateQueries({ queryKey: ["inbox"] });
                  }
                }}
              >
                {choice.label}
              </Button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        {item.kind === "background" && item.actionable && item.background_id ? (
          <Button size="sm" variant="secondary" onClick={async () => { await inboxApi.markBackgroundSeen(item.background_id as string); await queryClient.invalidateQueries({ queryKey: ["inbox"] }); }}>
            Mark as read
          </Button>
        ) : null}
        <ReviewLink item={item} />
      </div>
    </li>
  );
}

export function InboxPage() {
  const query = useQuery({ queryKey: ["inbox"], queryFn: inboxApi.get, refetchInterval: 15000 });
  // Item yang baru diputuskan di sini tetap tampil sampai backend ikut mengirimnya sebagai Done (struk 24 jam, hanya kartu izin).
  const [decided, setDecided] = useState<InboxItem[]>([]);
  const items = query.data?.items ?? [];
  const known = new Set(items.filter((item) => item.done || item.actionable).map((item) => item.id));
  const doneHere = decided.filter((item) => !known.has(item.id)).map((item): InboxItem => ({ ...item, actionable: false, done: true, decision: undefined }));
  const waiting = items.filter((item) => item.actionable);
  const finished = [...items.filter((item) => item.done), ...doneHere];
  const running = items.filter((item) => !item.actionable && !item.done && item.kind === "background");
  const recent = items.filter((item) => !item.actionable && !item.done && item.kind !== "background");
  const onDecided = (item: InboxItem) => setDecided((list) => [item, ...list.filter((x) => x.id !== item.id)]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
    <AppToolbar title="Inbox" />
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-6 overflow-y-auto px-4 py-6">
      <p className="text-body text-muted-foreground">Everything waiting for your decision, in one place. Nothing here runs until you approve it.</p>
      <QueryState query={query}>
        <section aria-labelledby="waiting-title">
          <h2 id="waiting-title" className="mb-2 text-headline font-semibold">
            Waiting for you {waiting.length ? `(${waiting.length})` : ""}
          </h2>
          {waiting.length || finished.length ? (
            <ul className="divide-y divide-border rounded-xl border border-border bg-surface p-4">
              {[...waiting, ...finished].map((item) => (
                <Row key={item.id} item={item} onDecided={onDecided} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={CircleCheck}>Nothing is waiting for you.</EmptyState>
          )}
        </section>
        {running.length ? (
          <section aria-labelledby="running-title">
            <h2 id="running-title" className="mb-2 text-headline font-semibold">
              Running in the background
            </h2>
            <ul className="divide-y divide-border rounded-xl border border-border bg-surface p-4">
              {running.map((item) => (
                <Row key={item.id} item={item} onDecided={onDecided} />
              ))}
            </ul>
          </section>
        ) : null}
        {recent.length ? (
          <section aria-labelledby="recent-title">
            <h2 id="recent-title" className="mb-2 text-headline font-semibold">
              Recent agent requests that were not accepted
            </h2>
            <ul className="divide-y divide-border rounded-xl border border-border bg-surface p-4">
              {recent.map((item) => (
                <Row key={item.id} item={item} onDecided={onDecided} />
              ))}
            </ul>
          </section>
        ) : null}
      </QueryState>
    </div>
    </div>
  );
}
