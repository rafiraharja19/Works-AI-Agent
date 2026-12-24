import { useEffect, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { AppToolbar } from "@/components/app-toolbar";
import { Badge, Checkbox, PaneCard, Row, useAction } from "@/components/kit";
import { PageShell } from "@/components/page-shell";
import { useDeveloperMode } from "@/components/settings/diagnostics-section";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { ActivityRow } from "@/components/tasks/activity-tab";
import { STATUS } from "@/components/tasks/jobs-tab";
import { useListView } from "@/components/tasks/list-view";
import { PRIORITY_TONE, RECURRENCE_LABEL } from "@/components/tasks/reminders-tab";
import { Trail } from "@/components/trail";
import { Button } from "@/components/ui/button";
import { formatWhen } from "@/lib/format-when";
import { remindersApi } from "@/lib/reminders-api";
import { activityApi, describeSchedule, scheduleApi } from "@/lib/tasks-api";
import { workflowsApi } from "@/lib/workflows-api";

const LIMIT = 5;
export const TASK_SECTIONS = ["scheduled", "reminders", "workflows"] as const;
export type TaskSection = (typeof TASK_SECTIONS)[number];

type Load = { isPending: boolean; isError: boolean; error: unknown };

/** Satu bagian daftar: 5 baris, "Show all N", lalu baris "New ...". */
function Section<T>({ id, title, note, query, items, empty, render, add, open, toggle }: { id: string; title: string; note: string; query: Load; items: T[]; empty: string; render: (item: T) => ReactNode; add: { label: string; go: () => void }; open: boolean; toggle: () => void }) {
  return (
    <PaneCard id={`tasks-${id}`} title={title} note={note}>
      <PaneQuery query={items.length > 0 ? { isPending: false, isError: false, error: null } : query}>
        {(open ? items : items.slice(0, LIMIT)).map(render)}
        {items.length === 0 ? <PaneBlock className="text-callout text-muted-foreground">{empty}</PaneBlock> : null}
        {items.length > LIMIT ? (
          <PaneBlock className="flex justify-end py-1.5">
            <Button size={24} variant="plain" aria-expanded={open} onClick={toggle}>
              {open ? "Show less" : `Show all ${items.length}`}
            </Button>
          </PaneBlock>
        ) : null}
      </PaneQuery>
      <Row label={add.label} icon={<Plus aria-hidden="true" className="size-4 text-muted-foreground" />} onClick={add.go} />
    </PaneCard>
  );
}

/** Halaman Tasks tanpa tab; `section` untuk tautan `?section=` (juga alamat `?tab=` lama). */
export function TasksList({ section }: { section?: TaskSection }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const devMode = useDeveloperMode();
  const { busy, run } = useAction({ quiet: true });
  const jobs = useQuery({ queryKey: ["jobs"], queryFn: scheduleApi.list, refetchInterval: 10_000 });
  const reminders = useQuery({ queryKey: ["reminders"], queryFn: () => remindersApi.list("all") });
  const workflows = useQuery({ queryKey: ["workflows"], queryFn: workflowsApi.list });
  const activity = useQuery({
    queryKey: ["activity"],
    queryFn: () => activityApi.list(100),
    refetchInterval: (q) => (q.state.data?.items.some((item) => item.status === "running" || item.status === "waiting") ? 2000 : 8000),
  });
  const ready = ![jobs, reminders, workflows, activity].some((query) => query.isPending);
  const { view, set, scroll } = useListView("tasks", { open: [] as string[] }, ready);

  // Setelah pemulihan gulir (efek layout), tautan ke satu bagian yang menang.
  useEffect(() => {
    if (ready && section) document.getElementById(`tasks-${section}`)?.scrollIntoView({ block: "start" });
  }, [ready, section]);

  const fold = (id: string) => ({ open: view.open.includes(id), toggle: () => set({ open: view.open.includes(id) ? view.open.filter((other) => other !== id) : [...view.open, id] }) });
  const show = (kind: "job" | "reminder" | "workflow", id: string) => () => void navigate({ to: "/tasks/$kind/$id", params: { kind, id } });
  const allReminders = reminders.data ?? [];
  const feed = activity.data?.items ?? [];

  return (
    <>
      <AppToolbar
        title="Tasks"
        trail={
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-callout">
            <Trail crumbs={[{ label: "Tasks" }]} />
          </nav>
        }
      />
      <PageShell {...scroll}>
        <div className="flex flex-col gap-1">
          <h1 className="text-settings-title font-semibold text-foreground">Tasks</h1>
          <p className="text-settings-page-desc text-muted-foreground">Work that runs on its own, and what Works has done.</p>
        </div>
        <div className="mt-9 flex flex-col gap-6">
          <Section
            id="scheduled"
            title="Scheduled"
            note="Runs while the app is open."
            query={jobs}
            items={jobs.data ?? []}
            empty="No scheduled tasks yet."
            add={{ label: "New scheduled task", go: show("job", "new") }}
            {...fold("scheduled")}
            render={(job) => (
              <Row
                key={job.id}
                label={<span className="break-words">{job.name}</span>}
                description={`${describeSchedule(job.schedule_kind, job.schedule_spec)}${job.next_run_at && job.status === "active" ? ` · Next: ${formatWhen(job.next_run_at, { time: true })}` : ""}`}
                onClick={show("job", job.id)}
              >
                {job.status === "active" ? null : <Badge tone={STATUS[job.status].tone}>{STATUS[job.status].label}</Badge>}
              </Row>
            )}
          />
          <Section
            id="reminders"
            title="Reminders"
            note="Works tells you at the time you pick."
            query={reminders}
            // Yang belum selesai lebih dulu; yang selesai tetap ada supaya centangnya bisa dibatalkan.
            items={[...allReminders.filter((item) => !item.is_completed), ...allReminders.filter((item) => item.is_completed)]}
            empty="No reminders yet."
            add={{ label: "New reminder", go: show("reminder", "new") }}
            {...fold("reminders")}
            render={(item) => (
              <Row
                key={item.id}
                lead={
                  <Checkbox
                    aria-label={`Mark "${item.title}" as ${item.is_completed ? "not done" : "done"}`}
                    checked={item.is_completed}
                    disabled={busy}
                    onChange={async () => (await run(() => remindersApi.complete(item.id, !item.is_completed))) && (await queryClient.invalidateQueries({ queryKey: ["reminders"] }))}
                  />
                }
                label={<span className={item.is_completed ? "break-words text-muted-foreground line-through" : "break-words"}>{item.title}</span>}
                description={item.due_at ? `Due ${formatWhen(item.due_at, { time: true })}` : "No due date"}
                onClick={show("reminder", item.id)}
              >
                {item.priority === "high" ? <Badge tone={PRIORITY_TONE.high}>High priority</Badge> : null}
                {item.recurrence !== "none" ? <Badge>{RECURRENCE_LABEL[item.recurrence]}</Badge> : null}
              </Row>
            )}
          />
          <Section
            id="workflows"
            title="Workflows"
            note="Saved steps you can run again."
            query={workflows}
            items={workflows.data?.workflows ?? []}
            empty="No workflows yet."
            add={{ label: "New workflow", go: show("workflow", "new") }}
            {...fold("workflows")}
            render={(workflow) => <Row key={workflow.id} label={<span className="break-words">{workflow.name}</span>} description={workflow.steps.length === 1 ? "1 step" : `${workflow.steps.length} steps`} onClick={show("workflow", workflow.id)} />}
          />
          <PaneCard title="Activity" note="Anything waiting for you comes first.">
            <PaneQuery query={activity}>
              {feed.slice(0, LIMIT).map((item) => (
                <ActivityRow key={`${item.source}:${item.id}`} item={item} />
              ))}
              {feed.length === 0 ? <PaneBlock className="text-callout text-muted-foreground">Nothing has run yet.</PaneBlock> : null}
            </PaneQuery>
            <Row label="See all activity" onClick={() => void navigate({ to: "/tasks/activity" })} />
          </PaneCard>
          {devMode ? (
            <PaneCard title="For developers" note="Shown only in Developer mode.">
              <Row label="Audit log" description="Every permission and action Works recorded" onClick={() => void navigate({ to: "/tasks/audit" })} />
            </PaneCard>
          ) : null}
        </div>
      </PageShell>
    </>
  );
}
