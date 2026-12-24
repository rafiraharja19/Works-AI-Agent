import { CodeView } from "@/components/code-view";
import { useId, useState } from "react";
import { useListView } from "@/components/tasks/list-view";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, PaneCard, PaneHeading, Row, pageInput } from "@/components/kit";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { ScrollText } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { auditFields } from "@/lib/audit-fields";
import { historyApi, type AuditEntry } from "@/lib/tasks-api";
import { formatWhen } from "@/lib/format-when";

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
  const fields = auditFields(entry.detail);
  const detail = entry.detail;
  return (
    <>
      <Row
        label={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={DECISION_TONE[entry.decision] ?? "neutral"}>{entry.decision}</Badge>
            <span className="break-all font-mono">{entry.tool}</span>
            <Badge>{entry.tier}</Badge>
          </span>
        }
        description={
          <>
            {entry.summary ? <span className="block break-words">{entry.summary}</span> : null}
            <span className="block">
              by {entry.actor} · {entry.channel} · {formatWhen(entry.created_at, { time: true })}
            </span>
          </>
        }
      >
        {detail ? (
          <Button size={28} variant="secondary" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? "Hide details" : "Details"}
          </Button>
        ) : null}
      </Row>
      {detail && open ? (
        <PaneBlock>
          {fields ? (
            <dl className="space-y-2 text-callout" aria-label="Details">
              {fields.map((field) => (
                <div key={field.key} className="grid gap-1 sm:grid-cols-[8rem_1fr] sm:gap-3">
                  <dt className="text-footnote text-muted-foreground">{field.key}</dt>
                  <dd className="m-0 min-w-0">
                    {field.block ? (
                      <CodeView code={field.value} language={/^\s*[{[]/.test(field.value) ? "json" : undefined} wrap variant="compact" maxHeight="15rem" label={field.key} className="rounded-md" />
                    ) : (
                      <span className="break-words">{field.value}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <CodeView code={detail} wrap variant="compact" maxHeight="15rem" label="Details" className="rounded-md" />
          )}
        </PaneBlock>
      ) : null}
    </>
  );
}

export function AuditTab() {
  const uid = useId();
  const { view, set } = useListView("audit", { tool: "" });
  const applied = view.tool;
  const [filter, setFilter] = useState(applied);
  const query = useQuery({ queryKey: ["audit", applied], queryFn: () => historyApi.audit(applied || undefined), refetchInterval: 10_000 });

  return (
    <div>
      <PaneHeading note="Every permission decision and sensitive action, including approvals you gave. Entries can only be added, never edited or removed.">Audit log</PaneHeading>
      <PaneCard>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            set({ tool: filter.trim() });
          }}
        >
          <Row label="Filter by tool name" htmlFor={`${uid}-filter`}>
            <input id={`${uid}-filter`} className={`${pageInput} w-56`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="write_file or providers" />
            <Button type="submit" size={28} variant="secondary">
              Filter
            </Button>
          </Row>
        </form>
      </PaneCard>
      <PaneCard>
        <PaneQuery query={query}>
          {query.data && query.data.length > 0 ? (
            query.data.map((entry) => <AuditRow key={entry.id} entry={entry} />)
          ) : (
            <PaneBlock>
              <EmptyState icon={ScrollText}>No entries.</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
    </div>
  );
}
