import { useState } from "react";
import { BrandLogo } from "@/components/provider-logo";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { apiJson } from "@/lib/api";
import { ChatDiffView } from "@/components/chat-diff-view";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge, PaneCard, Row, useAction } from "@/components/kit";
import { PANE_SELECT, PaneBlock, PaneNote, PaneQuery, PaneSwitch } from "@/components/settings/pane-form";
import { confirmAction } from "@/lib/confirm";
import { agentRunsApi, externalAgentsApi, type AgentRun, type AgentRunStatus } from "@/lib/settings-api";
import { InlineCode } from "@/components/inline-code";
import { formatWhen } from "@/lib/format-when";
import { Spinner } from "@/components/ui/spinner";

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
    <PaneCard
      title="Coding agents"
      actions={
        <Button size={24} variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>
          Check again
        </Button>
      }
    >
      <PaneNote>Let Works hand a coding task to Claude Code. It works in a separate git worktree and you review the changes before anything is merged.</PaneNote>
      <PaneQuery query={query}>
        <PaneSwitch
          label="Allow Claude Code to work on my code"
          description="Off by default. Every task still asks for your approval first, and that approval is never remembered."
          checked={data?.enabled ?? false}
          disabled={busy}
          onCheckedChange={async (enabled) => (await run(() => externalAgentsApi.setEnabled(enabled), enabled ? "Coding agents on" : "Coding agents off")) && (await queryClient.invalidateQueries({ queryKey: ["external-agents"] }))}
        />
        <Row
          label={
            <span className="inline-flex items-center gap-2">
              <BrandLogo name="claude-code" />
              Claude Code
            </span>
          }
          description={claude?.installed ? `Version ${claude.version}` : "Install Claude Code and make sure the claude command works in a terminal."}>
          {claude?.installed ? <Badge tone="good">Installed</Badge> : <Badge tone="bad">Not found</Badge>}
        </Row>
        <Row
          label="Subscription token"
          description={
            <>
              Create one with <InlineCode className="font-mono">claude setup-token</InlineCode>, then save it as the Claude Code token in{" "}
              <Link to="/settings" search={{ section: "models", at: "keys" }} className="underline underline-offset-4">
                Models &amp; keys
              </Link>
              .
            </>
          }
        >
          {claude?.token ? <Badge tone="good">Saved</Badge> : <Badge tone="warn">Not saved</Badge>}
        </Row>
        <Row
          label="Limits"
          description={
            limits
              ? `${limits.max_concurrent} agent at a time · ${limits.timeout_minutes} minutes per task · budget $${limits.default_budget_usd.toFixed(2)} by default (at most $${limits.max_budget_usd.toFixed(2)}) · ${limits.max_worktrees} worktrees kept`
              : undefined
          }
        />
        <PaneNote>
          Claude Code is not sandboxed: it can run shell commands and use the network inside its worktree. Usage counts against your Claude subscription, and the token is the same one the reviewer uses, so keep this computer to yourself.
        </PaneNote>
      </PaneQuery>
    </PaneCard>
  );
}

const RULES = [
  { value: "off", label: "Off" },
  { value: "lite", label: "Lite" },
  { value: "full", label: "Full" },
  { value: "ultra", label: "Ultra" },
] as const;
type Rules = (typeof RULES)[number]["value"];
const RULES_NOTE: Record<Rules, string> = {
  off: "No extra rules are added.",
  lite: "Prefer the smallest change that fully solves the task.",
  full: "Smallest complete change, reuse what exists, no unrequested abstractions, one check for new logic.",
  ultra: "As Full, and question whether the change is needed at all before writing code.",
};

/** Coding rules (22.3-b, K-6): `coding_rules` di `/api/ui-settings`; teksnya dari Ponytail (MIT). Disimpan otomatis. */
function CodingRulesCard() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const query = useQuery({ queryKey: ["ui-settings"], queryFn: () => apiJson<{ coding_rules?: Rules }>("/api/ui-settings"), staleTime: 60_000 });
  const value = (RULES.some((item) => item.value === query.data?.coding_rules) ? query.data?.coding_rules : "off") as Rules;
  const save = async (next: Rules) => {
    if (await run(() => apiJson("/api/ui-settings", { method: "PUT", json: { coding_rules: next } }), "Saved")) await queryClient.invalidateQueries({ queryKey: ["ui-settings"] });
  };
  return (
    <PaneCard title="Coding rules">
      <PaneQuery query={query}>
        <Row label="Keep changes small" description={`${RULES_NOTE[value]} Applies to coding tasks only.`}>
          <Select aria-label="Coding rules" className={PANE_SELECT} value={value} options={[...RULES]} onValueChange={(next) => next !== value && !busy && void save(next as Rules)} />
        </Row>
        <PaneNote>Rules text from Ponytail (MIT License).</PaneNote>
      </PaneQuery>
    </PaneCard>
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
    <PaneBlock>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={TONE[row.status]}>{STATUS_LABEL[row.status]}</Badge>
        {row.merged_into ? <Badge tone="good">{`Merged into ${row.merged_into}`}</Badge> : null}
        <span className="min-w-0 flex-1 basis-56 break-words font-medium">{row.title || "Coding task"}</span>
        {row.status === "running" ? (
          <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => agentRunsApi.stop(row.id), "Agent stopped")) && (await refresh())}>
            Stop
          </Button>
        ) : null}
        {row.worktree_exists ? (
          <Button size={24} variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide changes" : "Review changes"}
          </Button>
        ) : null}
        {row.worktree_exists && row.status !== "running" ? (
          <Button
            size={24}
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
      <p className="mt-1 flex items-center gap-1.5 text-footnote text-muted-foreground">
        <BrandLogo name={row.agent === "claude" ? "claude-code" : row.agent} size="sm" />
        {`${row.agent === "claude" ? "Claude Code" : row.agent} · ${row.branch} · ${formatWhen(row.created_at, { time: true })}${money(row.cost_usd)}`}
        {row.worktree_exists ? "" : " · worktree removed"}
      </p>
      {row.summary || row.error ? <p className={`mt-1 line-clamp-3 whitespace-pre-wrap break-words text-callout ${row.error ? "text-destructive-text" : "text-muted-foreground"}`}>{row.error ?? row.summary}</p> : null}
      {open ? (
        <div className="mt-2">
          {diff.isPending ? <Spinner label="Loading changes…" className="text-callout" /> : null}
          {diff.isError ? <p role="alert" className="text-body text-destructive-text">The changes could not be read.</p> : null}
          {result ? (
            <>
              <p className="mb-1 text-footnote text-muted-foreground">{result.files.length === 1 ? "1 file changed" : `${result.files.length} files changed`}{result.truncated ? " (patch shortened)" : ""}</p>
              {result.patch ? <ChatDiffView diff={result.patch} /> : <p className="text-body text-muted-foreground">No changes yet.</p>}
              {result.blocked.length > 0 ? (
                <p role="status" className="mt-2 text-body text-warning-text">{`These files can never be merged automatically: ${result.blocked.join(", ")}. Apply the rest by hand.`}</p>
              ) : result.mergeable ? (
                <p className="mt-2 text-footnote text-muted-foreground">To merge, ask Works. You will see a card with this diff and nothing changes until you approve it.</p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </PaneBlock>
  );
}

function RunsCard() {
  const query = useQuery({
    queryKey: ["agent-runs"],
    queryFn: () => agentRunsApi.list(50),
    refetchInterval: (q) => (q.state.data?.some((item) => item.status === "running") ? 3000 : 15000),
  });
  return (
    <PaneCard title="Runs">
      <PaneNote>Tasks handed to a coding agent, newest first. A running task can be stopped here or from Tasks &gt; Activity.</PaneNote>
      <PaneQuery query={query}>
        {query.data && query.data.length > 0 ? (
          query.data.map((item) => <RunRow key={item.id} run={item} />)
        ) : (
          <PaneBlock>
            <EmptyState icon={Bot}>No coding agent runs yet.</EmptyState>
          </PaneBlock>
        )}
      </PaneQuery>
    </PaneCard>
  );
}

export function ExternalAgentsSection() {
  return (
    <div className="flex flex-col gap-3">
      <AgentsCard />
      <CodingRulesCard />
      <RunsCard />
    </div>
  );
}
