import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Workflow as WorkflowIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge, FormRow, PaneCard, PaneHeading, Row, pageInput, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { confirmAction } from "@/lib/confirm";
import { WorkflowStepsEditor } from "@/components/tasks/workflow-steps-editor";
import { fromDrafts, newDraft, toDrafts, validateDrafts, type StepDraft } from "@/lib/workflow-steps";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { LIST_TOOLBAR_MIN, matchText } from "@/lib/list-filter";
import { workflowsApi, type Workflow, type WorkflowRun, type WorkflowRunStatus } from "@/lib/workflows-api";
import { formatWhen } from "@/lib/format-when";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";

const STATUS_LABEL: Record<WorkflowRunStatus, string> = { running: "Running", waiting: "Waiting for you", paused: "Paused", completed: "Finished", failed: "Failed", cancelled: "Cancelled" };
const STATUS_TONE: Record<WorkflowRunStatus, "good" | "warn" | "bad" | "neutral"> = { running: "warn", waiting: "warn", paused: "warn", completed: "good", failed: "bad", cancelled: "neutral" };
const STEP_MARK: Record<string, string> = { completed: "Done", approved: "Approved", running: "Running", waiting: "Waiting", rejected: "Rejected", failed: "Failed", needs_approval: "Needs your answer" };
const PAUSE_REASON: Record<string, string> = {
  backend_restarted: "Works was restarted while this was running. Resume to continue from the step that was cut off.",
  interrupted: "Works was closed while this was running. Resume to continue from the step that was cut off.",
  needs_approval: "A step is waiting for your answer in its conversation. Answer it there, then resume.",
};

export function RunCard({ run }: { run: WorkflowRun }) {
  const queryClient = useQueryClient();
  const { busy, run: act } = useAction({ quiet: true });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["workflow-runs"] });
  const waitingStep = run.status === "waiting" ? run.results[run.current_step] : undefined;

  return (
    <>
      <Row
        label={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{run.name}</span>
            <Badge tone={STATUS_TONE[run.status]}>{STATUS_LABEL[run.status]}</Badge>
          </span>
        }
        description={formatWhen(run.created_at, { time: true })}
      >
        {run.conversation_id ? (
          <Link to="/chat" search={{ c: run.conversation_id }} className="text-footnote text-accent-link underline-offset-2 hover:underline">
            Open conversation
          </Link>
        ) : null}
        {run.status === "waiting" ? (
          <>
            <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await act(() => workflowsApi.approve(run.id), "Approved")) && (await refresh())}>
              Approve
            </Button>
            <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await act(() => workflowsApi.reject(run.id), "Rejected")) && (await refresh())}>
              Reject
            </Button>
          </>
        ) : null}
        {run.status === "paused" ? (
          <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await act(() => workflowsApi.resume(run.id), "Resumed")) && (await refresh())}>
            Resume
          </Button>
        ) : null}
        {["running", "waiting", "paused"].includes(run.status) ? (
          <Button
            size={28}
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              if ((await confirmAction("The workflow stops here. Steps already done are kept.", { title: `Cancel ${run.name}?`, confirmLabel: "Cancel workflow", destructive: true })) && (await act(() => workflowsApi.cancel(run.id), "Cancelled"))) await refresh();
            }}
          >
            Cancel
          </Button>
        ) : null}
      </Row>
      <PaneBlock className="py-2.5">
        <ol className="space-y-1 text-callout">
          {run.steps.map((step, index) => {
            const result = run.results[index];
            return (
              <li key={step.id} className="flex flex-wrap gap-2">
                <span className="font-mono text-footnote text-muted-foreground">{index + 1}.</span>
                <span>{step.id}</span>
                <span className="text-footnote text-muted-foreground">{step.type === "approval" ? "approval" : "agent"}</span>
                {result?.status ? <span className="text-footnote text-muted-foreground">· {STEP_MARK[result.status] ?? result.status}</span> : null}
              </li>
            );
          })}
        </ol>
        {waitingStep?.message ? <p className="mt-2 rounded-md bg-surface-2 p-2 text-callout">{waitingStep.message}</p> : null}
        {run.status === "paused" && run.error ? <p className="mt-2 text-callout text-muted-foreground">{PAUSE_REASON[run.error] ?? run.error}</p> : null}
        {run.status === "failed" && run.error ? <p className="mt-2 text-callout text-destructive-text">{run.error}</p> : null}
      </PaneBlock>
    </>
  );
}

export function WorkflowEditor({ workflow, onDone }: { workflow: Workflow | null; onDone: () => void }) {
  const uid = useId();
  const { busy, run } = useAction({ quiet: true });
  const [name, setName] = useState(workflow?.name ?? "");
  const [steps, setSteps] = useState<StepDraft[]>(() => (workflow ? toDrafts(workflow.steps) : [newDraft([])]));
  const [parseError, setParseError] = useState<string | null>(null);

  const draft = JSON.stringify([name, steps]);
  const [saved] = useState(draft);
  useUnsavedPrompt(draft !== saved);

  const submit = async () => {
    const problem = validateDrafts(steps);
    setParseError(problem);
    if (problem) return;
    const payload = fromDrafts(steps);
    const saved = await run(() => (workflow ? workflowsApi.update(workflow.id, { name: name.trim(), steps: payload }) : workflowsApi.create(name.trim(), payload)), workflow ? "Workflow saved" : "Workflow created");
    if (saved) onDone();
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <FormRow label="Name" htmlFor={`${uid}-name`}>
        <input id={`${uid}-name`} className={pageInput} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
      </FormRow>
      <PaneNote>Each step is an instruction for Works or a question for you. Order by drag, or focus the handle and press Space, then the arrow keys. Use {"{{input}}"} and {"{{steps.<id>.output}}"} to pass data on.</PaneNote>
      <WorkflowStepsEditor steps={steps} onChange={setSteps} />
      {parseError ? (
        <PaneNote role="alert" className="text-destructive-text">
          {parseError}
        </PaneNote>
      ) : null}
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        <Button type="button" size={28} variant="secondary" onClick={onDone}>
          Close
        </Button>
        <Button variant="secondary" type="submit" size={28} disabled={busy || !name.trim()}>
          {workflow ? "Save workflow" : "Create workflow"}
        </Button>
      </PaneBlock>
    </form>
  );
}

export function WorkflowsTab() {
  const queryClient = useQueryClient();
  const workflows = useQuery({ queryKey: ["workflows"], queryFn: workflowsApi.list });
  const runs = useQuery({
    queryKey: ["workflow-runs"],
    queryFn: workflowsApi.runs,
    refetchInterval: (state) => (state.state.data?.some((run) => run.status === "running") ? 3000 : false),
  });
  const { busy, run } = useAction({ quiet: true });
  const [editing, setEditing] = useState<Workflow | "new" | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [runSearch, setRunSearch] = useState("");
  const [runStatus, setRunStatus] = useState("all");
  const allWorkflows = workflows.data?.workflows ?? [];
  const wfNeedle = search.trim().toLowerCase();
  const shownWorkflows = allWorkflows.filter((workflow) => matchText(wfNeedle, workflow.name));
  const allRuns = runs.data ?? [];
  const runNeedle = runSearch.trim().toLowerCase();
  const shownRuns = allRuns.filter((item) => (runStatus === "all" || item.status === runStatus) && matchText(runNeedle, item.name));
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["workflows"] });
    await queryClient.invalidateQueries({ queryKey: ["workflow-runs"] });
  };

  return (
    <div>
      <PaneHeading note="Steps Works follows in order; a step can wait for your approval. Progress is saved after every step, so you can resume after a restart.">Workflows</PaneHeading>
      <PaneCard>
        <PaneQuery query={workflows}>
          {editing ? (
            <WorkflowEditor
              key={editing === "new" ? "new" : editing.id}
              workflow={editing === "new" ? null : editing}
              onDone={() => {
                setEditing(null);
                void refresh();
              }}
            />
          ) : (
            <>
              {allWorkflows.length > LIST_TOOLBAR_MIN || wfNeedle !== "" ? (
                <PaneBlock>
                  <ListToolbar query={search} onQueryChange={setSearch} searchLabel="Search workflows" placeholder="Search workflows…" count={`${shownWorkflows.length} of ${allWorkflows.length}`} />
                </PaneBlock>
              ) : null}
              {shownWorkflows.length > 0 ? (
                shownWorkflows.map((workflow) => (
                  <Row key={workflow.id} label={<span className="font-semibold">{workflow.name}</span>} description={`${workflow.steps.length} steps`}>
                    <input
                      aria-label={`Input for ${workflow.name}`}
                      className={`${pageInput} w-44`}
                      placeholder="Input (optional)"
                      value={inputs[workflow.id] ?? ""}
                      maxLength={2000}
                      onChange={(event) => setInputs({ ...inputs, [workflow.id]: event.target.value })}
                    />
                    <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => workflowsApi.start(workflow.id, inputs[workflow.id] ?? ""), "Workflow started")) && (await refresh())}>
                      Run
                    </Button>
                    <Button size={28} variant="secondary" disabled={busy} onClick={() => setEditing(workflow)}>
                      Edit
                    </Button>
                    <Button
                      size={28}
                      variant="secondary"
                      disabled={busy}
                      onClick={async () => {
                        if ((await confirmAction("Runs that already started keep going with their own copy.", { title: `Delete ${workflow.name}?`, confirmLabel: "Delete", destructive: true })) && (await run(() => workflowsApi.remove(workflow.id), "Workflow deleted"))) await refresh();
                      }}
                    >
                      Delete
                    </Button>
                  </Row>
                ))
              ) : (
                <PaneBlock>
                  <EmptyState icon={WorkflowIcon}>{allWorkflows.length === 0 ? "No workflows yet." : "No results"}</EmptyState>
                </PaneBlock>
              )}
              <PaneBlock className="flex justify-end">
                <Button size={28} variant="primary" onClick={() => setEditing("new")}>
                  New workflow
                </Button>
              </PaneBlock>
            </>
          )}
        </PaneQuery>
      </PaneCard>
      <PaneHeading>Runs</PaneHeading>
      <PaneCard>
        <PaneQuery query={runs}>
          {allRuns.length > LIST_TOOLBAR_MIN || runNeedle !== "" || runStatus !== "all" ? (
            <PaneBlock>
              <ListToolbar
                query={runSearch}
                onQueryChange={setRunSearch}
                searchLabel="Search runs"
                placeholder="Search runs…"
                filter={{ label: "Status", groups: [{ label: "Status", value: runStatus, all: "all", onChange: setRunStatus, options: [{ value: "all", label: "All" }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))] }] }}
                count={`${shownRuns.length} of ${allRuns.length}`}
              />
            </PaneBlock>
          ) : null}
          {shownRuns.length > 0 ? (
            shownRuns.map((item) => <RunCard key={item.id} run={item} />)
          ) : (
            <PaneBlock>
              <EmptyState icon={WorkflowIcon}>{allRuns.length === 0 ? "Nothing has run yet." : "No results"}</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
    </div>
  );
}
