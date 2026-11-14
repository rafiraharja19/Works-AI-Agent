import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Workflow as WorkflowIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge, FormRow, PaneCard, PaneHeading, Row, pageInput, pageTextarea, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { confirmAction } from "@/lib/confirm";
import { EXAMPLE_STEPS, workflowsApi, type Workflow, type WorkflowRun, type WorkflowRunStatus } from "@/lib/workflows-api";

const STATUS_LABEL: Record<WorkflowRunStatus, string> = { running: "Running", waiting: "Waiting for you", paused: "Paused", completed: "Finished", failed: "Failed", cancelled: "Cancelled" };
const STATUS_TONE: Record<WorkflowRunStatus, "good" | "warn" | "bad" | "neutral"> = { running: "warn", waiting: "warn", paused: "warn", completed: "good", failed: "bad", cancelled: "neutral" };
const STEP_MARK: Record<string, string> = { completed: "Done", approved: "Approved", running: "Running", waiting: "Waiting", rejected: "Rejected", failed: "Failed", needs_approval: "Needs your answer" };
const PAUSE_REASON: Record<string, string> = {
  backend_restarted: "Works was restarted while this was running. Resume to continue from the step that was cut off.",
  interrupted: "Works was closed while this was running. Resume to continue from the step that was cut off.",
  needs_approval: "A step is waiting for your answer in its conversation. Answer it there, then resume.",
};

function RunCard({ run }: { run: WorkflowRun }) {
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
        description={new Date(run.created_at).toLocaleString()}
      >
        {run.conversation_id ? (
          <Link to="/chat" search={{ c: run.conversation_id }} className="text-footnote text-accent-link underline-offset-2 hover:underline">
            Open conversation
          </Link>
        ) : null}
        {run.status === "waiting" ? (
          <>
            <Button size="page" variant="secondary" disabled={busy} onClick={async () => (await act(() => workflowsApi.approve(run.id), "Approved")) && (await refresh())}>
              Approve
            </Button>
            <Button size="page" variant="secondary" disabled={busy} onClick={async () => (await act(() => workflowsApi.reject(run.id), "Rejected")) && (await refresh())}>
              Reject
            </Button>
          </>
        ) : null}
        {run.status === "paused" ? (
          <Button size="page" variant="secondary" disabled={busy} onClick={async () => (await act(() => workflowsApi.resume(run.id), "Resumed")) && (await refresh())}>
            Resume
          </Button>
        ) : null}
        {["running", "waiting", "paused"].includes(run.status) ? (
          <Button
            size="page"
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

function Editor({ workflow, onDone }: { workflow: Workflow | null; onDone: () => void }) {
  const uid = useId();
  const { busy, run } = useAction({ quiet: true });
  const [name, setName] = useState(workflow?.name ?? "");
  const [text, setText] = useState(workflow ? JSON.stringify(workflow.steps, null, 2) : EXAMPLE_STEPS);
  const [parseError, setParseError] = useState<string | null>(null);

  const submit = async () => {
    let steps: unknown;
    try {
      steps = JSON.parse(text);
    } catch {
      setParseError("The steps are not valid JSON.");
      return;
    }
    setParseError(null);
    const saved = await run(() => (workflow ? workflowsApi.update(workflow.id, { name: name.trim(), steps }) : workflowsApi.create(name.trim(), steps)), workflow ? "Workflow saved" : "Workflow created");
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
      <FormRow label="Steps (JSON)" htmlFor={`${uid}-steps`} description='Each step has an id and a type: "agent" with an instruction, or "approval" with a message. Use {{input}} and {{steps.<id>.output}} to pass data on.'>
        <textarea id={`${uid}-steps`} className={`${pageTextarea} font-mono text-footnote`} rows={12} spellCheck={false} value={text} onChange={(event) => setText(event.target.value)} />
      </FormRow>
      {parseError ? (
        <PaneNote role="alert" className="text-destructive-text">
          {parseError}
        </PaneNote>
      ) : null}
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        <Button type="button" size="page" variant="secondary" onClick={onDone}>
          Close
        </Button>
        <Button type="submit" size="page" disabled={busy || !name.trim()}>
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
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["workflows"] });
    await queryClient.invalidateQueries({ queryKey: ["workflow-runs"] });
  };

  return (
    <div>
      <PaneHeading>
        Workflows <span className="font-normal">· Steps the agent follows in order; a step can wait for your approval. Progress is saved after every step, so you can resume after a restart.</span>
      </PaneHeading>
      <PaneCard>
        <PaneQuery query={workflows}>
          {editing ? (
            <Editor
              key={editing === "new" ? "new" : editing.id}
              workflow={editing === "new" ? null : editing}
              onDone={() => {
                setEditing(null);
                void refresh();
              }}
            />
          ) : (
            <>
              {workflows.data && workflows.data.workflows.length > 0 ? (
                workflows.data.workflows.map((workflow) => (
                  <Row key={workflow.id} label={<span className="font-semibold">{workflow.name}</span>} description={`${workflow.steps.length} steps`}>
                    <input
                      aria-label={`Input for ${workflow.name}`}
                      className={`${pageInput} w-44`}
                      placeholder="Input (optional)"
                      value={inputs[workflow.id] ?? ""}
                      maxLength={2000}
                      onChange={(event) => setInputs({ ...inputs, [workflow.id]: event.target.value })}
                    />
                    <Button size="page" variant="secondary" disabled={busy} onClick={async () => (await run(() => workflowsApi.start(workflow.id, inputs[workflow.id] ?? ""), "Workflow started")) && (await refresh())}>
                      Run
                    </Button>
                    <Button size="page" variant="secondary" disabled={busy} onClick={() => setEditing(workflow)}>
                      Edit
                    </Button>
                    <Button
                      size="page"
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
                  <EmptyState icon={WorkflowIcon}>No workflows yet.</EmptyState>
                </PaneBlock>
              )}
              <PaneBlock className="flex justify-end">
                <Button size="page" variant="secondary" onClick={() => setEditing("new")}>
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
          {runs.data && runs.data.length > 0 ? (
            runs.data.map((item) => <RunCard key={item.id} run={item} />)
          ) : (
            <PaneBlock>
              <EmptyState icon={WorkflowIcon}>Nothing has run yet.</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
    </div>
  );
}
