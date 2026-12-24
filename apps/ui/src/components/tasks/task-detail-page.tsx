import { useState, type ReactNode, type Ref } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AppToolbar } from "@/components/app-toolbar";
import { IconButton } from "@/components/icon-button";
import { Badge, PaneCard, Row, pageInput, useAction } from "@/components/kit";
import { PageShell } from "@/components/page-shell";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { JobForm, RunsList } from "@/components/tasks/jobs-tab";
import { ReminderForm } from "@/components/tasks/reminders-tab";
import type { TaskSection } from "@/components/tasks/tasks-list";
import { RunCard, WorkflowEditor } from "@/components/tasks/workflows-tab";
import { Trail } from "@/components/trail";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { confirmAction } from "@/lib/confirm";
import { remindersApi, type Reminder } from "@/lib/reminders-api";
import { scheduleApi, type ScheduleJob } from "@/lib/tasks-api";
import { workflowsApi, type Workflow } from "@/lib/workflows-api";

const short = (text: string) => (text.length > 36 ? `${text.slice(0, 36)}…` : text);

/** Halaman anak Tasks: satu jejak di header (N-2) dengan tombol kembali di layar sempit (N-8). */
export function TasksShell({ title, scroll, children }: { title: string; scroll?: { scrollRef: Ref<HTMLDivElement>; onScroll: (top: number) => void }; children: ReactNode }) {
  const navigate = useNavigate();
  const home = () => void navigate({ to: "/tasks" });
  return (
    <>
      <AppToolbar
        title={title}
        trail={
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-callout">
            <IconButton label="Back to Tasks" size={28} className="md:hidden" onClick={home}>
              <ArrowLeft aria-hidden="true" />
            </IconButton>
            <Trail crumbs={[{ label: "Tasks", onClick: home }, { label: title }]} />
          </nav>
        }
      />
      <PageShell {...scroll}>
        <h1 className="sr-only">{title}</h1>
        {/* Tanpa bungkus ini h1 tersembunyi ikut dihitung saudara: kartu pertama mendapat jarak antar kelompok. */}
        <div>{children}</div>
      </PageShell>
    </>
  );
}

/** Simpan, Cancel, dan Delete adalah keputusan sadar: tidak perlu peringatan "belum disimpan". */
function useDone(queryKey: string, section: TaskSection) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return () => {
    // Pergi dulu: setelah daftar dimuat ulang, halaman ini bisa tidak punya butir lagi.
    void navigate({ to: "/tasks", search: { section }, ignoreBlocker: true });
    void queryClient.invalidateQueries({ queryKey: [queryKey] });
  };
}

function DeleteCard({ noun, description, confirm, remove, onDone }: { noun: string; description: string; confirm: string; remove: () => Promise<unknown>; onDone: () => void }) {
  const { busy, run } = useAction({ quiet: true });
  return (
    <PaneCard title="Delete">
      <Row label={`Delete this ${noun}`} description={description}>
        <Button
          size={28}
          variant="destructive"
          disabled={busy}
          onClick={async () => {
            if ((await confirmAction(confirm, { title: `Delete ${noun}?`, confirmLabel: "Delete", destructive: true })) && (await run(remove, "Deleted"))) onDone();
          }}
        >
          Delete {noun}
        </Button>
      </Row>
    </PaneCard>
  );
}

/** Butir yang diminta dari daftarnya: memuat, gagal, hilang, atau isi halaman. `id` "new" = formulir tambah. */
function Item<T extends { id: string }>({ title, newTitle, id, name, query, items, noun, add, show }: { title: string; newTitle: string; id: string; name: (item: T) => string; query: { isPending: boolean; isError: boolean; error: unknown }; items: T[] | undefined; noun: string; add: () => ReactNode; show: (item: T) => ReactNode }) {
  const navigate = useNavigate();
  const item = items?.find((entry) => entry.id === id);
  const isNew = id === "new";
  return (
    <TasksShell title={isNew ? newTitle : item ? short(name(item)) : title}>
      {isNew ? (
        add()
      ) : item ? (
        show(item)
      ) : (
        <PaneCard>
          {query.isPending || query.isError ? (
            <PaneQuery query={query}>{null}</PaneQuery>
          ) : (
            <PaneBlock className="flex flex-wrap items-center justify-between gap-2">
              <span>This {noun} no longer exists.</span>
              <Button size={28} variant="secondary" onClick={() => void navigate({ to: "/tasks" })}>
                Back to Tasks
              </Button>
            </PaneBlock>
          )}
        </PaneCard>
      )}
    </TasksShell>
  );
}

function JobStatus({ job }: { job: ScheduleJob }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["jobs"] });
  return (
    <PaneCard>
      <Row label="Run this task now" description="It runs once, with the saved settings.">
        <Button
          size={28}
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if (!(await run(() => scheduleApi.runNow(job.id), "Started"))) return;
            await queryClient.invalidateQueries({ queryKey: ["job-runs", job.id] });
            await refresh();
          }}
        >
          Run now
        </Button>
      </Row>
      <Row label="Active" description="Turn off to pause this task.">
        {job.status === "done" ? (
          <Badge>Done</Badge>
        ) : (
          <Switch aria-label="Active" checked={job.status === "active"} pending={busy} onCheckedChange={async (on) => (await run(() => (on ? scheduleApi.resume(job.id) : scheduleApi.pause(job.id)), on ? "Resumed" : "Paused")) && (await refresh())} />
        )}
      </Row>
    </PaneCard>
  );
}

function JobPage({ id }: { id: string }) {
  const query = useQuery({ queryKey: ["jobs"], queryFn: scheduleApi.list, refetchInterval: 10_000 });
  const done = useDone("jobs", "scheduled");
  return (
    <Item
      id={id}
      title="Scheduled task"
      newTitle="New scheduled task"
      noun="scheduled task"
      query={query}
      items={query.data}
      name={(job) => job.name}
      add={() => <JobForm onDone={done} />}
      show={(job) => (
        <>
          <JobStatus job={job} />
          <JobForm initial={job} onDone={done} />
          <PaneCard title="Recent runs">
            <RunsList job={job} />
          </PaneCard>
          <DeleteCard noun="task" description="Its run history is deleted too." confirm={`"${job.name}" and its history are deleted.`} remove={() => scheduleApi.remove(job.id)} onDone={done} />
        </>
      )}
    />
  );
}

function ReminderDone({ reminder }: { reminder: Reminder }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  return (
    <PaneCard>
      <Row label="Done" description="Mark it when you have finished.">
        <Switch aria-label="Done" checked={reminder.is_completed} pending={busy} onCheckedChange={async (on) => (await run(() => remindersApi.complete(reminder.id, on))) && (await queryClient.invalidateQueries({ queryKey: ["reminders"] }))} />
      </Row>
    </PaneCard>
  );
}

function ReminderPage({ id }: { id: string }) {
  const query = useQuery({ queryKey: ["reminders"], queryFn: () => remindersApi.list("all") });
  const done = useDone("reminders", "reminders");
  return (
    <Item
      id={id}
      title="Reminder"
      newTitle="New reminder"
      noun="reminder"
      query={query}
      items={query.data}
      name={(reminder) => reminder.title}
      add={() => (
        <PaneCard title="New reminder">
          <ReminderForm onDone={done} onCancel={done} />
        </PaneCard>
      )}
      show={(reminder) => (
        <>
          <ReminderDone reminder={reminder} />
          <PaneCard title="Reminder">
            <ReminderForm initial={reminder} onDone={done} onCancel={done} />
          </PaneCard>
          <DeleteCard noun="reminder" description="Works will not remind you about it." confirm={`"${reminder.title}" is deleted.`} remove={() => remindersApi.remove(reminder.id)} onDone={done} />
        </>
      )}
    />
  );
}

function WorkflowDetail({ workflow, onDone }: { workflow: Workflow; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const [input, setInput] = useState("");
  const runs = useQuery({ queryKey: ["workflow-runs"], queryFn: workflowsApi.runs, refetchInterval: (state) => (state.state.data?.some((item) => item.status === "running") ? 3000 : false) });
  const own = (runs.data ?? []).filter((item) => item.workflow_id === workflow.id);
  return (
    <>
      <PaneCard>
        <Row label="Run this workflow" description="It runs the saved steps.">
          <input aria-label={`Input for ${workflow.name}`} className={`${pageInput} w-44`} placeholder="Input (optional)" value={input} maxLength={2000} onChange={(event) => setInput(event.target.value)} />
          <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => workflowsApi.start(workflow.id, input), "Workflow started")) && (await queryClient.invalidateQueries({ queryKey: ["workflow-runs"] }))}>
            Run
          </Button>
        </Row>
      </PaneCard>
      <PaneCard title="Steps">
        <WorkflowEditor workflow={workflow} onDone={onDone} />
      </PaneCard>
      <PaneCard title="Recent runs">
        <PaneQuery query={runs}>
          {own.length > 0 ? (
            own.map((item) => <RunCard key={item.id} run={item} />)
          ) : (
            <PaneBlock>
              <span className="text-muted-foreground">No runs yet.</span>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
      <DeleteCard noun="workflow" description="Past runs stay in Activity." confirm="Runs that already started keep going with their own copy." remove={() => workflowsApi.remove(workflow.id)} onDone={onDone} />
    </>
  );
}

function WorkflowPage({ id }: { id: string }) {
  const query = useQuery({ queryKey: ["workflows"], queryFn: workflowsApi.list });
  const done = useDone("workflows", "workflows");
  return (
    <Item
      id={id}
      title="Workflow"
      newTitle="New workflow"
      noun="workflow"
      query={query}
      items={query.data?.workflows}
      name={(workflow) => workflow.name}
      add={() => (
        <PaneCard title="New workflow">
          <WorkflowEditor workflow={null} onDone={done} />
        </PaneCard>
      )}
      show={(workflow) => <WorkflowDetail workflow={workflow} onDone={done} />}
    />
  );
}

export function TaskDetailPage({ kind, id }: { kind: string; id: string }) {
  if (kind === "job") return <JobPage id={id} />;
  if (kind === "reminder") return <ReminderPage id={id} />;
  return <WorkflowPage id={id} />;
}
