import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, QueryState } from "@/components/kit";
import { CircleCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { AppToolbar } from "@/components/app-toolbar";
import { KIND_LABEL, inboxApi, type InboxItem } from "@/lib/inbox-api";

const linkClass = "inline-flex min-h-9 items-center rounded-md border border-border px-3 text-body hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** Tautan ke tempat memutuskan: kartu persetujuan tetap di halaman masing-masing (Knowledge, Settings, chat). */
function ReviewLink({ item }: { item: InboxItem }) {
  const { link } = item;
  const label = item.actionable ? "Review" : "Details";
  if (link.route === "chat") return <Link to="/chat" search={{ c: link.conversation }} className={linkClass}>{label}</Link>;
  if (link.route === "knowledge") return <Link to="/knowledge" search={{ tab: (link.tab ?? "skills") as "skills" }} className={linkClass}>{label}</Link>;
  if (link.route === "tasks") return <Link to="/tasks" search={{ tab: (link.tab ?? "scheduled") as "scheduled" }} className={linkClass}>{label}</Link>;
  return <Link to="/settings" search={{ section: (link.section ?? "models") as "models" }} className={linkClass}>{label}</Link>;
}

function Row({ item }: { item: InboxItem }) {
  const queryClient = useQueryClient();
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={item.actionable ? "warn" : "neutral"}>{KIND_LABEL[item.kind]}</Badge>
          <span className="break-words text-body font-semibold">{item.title}</span>
        </div>
        {item.detail ? <p className="mt-1 break-words text-body text-muted-foreground">{item.detail}</p> : null}
        {item.created_at ? <p className="mt-1 text-footnote text-muted-foreground">{new Date(item.created_at).toLocaleString()}</p> : null}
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
  const waiting = query.data?.items.filter((item) => item.actionable) ?? [];
  const running = query.data?.items.filter((item) => !item.actionable && item.kind === "background") ?? [];
  const recent = query.data?.items.filter((item) => !item.actionable && item.kind !== "background") ?? [];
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
          {waiting.length ? (
            <ul className="divide-y divide-border rounded-xl border border-border bg-surface p-4">
              {waiting.map((item) => (
                <Row key={item.id} item={item} />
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
                <Row key={item.id} item={item} />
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
                <Row key={item.id} item={item} />
              ))}
            </ul>
          </section>
        ) : null}
      </QueryState>
    </div>
    </div>
  );
}
