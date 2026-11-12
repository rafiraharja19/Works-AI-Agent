import { Link } from "@tanstack/react-router";
import { CodeView } from "@/components/code-view";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { Bell, ScrollText } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { historyApi, scheduleApi, type AuditEntry } from "@/lib/tasks-api";

export function NotificationsTab() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["notifications"], queryFn: scheduleApi.notifications, refetchInterval: 8000 });
  const { busy, run } = useAction({ quiet: true });
  const unread = query.data?.filter((item) => !item.read_at).length ?? 0;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });

  return (
    <Card
      title="Notifications"
      description="What your scheduled tasks reported."
      actions={
        <Button size="sm" variant="secondary" disabled={busy || unread === 0} onClick={async () => (await run(() => scheduleApi.markRead())) && (await refresh())}>
          Mark all read
        </Button>
      }
    >
      <QueryState query={query}>
        {query.data && query.data.length > 0 ? (
          <ul className="divide-y divide-border">
            {query.data.map((item) => (
              <li key={item.id} className="py-3 first:pt-0">
                <div className="flex flex-wrap items-center gap-2">
                  {!item.read_at ? <Badge tone="warn">New</Badge> : null}
                  <span className={item.read_at ? "text-muted-foreground" : "font-semibold"}>{item.title}</span>
                  <Badge>{item.event.replace("_", " ")}</Badge>
                  <span className="ml-auto text-footnote text-muted-foreground">{new Date(item.created_at).toLocaleString()}</span>
                </div>
                {item.body ? <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-body text-muted-foreground">{item.body}</p> : null}
                {item.conversation_id ? (
                  <Link to="/chat" search={{ c: item.conversation_id }} className="mt-1 mr-3 inline-block text-footnote underline underline-offset-4">
                    Open conversation
                  </Link>
                ) : null}
                {!item.read_at ? (
                  <Button size="sm" variant="plain" className="mt-1" disabled={busy} onClick={async () => (await run(() => scheduleApi.markRead(item.id))) && (await refresh())}>
                    Mark read
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Bell}>No notifications yet.</EmptyState>
        )}
      </QueryState>
    </Card>
  );
}

const DECISION_TONE: Record<string, "good" | "warn" | "bad" | "neutral"> = {
  allowed: "good",
  approved: "good",
  executed: "good",
  asked: "warn",
  denied: "bad",
  blocked: "bad",
  failed: "bad",
};

function AuditRow({ entry }: { entry: AuditEntry }) {
  const [open, setOpen] = useState(false);
  let detail = entry.detail;
  try {
    detail = entry.detail ? JSON.stringify(JSON.parse(entry.detail), null, 2) : null;
  } catch {
    // detail bukan JSON: tampilkan apa adanya
  }
  return (
    <li className="py-2 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={DECISION_TONE[entry.decision] ?? "neutral"}>{entry.decision}</Badge>
        <span className="break-all font-mono text-body">{entry.tool}</span>
        <Badge>{entry.tier}</Badge>
        <span className="text-footnote text-muted-foreground">by {entry.actor} · {entry.channel}</span>
        <span className="ml-auto text-footnote text-muted-foreground">{new Date(entry.created_at).toLocaleString()}</span>
      </div>
      {entry.summary ? <p className="mt-1 break-words text-body text-muted-foreground">{entry.summary}</p> : null}
      {detail ? (
        <>
          <Button size="sm" variant="plain" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? "Hide details" : "Details"}
          </Button>
          {open ? <CodeView code={detail} language={/^\s*[{[]/.test(detail) ? "json" : undefined} wrap variant="compact" maxHeight="15rem" label="Details" className="mt-1 rounded-md" /> : null}
        </>
      ) : null}
    </li>
  );
}

export function AuditTab() {
  const [filter, setFilter] = useState("");
  const [applied, setApplied] = useState("");
  const query = useQuery({ queryKey: ["audit", applied], queryFn: () => historyApi.audit(applied || undefined), refetchInterval: 10_000 });

  return (
    <Card title="Audit log" description="Every permission decision and sensitive action, including approvals you gave. Entries can only be added, never edited or removed.">
      <form
        className="mb-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(filter.trim());
        }}
      >
        <Field label="Filter by tool name" className="flex-1 basis-56">
          <input className={inputClass} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="write_file or providers" />
        </Field>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </form>
      <QueryState query={query}>
        {query.data && query.data.length > 0 ? <ul className="divide-y divide-border">{query.data.map((entry) => <AuditRow key={entry.id} entry={entry} />)}</ul> : <EmptyState icon={ScrollText}>No entries.</EmptyState>}
      </QueryState>
    </Card>
  );
}
