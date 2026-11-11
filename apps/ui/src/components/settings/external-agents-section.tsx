import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChatDiffView } from "@/components/chat-diff-view";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge, Card, QueryState, useAction } from "@/components/kit";
import { SwitchRow } from "@/components/ui/switch";
import { confirmAction } from "@/lib/confirm";
import { agentRunsApi, externalAgentsApi, type AgentRun, type AgentRunStatus } from "@/lib/settings-api";
import { InlineCode } from "@/components/inline-code";

const TONE: Record<AgentRunStatus, "good" | "warn" | "bad" | "neutral"> = { running: "warn", completed: "good", failed: "bad", cancelled: "neutral", interrupted: "bad" };
const STATUS_LABEL: Record<AgentRunStatus, string> = { running: "Running", completed: "Finished", failed: "Failed", cancelled: "Stopped", interrupted: "Interrupted" };

function money(value: number | null): string {
  return value === null ? "" : ` · $${value.toFixed(2)}`;
}

function AgentsCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["external-agents"], queryFn: externalAgentsApi.get, refetchOnWindowFocus: false }); // deteksi menjalankan claude --version: jangan ulangi tiap jendela difokuskan
  const { busy, run } = useAction();
  const data = query.data;
  const claude = data?.agents.find((agent) => agent.agent === "claude");
  const limits = data?.limits;

  return (
    <Card
      title="Coding agents"
      description="Let the assistant hand a coding task to Claude Code. It works in a separate git worktree and you review the changes before anything is merged."
      actions={
        <Button size="sm" variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>
          Check again
        </Button>
      }
    >
      <QueryState query={query}>
        <SwitchRow
          label="Allow Claude Code to work on my code"
          checked={data?.enabled ?? false}
          disabled={busy}
          onCheckedChange={async (enabled) => (await run(() => externalAgentsApi.setEnabled(enabled), enabled ? "Coding agents on" : "Coding agents off")) && (await queryClient.invalidateQueries({ queryKey: ["external-agents"] }))}
        />
        <p className="mb-4 text-footnote text-muted-foreground">Off by default. Every task still asks for your approval first, and that approval is never remembered.</p>
        <dl className="grid gap-x-4 gap-y-2 border-t border-border pt-4 text-body sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">Claude Code</dt>
          <dd className="flex flex-wrap items-center gap-2">
            {claude?.installed ? <Badge tone="good">Installed</Badge> : <Badge tone="bad">Not found</Badge>}
            <span className="text-muted-foreground">{claude?.installed ? `Version ${claude.version}` : "Install Claude Code and make sure the claude command works in a terminal."}</span>
          </dd>
          <dt className="text-muted-foreground">Subscription token</dt>
          <dd className="flex flex-wrap items-center gap-2">
            {claude?.token ? <Badge tone="good">Saved</Badge> : <Badge tone="warn">Not saved</Badge>}
            <span className="text-muted-foreground">
              Create one with <InlineCode className="font-mono">claude setup-token</InlineCode>, then save it as the Claude Code token in{" "}
              <Link to="/settings" search={{ section: "models" }} className="underline underline-offset-4">
                Models &amp; keys
              </Link>
              .
            </span>
          </dd>
          <dt className="text-muted-foreground">Limits</dt>
          <dd className="text-muted-foreground">
            {limits
              ? `${limits.max_concurrent} agent at a time · ${limits.timeout_minutes} minutes per task · budget $${limits.default_budget_usd.toFixed(2)} by default (at most $${limits.max_budget_usd.toFixed(2)}) · ${limits.max_worktrees} worktrees kept`
              : ""}
          </dd>
        </dl>
        <p className="mt-4 border-t border-border pt-4 text-footnote text-muted-foreground">
          Claude Code is not sandboxed: it can run shell commands and use the network inside its worktree. Usage counts against your Claude subscription, and the token is the same one the reviewer uses, so keep this computer to yourself.
        </p>
      </QueryState>
    </Card>
  );
}

function RunRow({ run: row }: { run: AgentRun }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const diff = useQuery({ queryKey: ["agent-run-diff", row.id], queryFn: () => agentRunsApi.diff(row.id), enabled: open && row.worktree_exists });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["agent-runs"] });
  const result = diff.data;

  return (
    <li className="py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={TONE[row.status]}>{STATUS_LABEL[row.status]}</Badge>
        {row.merged_into ? <Badge tone="good">{`Merged into ${row.merged_into}`}</Badge> : null}
        <span className="min-w-0 flex-1 basis-56 break-words font-semibold">{row.title || "Coding task"}</span>
        {row.status === "running" ? (
          <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => agentRunsApi.stop(row.id), "Agent stopped")) && (await refresh())}>
            Stop
          </Button>
        ) : null}
        {row.worktree_exists ? (
          <Button size="sm" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide changes" : "Review changes"}
          </Button>
        ) : null}
        {row.worktree_exists && row.status !== "running" ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              const detail = row.merged_into ? "The changes were already merged, so nothing is lost." : "Changes that were not merged are lost.";
              if ((await confirmAction(`The worktree ${row.worktree_id} and its branch are deleted. ${detail}`, { title: "Remove this worktree?", confirmLabel: "Remove", destructive: true })) && (await run(() => agentRunsApi.removeWorktree(row.id), "Worktree removed"))) {
                setOpen(false);
                await refresh();
              }
            }}
          >
            Remove worktree
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-footnote text-muted-foreground">
        {`${row.agent === "claude" ? "Claude Code" : row.agent} · ${row.branch} · ${new Date(row.created_at).toLocaleString()}${money(row.cost_usd)}`}
        {row.worktree_exists ? "" : " · worktree removed"}
      </p>
      {row.summary || row.error ? <p className={`mt-1 line-clamp-3 whitespace-pre-wrap break-words text-body ${row.error ? "text-destructive-text" : "text-muted-foreground"}`}>{row.error ?? row.summary}</p> : null}
      {open ? (
        <div className="mt-2">
          {diff.isPending ? <p className="text-body text-muted-foreground">Loading changes…</p> : null}
          {diff.isError ? <p role="alert" className="text-body text-destructive-text">The changes could not be read.</p> : null}
          {result ? (
            <>
              <p className="mb-1 text-footnote text-muted-foreground">{result.files.length === 1 ? "1 file changed" : `${result.files.length} files changed`}{result.truncated ? " (patch shortened)" : ""}</p>
              {result.patch ? <ChatDiffView diff={result.patch} /> : <p className="text-body text-muted-foreground">No changes yet.</p>}
              {result.blocked.length > 0 ? (
                <p role="status" className="mt-2 text-body text-warning-text">{`These files can never be merged automatically: ${result.blocked.join(", ")}. Apply the rest by hand.`}</p>
              ) : result.mergeable ? (
                <p className="mt-2 text-footnote text-muted-foreground">To merge, ask the assistant. You will see a card with this diff and nothing changes until you approve it.</p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function RunsCard() {
  const query = useQuery({
    queryKey: ["agent-runs"],
    queryFn: () => agentRunsApi.list(50),
    refetchInterval: (q) => (q.state.data?.some((item) => item.status === "running") ? 3000 : 15000),
  });
  return (
    <Card title="Runs" description="Tasks handed to a coding agent, newest first. A running task can be stopped here or from Tasks > Activity.">
      <QueryState query={query}>
        {query.data && query.data.length > 0 ? (
          <ul className="divide-y divide-border">
            {query.data.map((item) => (
              <RunRow key={item.id} run={item} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={Bot}>No coding agent runs yet.</EmptyState>
        )}
      </QueryState>
    </Card>
  );
}

export function ExternalAgentsSection() {
  return (
    <div className="space-y-4">
      <AgentsCard />
      <RunsCard />
    </div>
  );
}
