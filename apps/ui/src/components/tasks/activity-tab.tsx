import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Card, QueryState, useAction } from "@/components/kit";
import { Bot, ListChecks } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { historyApi, tasksApi, type AgentTask, type SubagentRun, type TaskStatus } from "@/lib/tasks-api";

const TONE: Record<string, "good" | "warn" | "bad" | "neutral"> = {
  running: "warn",
  completed: "good",
  failed: "bad",
  cancelled: "neutral",
  interrupted: "neutral",
  budget_exceeded: "bad",
  needs_approval: "warn",
};

const STATUS_LABEL: Record<string, string> = {
  running: "Running",
  completed: "Finished",
  failed: "Failed",
  cancelled: "Stopped",
  interrupted: "Interrupted",
  budget_exceeded: "Budget reached",
  needs_approval: "Needs approval",
};

export function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status.replace(/_/g, " ");
}

function duration(start: string, end: string | null): string {
  const seconds = Math.max(0, Math.round(((end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime()) / 1000));
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
}

function TaskRow({ task }: { task: AgentTask }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  return (
    <li className="flex flex-wrap items-center gap-2 py-3 first:pt-0">
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={TONE[task.status] ?? "neutral"}>{statusLabel(task.status)}</Badge>
          <span className="font-medium">{task.kind === "scheduled" ? "Scheduled task" : task.kind === "chat" ? "Chat answer" : task.kind}</span>
          <span className="font-mono text-xs text-muted-foreground">{task.id.slice(0, 8)}</span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {new Date(task.created_at).toLocaleString()} · {duration(task.created_at, task.finished_at)} · via {task.channel}
          {task.error ? ` · ${task.error}` : ""}
        </p>
      </div>
      {task.conversation_id ? (
        <Link to="/chat" search={{ c: task.conversation_id }} className="text-xs underline underline-offset-4">
          Open conversation
        </Link>
      ) : null}
      {task.status === "running" ? (
        <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => tasksApi.stop(task.id), "Stopping…")) && (await queryClient.invalidateQueries({ queryKey: ["agent-tasks"] }))}>
          Stop
        </Button>
      ) : null}
    </li>
  );
}

function TasksCard() {
  const query = useQuery({
    queryKey: ["agent-tasks"],
    queryFn: () => tasksApi.list(50),
    refetchInterval: (q) => (q.state.data?.some((task: AgentTask) => task.status === ("running" as TaskStatus)) ? 2000 : 8000),
  });
  return (
    <Card title="Agent tasks" description="Every answer or scheduled run the agent worked on, newest first. A running task keeps going even if you close the chat; stop it here.">
      <QueryState query={query}>
        {query.data && query.data.length > 0 ? <ul className="divide-y divide-border">{query.data.map((task) => <TaskRow key={task.id} task={task} />)}</ul> : <EmptyState icon={ListChecks}>No tasks yet.</EmptyState>}
      </QueryState>
    </Card>
  );
}

function SubagentRunRow({ run }: { run: SubagentRun }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={TONE[run.status] ?? "neutral"}>{statusLabel(run.status)}</Badge>
        <span className="font-medium">{run.profile_name ?? run.profile_id ?? "Subagent"}</span>
        <span className="text-xs text-muted-foreground">
          {new Date(run.created_at).toLocaleString()} · {duration(run.created_at, run.finished_at)}
          {run.tokens ? ` · ${run.tokens.toLocaleString()} tokens` : ""}
          {run.model ? ` · ${run.model}` : ""}
        </span>
      </div>
      <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-sm">{run.instruction}</p>
      {run.result_text || run.error ? (
        <>
          <Button size="sm" variant="plain" className="mt-1" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? "Hide result" : "Show result"}
          </Button>
          {open ? <p className={`mt-1 whitespace-pre-wrap break-words text-sm ${run.error ? "text-destructive-text" : "text-muted-foreground"}`}>{run.error ?? run.result_text}</p> : null}
        </>
      ) : null}
      <p className="mt-1 break-words font-mono text-xs text-muted-foreground">{run.tools.join(", ") || "no tools"}</p>
    </li>
  );
}

function SubagentRunsCard() {
  const query = useQuery({ queryKey: ["subagent-runs"], queryFn: () => historyApi.subagentRuns(), refetchInterval: 8000 });
  return (
    <Card title="Subagent history" description="Helpers the agent delegated work to, with what they were asked and what they returned.">
      <QueryState query={query}>
        {query.data && query.data.length > 0 ? <ul className="divide-y divide-border">{query.data.map((run) => <SubagentRunRow key={run.id} run={run} />)}</ul> : <EmptyState icon={Bot}>No subagent runs yet.</EmptyState>}
      </QueryState>
    </Card>
  );
}

export function ActivityTab() {
  return (
    <div className="flex flex-col gap-4">
      <TasksCard />
      <SubagentRunsCard />
    </div>
  );
}
