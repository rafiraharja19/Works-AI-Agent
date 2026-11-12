import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Workflow as WorkflowIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge, Card, Field, QueryState, inputClass, textareaClass, useAction } from "@/components/kit";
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
    <li className="py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{run.name}</span>
        <Badge tone={STATUS_TONE[run.status]}>{STATUS_LABEL[run.status]}</Badge>
        <span className="text-footnote text-muted-foreground">{new Date(run.created_at).toLocaleString()}</span>
        {run.conversation_id ? (
          <Link to="/chat" search={{ c: run.conversation_id }} className="ml-auto text-body text-accent-link underline-offset-2 hover:underline">
            Open conversation
          </Link>
        ) : null}
      </div>
      <ol className="mt-2 space-y-1 text-body">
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
      {waitingStep?.message ? <p className="mt-2 rounded-md bg-surface p-2 text-body">{waitingStep.message}</p> : null}
      {run.status === "paused" && run.error ? <p className="mt-2 text-body text-muted-foreground">{PAUSE_REASON[run.error] ?? run.error}</p> : null}
      {run.status === "failed" && run.error ? <p className="mt-2 text-body text-destructive-text">{run.error}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {run.status === "waiting" ? (
          <>
            <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await act(() => workflowsApi.approve(run.id), "Approved")) && (await refresh())}>
              Approve
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await act(() => workflowsApi.reject(run.id), "Rejected")) && (await refresh())}>
              Reject
            </Button>
          </>
        ) : null}
        {run.status === "paused" ? (
          <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await act(() => workflowsApi.resume(run.id), "Resumed")) && (await refresh())}>
            Resume
          </Button>
        ) : null}
        {["running", "waiting", "paused"].includes(run.status) ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              if ((await confirmAction("The workflow stops here. Steps already done are kept.", { title: `Cancel ${run.name}?`, confirmLabel: "Cancel workflow", destructive: true })) && (await act(() => workflowsApi.cancel(run.id), "Cancelled"))) await refresh();
            }}
          >
            Cancel
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function Editor({ workflow, onDone }: { workflow: Workflow | null; onDone: () => void }) {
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
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Field label="Name">
        <input className={inputClass} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
      </Field>
      <Field label="Steps (JSON)" hint='Each step has an id and a type: "agent" with an instruction, or "approval" with a message. Use {{input}} and {{steps.<id>.output}} to pass data on.'>
        <textarea className={`${textareaClass} font-mono text-footnote`} rows={12} spellCheck={false} value={text} onChange={(event) => setText(event.target.value)} />
      </Field>
      {parseError ? <p role="alert" className="text-body text-destructive-text">{parseError}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" variant="secondary" disabled={busy || !name.trim()}>
          {workflow ? "Save workflow" : "Create workflow"}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Close
        </Button>
      </div>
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
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
      <Card
        title="Workflows"
        description="A workflow is a list of steps the agent follows in order. A step can run the agent or stop and wait for your approval. Progress is saved after every step, so a restart never loses it: resume and it continues where it stopped."
      >
        <QueryState query={workflows}>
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
                <ul className="divide-y divide-border">
                  {workflows.data.workflows.map((workflow) => (
                    <li key={workflow.id} className="flex flex-wrap items-center gap-2 py-3 first:pt-0">
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="font-semibold">{workflow.name}</p>
                        <p className="text-footnote text-muted-foreground">{workflow.steps.length} steps</p>
                      </div>
                      <input
                        aria-label={`Input for ${workflow.name}`}
                        className={`${inputClass} max-w-56`}
                        placeholder="Input (optional)"
                        value={inputs[workflow.id] ?? ""}
                        maxLength={2000}
                        onChange={(event) => setInputs({ ...inputs, [workflow.id]: event.target.value })}
                      />
                      <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => workflowsApi.start(workflow.id, inputs[workflow.id] ?? ""), "Workflow started")) && (await refresh())}>
                        Run
                      </Button>
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => setEditing(workflow)}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={async () => {
                          if ((await confirmAction("Runs that already started keep going with their own copy.", { title: `Delete ${workflow.name}?`, confirmLabel: "Delete", destructive: true })) && (await run(() => workflowsApi.remove(workflow.id), "Workflow deleted"))) await refresh();
                        }}
                      >
                        Delete
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={WorkflowIcon}>No workflows yet.</EmptyState>
              )}
              <div className="mt-3">
                <Button variant="secondary" onClick={() => setEditing("new")}>
                  New workflow
                </Button>
              </div>
            </>
          )}
        </QueryState>
      </Card>
      <Card title="Runs">
        <QueryState query={runs}>
          {runs.data && runs.data.length > 0 ? (
            <ul className="divide-y divide-border">
              {runs.data.map((item) => (
                <RunCard key={item.id} run={item} />
              ))}
            </ul>
          ) : (
            <p className="text-body text-muted-foreground">Nothing has run yet.</p>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
