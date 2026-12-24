import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, PaneCard, Row, useAction } from "@/components/kit";
import { useListView } from "@/components/tasks/list-view";
import { TasksShell } from "@/components/tasks/task-detail-page";
import { RunCard } from "@/components/tasks/workflows-tab";
import { workflowsApi } from "@/lib/workflows-api";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { ListChecks } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { activityApi, tasksApi, type ActivityItem, type ActivityStatus } from "@/lib/tasks-api";
import { agentRunsApi } from "@/lib/settings-api";
import { ChatDiffView } from "@/components/chat-diff-view";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatWhen } from "@/lib/format-when";
import { Spinner } from "@/components/ui/spinner";
import { toolLabel } from "@/lib/tool-descriptions";

const TONE: Record<ActivityStatus, "good" | "warn" | "bad" | "neutral"> = {
  waiting: "warn",
  running: "neutral",
  paused: "neutral",
  done: "good",
  failed: "bad",
  cancelled: "neutral",
};

const STATUS_LABEL: Record<ActivityStatus, string> = {
  waiting: "Waiting for you",
  running: "Running",
  paused: "Paused",
  done: "Finished",
  failed: "Failed",
  cancelled: "Stopped",
};

const REASON_LABEL: Record<string, string> = {
  approval: "Needs approval",
  question: "Has a question",
  auth: "Needs sign-in",
  resume: "Can be resumed",
  restart: "Stopped by a restart",
  interrupted: "Interrupted",
  budget: "Budget reached",
  skipped: "Skipped",
  limit: "Limit reached",
  exit_code: "Exited with an error",
  unknown: "Unknown status",
};

const SOURCE_LABEL: Record<string, string> = {
  task: "Chat answer",
  job_run: "Scheduled",
  subagent_run: "Subagent",
  background_run: "Background",
  workflow_run: "Workflow",
  agent_run: "Coding agent",
  goal: "Goal",
  pending: "Question",
  process: "Process",
};

const STATUS_FILTERS: { value: "all" | ActivityStatus; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "waiting", label: "Waiting" },
  { value: "running", label: "Running" },
  { value: "done", label: "Done" },
  { value: "failed", label: "Failed" },
];

type Category = "all" | "chat" | "job" | "sub" | "code";

const CATEGORIES: { id: Category; label: string; sources: readonly string[] }[] = [
  { id: "all", label: "All types", sources: [] },
  { id: "chat", label: "Chats", sources: ["task"] },
  { id: "job", label: "Jobs", sources: ["job_run", "workflow_run", "background_run"] },
  { id: "sub", label: "Subagents", sources: ["subagent_run"] },
  { id: "code", label: "Coding agents", sources: ["agent_run"] },
];

const READABLE = new Set(["task", "job_run", "subagent_run", "background_run", "workflow_run", "agent_run"]);

/** Teks tampil dibuat klien (K6): "Approve run_shell: npm test" dari backend menjadi "Run a command: npm test"; id tool tidak tampil. */
function friendlySummary(item: ActivityItem): string {
  const match = item.source === "pending" && item.reason === "approval" ? /^Approve ([\w.-]+)(?:: (.*))?$/.exec(item.summary) : null;
  if (!match) return item.summary;
  const label = toolLabel(match[1], "an action");
  return match[2] ? `${label}: ${match[2]}` : label;
}

function sourceLabel(item: ActivityItem): string {
  return item.source === "pending" && item.reason === "approval" ? "Approval" : (SOURCE_LABEL[item.source] ?? item.source);
}

function statusLabel(status: string): string {
  return STATUS_LABEL[status as ActivityStatus] ?? status.replace(/_/g, " ");
}

/** Detail kode run agent coding: diff worktree dalam dialog. */
function AgentRunDialog({ item, onClose }: { item: ActivityItem; onClose: () => void }) {
  const diff = useQuery({ queryKey: ["agent-run-diff", item.id], queryFn: () => agentRunsApi.diff(item.id) });
  const result = diff.data;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogTitle>{item.title}</DialogTitle>
        <DialogDescription className="sr-only">{item.summary || "Coding agent run"}</DialogDescription>
        {diff.isPending ? <Spinner label="Loading changes…" className="text-callout" /> : null}
        {diff.isError ? <p role="alert" className="text-body text-destructive-text">The changes could not be read.</p> : null}
        {result ? (
          <>
            <p className="text-footnote text-muted-foreground">{result.files.length === 1 ? "1 file changed" : `${result.files.length} files changed`}{result.truncated ? " (patch shortened)" : ""}</p>
            {result.patch ? <ChatDiffView diff={result.patch} maxHeight="60vh" /> : <p className="text-body text-muted-foreground">No changes yet.</p>}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RunSteps({ id }: { id: string }) {
  const runs = useQuery({ queryKey: ["workflow-runs"], queryFn: workflowsApi.runs });
  const run = runs.data?.find((entry) => entry.id === id);
  if (run) return <RunCard run={run} />;
  return <PaneQuery query={runs}><PaneBlock className="text-callout text-muted-foreground">These steps are no longer available.</PaneBlock></PaneQuery>;
}

export function ActivityRow({ item }: { item: ActivityItem }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const [detail, setDetail] = useState(false);
  const [steps, setSteps] = useState(false);
  // "Approval" sudah ada di label jenis; "Needs approval" mengulanginya.
  const reason = item.reason && !(item.source === "pending" && item.reason === "approval") ? REASON_LABEL[item.reason] ?? item.reason : null;
  const summary = friendlySummary(item);
  const when = formatWhen(item.updated_at);
  return (
    <>
    <Row
      label={
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={TONE[item.status] ?? "neutral"}>{statusLabel(item.status)}</Badge>
          <span className="break-words font-semibold">{item.title}</span>
          {item.unread ? <Badge tone="good">New</Badge> : null}
        </span>
      }
      description={
        <>
          <span className="block">
            {sourceLabel(item)}
            {reason && item.status !== "done" ? ` · ${reason}` : ""}
            {when ? ` · ${when}` : ""}
          </span>
          {summary ? <span className="line-clamp-2 block break-words">{summary}</span> : null}
        </>
      }
    >
      {item.source === "workflow_run" ? (
        <Button size={28} variant="secondary" aria-expanded={steps} onClick={() => setSteps(!steps)}>
          {steps ? "Hide steps" : "Show steps"}
        </Button>
      ) : null}
      {item.source === "agent_run" ? (
        <Button size={28} variant="secondary" onClick={() => setDetail(true)}>
          Review changes
        </Button>
      ) : null}
      {detail ? <AgentRunDialog item={item} onClose={() => setDetail(false)} /> : null}
      {item.conversation_id ? (
        <Link to="/chat" search={{ c: item.conversation_id }} className="text-footnote underline underline-offset-4">
          Open conversation
        </Link>
      ) : null}
      {(item.source === "task" || item.source === "agent_run") && item.status === "running" ? (
        <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => (item.source === "agent_run" ? agentRunsApi.stop(item.id) : tasksApi.stop(item.id)), "Stopping…")) && (await queryClient.invalidateQueries({ queryKey: ["activity"] }))}>
          Stop
        </Button>
      ) : null}
    </Row>
    {steps ? <RunSteps id={item.id} /> : null}
    </>
  );
}

export function ActivityTab() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const query = useQuery({
    queryKey: ["activity"],
    queryFn: () => activityApi.list(100),
    refetchInterval: (q) => (q.state.data?.items.some((item) => item.status === "running" || item.status === "waiting") ? 2000 : 8000),
  });
  const { view, set, scroll } = useListView("activity", { status: "all" as "all" | ActivityStatus, category: "all" as Category, search: "" }, !query.isPending);
  const { status: filter, category, search } = view;
  const all = query.data?.items ?? [];
  const needle = search.trim().toLowerCase();
  const matching = all.filter((item) => (filter === "all" || item.status === filter) && (!needle || `${item.title} ${item.summary}`.toLowerCase().includes(needle)));
  const inCategory = (item: ActivityItem, id: Category) => id === "all" || (CATEGORIES.find((c) => c.id === id)?.sources.includes(item.source) ?? false);
  const items = matching.filter((item) => inCategory(item, category));
  const unread = (query.data?.items ?? []).filter((item) => item.unread && READABLE.has(item.source));
  return (
    <TasksShell title="Activity" scroll={scroll}>
      <ListToolbar
        query={search}
        onQueryChange={(next) => set({ search: next })}
        searchLabel="Search activity"
        placeholder="Search activity…"
        filter={{
          label: "Filter",
          groups: [
            { label: "Status", value: filter, all: "all", onChange: (next) => set({ status: next as "all" | ActivityStatus }), options: STATUS_FILTERS.map((entry) => (entry.value === "waiting" && query.data?.waiting_count ? { ...entry, label: `Waiting (${query.data.waiting_count})` } : entry)) },
            { label: "Type", value: category, all: "all", onChange: (next) => set({ category: next as Category }), options: CATEGORIES.map(({ id, label }) => ({ value: id, label })) },
          ],
        }}
        count={`${items.length} of ${all.length}`}
      />
      <PaneCard
        title="Activity"
        note="Anything waiting for you comes first."
        actions={
          <Button
            size={28}
            variant="secondary"
            disabled={busy || unread.length === 0}
            onClick={async () => (await run(() => activityApi.markRead(unread.map((item) => ({ source: item.source, id: item.id }))), "Marking as read…")) && (await queryClient.invalidateQueries({ queryKey: ["activity"] }))}
          >
            Mark all read
          </Button>
        }
      >
        <PaneQuery query={query}>
          {items.length > 0 ? (
            items.map((item) => <ActivityRow key={`${item.source}:${item.id}`} item={item} />)
          ) : (
            <PaneBlock>
              <EmptyState icon={ListChecks}>{all.length === 0 ? "Nothing has run yet." : needle || category !== "all" ? "No results" : "Nothing here right now."}</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
    </TasksShell>
  );
}
