import { Link } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Checkbox, FormRow, PaneCard, PaneHeading, Row, pageInput, pageTextarea, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { CalendarClock, MoreHorizontal } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import {
  EMPTY_SCHEDULE,
  WEEKDAYS,
  buildScheduleSpec,
  describeSchedule,
  scheduleApi,
  scheduleFormFrom,
  type JobInput,
  type JobMode,
  type NotifyEvent,
  type ScheduleForm,
  type ScheduleJob,
  type ScheduleKind,
} from "@/lib/tasks-api";
import { confirmAction } from "@/lib/confirm";
import { JobPermissions } from "@/components/tasks/job-permissions";
import { Select } from "@/components/ui/select";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { LIST_TOOLBAR_MIN, matchText } from "@/lib/list-filter";
import { DateTimeField, TimeField } from "@/components/ui/date-time-field";
import { formatWhen } from "@/lib/format-when";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";

const KIND_LABEL: Record<ScheduleKind, string> = { once: "Once", interval: "Every N minutes", daily: "Every day", weekly: "Certain weekdays", cron: "Cron expression" };
const EVENT_LABEL: Record<NotifyEvent, string> = { completed: "Finished", failed: "Failed", needs_approval: "Needs my approval", missed: "Missed (app was off)" };
const MODE_LABEL: Record<JobMode, string> = {
  manual: "Ask me when something needs approval",
  plan: "Research and propose a plan (changes nothing)",
  auto: "Run safe actions on its own",
  full_access: "Full access: never ask",
};
const CHANNEL_LABEL: Record<string, string> = { history: "Notification list", desktop: "Desktop notification", telegram: "Telegram" };

const STATUS: Record<ScheduleJob["status"], { label: string; tone: "good" | "warn" | "neutral" }> = {
  active: { label: "Active", tone: "good" },
  paused: { label: "Paused", tone: "warn" },
  done: { label: "Done", tone: "neutral" },
};

const SMALL_NUMBER = `${pageInput} w-24 text-right`;

function SchedulePicker({ value, onChange, uid }: { value: ScheduleForm; onChange: (next: ScheduleForm) => void; uid: string }) {
  const set = <K extends keyof ScheduleForm>(key: K, next: ScheduleForm[K]) => onChange({ ...value, [key]: next });
  return (
    <>
      <Row label="Repeat">
        <Select aria-label="Repeat" className="w-56" value={value.kind} onValueChange={(next) => set("kind", next as ScheduleKind)} options={Object.entries(KIND_LABEL).map(([kind, label]) => ({ value: kind, label }))} />
      </Row>
      {value.kind === "once" ? (
        <Row label="When">
          <DateTimeField aria-label="When" value={value.at} onChange={(next) => set("at", next)} required className="w-56" />
        </Row>
      ) : null}
      {value.kind === "interval" ? (
        <Row label="Every (minutes)" htmlFor={`${uid}-every`}>
          <input id={`${uid}-every`} className={SMALL_NUMBER} value={value.everyMinutes} onChange={(e) => set("everyMinutes", e.target.value)} inputMode="numeric" />
        </Row>
      ) : null}
      {value.kind === "daily" || value.kind === "weekly" ? (
        <Row label="Time">
          <TimeField aria-label="Time" value={value.time} onChange={(next) => set("time", next)} required className="w-40" />
        </Row>
      ) : null}
      {value.kind === "weekly" ? (
        <PaneBlock>
          <fieldset>
            <legend className="mb-1 text-callout text-foreground">Days</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {WEEKDAYS.map((day, index) => (
                <Checkbox key={day} label={day.slice(0, 3)} checked={value.days.includes(index)} onChange={(checked) => set("days", checked ? [...value.days, index] : value.days.filter((d) => d !== index))} />
              ))}
            </div>
          </fieldset>
        </PaneBlock>
      ) : null}
      {value.kind === "cron" ? (
        <FormRow label="Cron expression" description="Five fields: minute hour day month weekday." htmlFor={`${uid}-cron`}>
          <input id={`${uid}-cron`} className={pageInput} value={value.cron} onChange={(e) => set("cron", e.target.value)} spellCheck={false} />
        </FormRow>
      ) : null}
    </>
  );
}

function SchedulePreview({ form }: { form: ScheduleForm }) {
  const spec = buildScheduleSpec(form);
  const key = JSON.stringify([form.kind, spec]);
  const [state, setState] = useState<{ times: string[]; error: string | null; zone: string } | null>(null);

  useEffect(() => {
    if (!spec) {
      setState(null);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      scheduleApi
        .preview(form.kind, spec)
        .then((result) => alive && setState({ times: result.next, error: null, zone: result.timezone }))
        .catch((error: unknown) => alive && setState({ times: [], error: error instanceof Error ? error.message : "Invalid schedule", zone: "" }));
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` mewakili form.kind + spec
  }, [key]);

  if (!spec) return <PaneNote>Fill in the schedule to preview the next runs.</PaneNote>;
  if (!state) return <PaneNote>Checking…</PaneNote>;
  if (state.error) return <PaneNote role="alert" className="text-destructive-text">{state.error}</PaneNote>;
  return (
    <PaneNote>
      Next runs ({state.zone}): {state.times.map((time) => formatWhen(time, { time: true })).join(" · ")}
    </PaneNote>
  );
}

export function JobForm({ initial, onDone }: { initial?: ScheduleJob; onDone: () => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const channels = useQuery({ queryKey: ["notify-channels"], queryFn: scheduleApi.channels });
  const editing = Boolean(initial);
  const [name, setName] = useState(initial?.name ?? "");
  const [instruction, setInstruction] = useState(initial?.instruction ?? "");
  const [schedule, setSchedule] = useState<ScheduleForm>(initial ? scheduleFormFrom(initial) : EMPTY_SCHEDULE);
  const [catchUp, setCatchUp] = useState<"skip" | "run_once">(initial?.catch_up ?? "run_once");
  const [mode, setMode] = useState<JobMode>(initial?.mode ?? "manual");
  const [maxSeconds, setMaxSeconds] = useState(String(initial?.max_seconds ?? 600));
  const [maxSteps, setMaxSteps] = useState(String(initial?.max_steps ?? 4));
  const [notifyChannels, setNotifyChannels] = useState<string[]>(initial?.notify.channels ?? ["history"]);
  const [notifyOn, setNotifyOn] = useState<NotifyEvent[]>(initial?.notify.on ?? ["completed", "failed", "needs_approval"]);
  const draft = JSON.stringify([name, instruction, schedule, catchUp, mode, maxSeconds, maxSteps, notifyChannels, notifyOn]);
  const [saved] = useState(draft);
  useUnsavedPrompt(draft !== saved);
  const spec = buildScheduleSpec(schedule);
  const seconds = Number.parseInt(maxSeconds, 10);
  const steps = Number.parseInt(maxSteps, 10);
  const invalid = !name.trim() || !instruction.trim() || !spec || !(seconds >= 10 && seconds <= 3600) || !(steps >= 1 && steps <= 50) || notifyChannels.length === 0;
  const toggle = <T extends string>(list: T[], item: T, on: boolean) => (on ? [...list, item] : list.filter((x) => x !== item));

  return (
    <div>
      <PaneHeading>{editing ? `Edit ${initial?.name}` : "New scheduled task"}</PaneHeading>
      <PaneCard>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (!spec) return;
            const input: JobInput = {
              name: name.trim(),
              instruction: instruction.trim(),
              schedule_kind: schedule.kind,
              schedule_spec: spec,
              catch_up: catchUp,
              max_seconds: seconds,
              max_steps: steps,
              notify: { channels: notifyChannels, on: notifyOn },
              mode,
            };
            const ok = await run(() => (initial ? scheduleApi.update(initial.id, input) : scheduleApi.create(input)), editing ? "Scheduled task saved" : "Scheduled task created");
            if (ok) {
              await queryClient.invalidateQueries({ queryKey: ["jobs"] });
              onDone();
            }
          }}
        >
          <FormRow label="Name" htmlFor={`${uid}-name`}>
            <input id={`${uid}-name`} className={pageInput} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder="Morning summary" />
          </FormRow>
          <FormRow label="What should Works do?" htmlFor={`${uid}-instruction`} description={mode === "full_access" ? "It runs unattended." : "It runs unattended with the same permissions as chat. Risky actions wait for your approval instead of running."}>
            <textarea id={`${uid}-instruction`} className={pageTextarea} value={instruction} onChange={(e) => setInstruction(e.target.value)} required maxLength={8000} placeholder="Summarize the files in my notes folder and list anything due this week." />
          </FormRow>
          <SchedulePicker value={schedule} onChange={setSchedule} uid={uid} />
          <SchedulePreview form={schedule} />
          <FormRow label="How it works unattended" description={mode === "full_access" ? "Each run never asks before acting. Shell commands can reach anything your Windows account can." : mode === "plan" ? "Each run researches and saves a plan you can approve later. Nothing is changed." : mode === "auto" ? "Safe actions inside your allowed folders run without asking and can be rolled back. Anything else waits for you." : "Anything that changes something stops the run and waits for your approval."}>
            <Select aria-label="How it works unattended" value={mode} onValueChange={(next) => setMode(next as JobMode)} options={(Object.keys(MODE_LABEL) as JobMode[]).map((value) => ({ value, label: MODE_LABEL[value] }))} />
          </FormRow>
          <Row label="If the app was off at that time">
            <Select
              aria-label="If the app was off at that time"
              className="w-64"
              value={catchUp}
              onValueChange={(next) => setCatchUp(next as "skip" | "run_once")}
              options={[
                { value: "run_once", label: "Run once when the app starts" },
                { value: "skip", label: "Skip it (only note it)" },
              ]}
            />
          </Row>
          <Row label="Time limit (seconds)" htmlFor={`${uid}-seconds`}>
            <input id={`${uid}-seconds`} className={SMALL_NUMBER} value={maxSeconds} onChange={(e) => setMaxSeconds(e.target.value)} inputMode="numeric" />
          </Row>
          <Row label="Max tool steps" htmlFor={`${uid}-steps`}>
            <input id={`${uid}-steps`} className={SMALL_NUMBER} value={maxSteps} onChange={(e) => setMaxSteps(e.target.value)} inputMode="numeric" />
          </Row>
          <PaneBlock>
            <fieldset className="space-y-2">
              <legend className="text-callout text-foreground">Notify me through</legend>
              {(channels.data?.available ?? ["history", "desktop"]).map((channel) => (
                <Checkbox key={channel} label={CHANNEL_LABEL[channel] ?? channel} checked={notifyChannels.includes(channel)} onChange={(on) => setNotifyChannels((list) => toggle(list, channel, on))} />
              ))}
              {(channels.data?.planned ?? []).map((channel) => (
                <Checkbox key={channel} label={`${CHANNEL_LABEL[channel] ?? channel} (coming later)`} checked={false} disabled onChange={() => undefined} />
              ))}
            </fieldset>
          </PaneBlock>
          <PaneBlock>
            <fieldset className="space-y-2">
              <legend className="text-callout text-foreground">Notify me when it</legend>
              {(channels.data?.events ?? (Object.keys(EVENT_LABEL) as NotifyEvent[])).map((event) => (
                <Checkbox key={event} label={EVENT_LABEL[event]} checked={notifyOn.includes(event)} onChange={(on) => setNotifyOn((list) => toggle(list, event, on))} />
              ))}
            </fieldset>
          </PaneBlock>
          <PaneBlock className="flex flex-wrap justify-end gap-2">
            <Button type="button" size={28} variant="secondary" onClick={onDone}>
              Cancel
            </Button>
            <Button variant="secondary" type="submit" size={28} disabled={busy || invalid}>
              {editing ? "Save changes" : "Create task"}
            </Button>
          </PaneBlock>
        </form>
      </PaneCard>
      {initial ? <JobPermissions job={initial} /> : <PaneNote className="px-1">After you create the task you can approve, in advance, which folders and actions it may use without asking.</PaneNote>}
    </div>
  );
}

export function RunsList({ job }: { job: ScheduleJob }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["job-runs", job.id], queryFn: () => scheduleApi.runs(job.id), refetchInterval: (q) => (q.state.data?.some((run) => run.status === "running") ? 2500 : false) });
  const { busy, run } = useAction({ quiet: true });
  return (
    <PaneQuery query={query}>
      {query.data && query.data.length > 0 ? (
        query.data.map((item) => (
          <Row
            key={item.id}
            label={
              <span className="flex flex-wrap items-center gap-2">
                <Badge tone={item.status === "completed" ? "good" : item.status === "running" ? "warn" : item.status === "failed" ? "bad" : "neutral"}>{item.status.replace("_", " ")}</Badge>
                <span className="text-footnote text-muted-foreground">
                  {formatWhen(item.started_at ?? item.scheduled_for ?? Date.now(), { time: true })} · {item.trigger.replace("_", " ")}
                </span>
              </span>
            }
            description={
              <>
                {item.result_text ? <span className="line-clamp-4 block whitespace-pre-wrap break-words">{item.result_text}</span> : null}
                {item.error ? <span className="block text-destructive-text">{item.error}</span> : null}
              </>
            }
          >
            {item.conversation_id ? (
              <Link to="/chat" search={{ c: item.conversation_id }} className="text-footnote underline underline-offset-4">
                Open conversation
              </Link>
            ) : null}
            {item.status === "running" ? (
              <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => scheduleApi.stopRun(item.id), "Stopping…")) && (await queryClient.invalidateQueries({ queryKey: ["job-runs", job.id] }))}>
                Stop
              </Button>
            ) : null}
          </Row>
        ))
      ) : (
        <PaneBlock>
          <span className="text-muted-foreground">No runs yet.</span>
        </PaneBlock>
      )}
    </PaneQuery>
  );
}

export function JobsTab() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["jobs"], queryFn: scheduleApi.list, refetchInterval: 10_000 });
  const { busy, run } = useAction({ quiet: true });
  const [editing, setEditing] = useState<ScheduleJob | "new" | null>(null);
  const [openRuns, setOpenRuns] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["jobs"] });
  const all = query.data ?? [];
  const needle = search.trim().toLowerCase();
  const jobs = all.filter((job) => (statusFilter === "all" || job.status === statusFilter) && matchText(needle, job.name, job.instruction));
  const filtering = needle !== "" || statusFilter !== "all";

  return (
    <div>
      <PaneHeading note="Works runs these on its own while the app is open and tells you how they went.">Scheduled tasks</PaneHeading>
      <PaneCard>
        <PaneQuery query={query}>
          {all.length > LIST_TOOLBAR_MIN || filtering ? (
            <PaneBlock>
              <ListToolbar
                query={search}
                onQueryChange={setSearch}
                searchLabel="Search scheduled tasks"
                placeholder="Search scheduled tasks…"
                filter={{ label: "Status", groups: [{ label: "Status", value: statusFilter, all: "all", onChange: setStatusFilter, options: [{ value: "all", label: "All" }, { value: "active", label: "Active" }, { value: "paused", label: "Paused" }, { value: "done", label: "Done" }] }] }}
                count={`${jobs.length} of ${all.length}`}
              />
            </PaneBlock>
          ) : null}
          {jobs.length > 0 ? (
            jobs.map((job) => (
              <div key={job.id} className="border-t-[0.5px] border-border first:border-t-0">
                <Row
                  label={
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{job.name}</span>
                      <Badge tone={STATUS[job.status].tone}>{STATUS[job.status].label}</Badge>
                    </span>
                  }
                  description={
                    <>
                      <span className="block">{describeSchedule(job.schedule_kind, job.schedule_spec)}</span>
                      <span className="block">
                        {job.next_run_at && job.status === "active" ? `Next: ${formatWhen(job.next_run_at, { time: true })}` : "No upcoming run"}
                        {job.last_run_at ? ` · Last: ${formatWhen(job.last_run_at, { time: true })}` : ""}
                      </span>
                      <span className="line-clamp-2 block whitespace-pre-wrap break-words text-foreground">{job.instruction}</span>
                    </>
                  }
                >
                  <Button
                    variant="secondary"
                    size={28}
                    disabled={busy}
                    onClick={async () => {
                      if (await run(() => scheduleApi.runNow(job.id), "Started")) {
                        setOpenRuns(job.id);
                        await queryClient.invalidateQueries({ queryKey: ["job-runs", job.id] });
                        await refresh();
                      }
                    }}
                  >
                    Run now
                  </Button>
                  {job.status === "active" ? (
                    <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => scheduleApi.pause(job.id), "Paused")) && (await refresh())}>
                      Pause
                    </Button>
                  ) : null}
                  {job.status === "paused" ? (
                    <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => scheduleApi.resume(job.id), "Resumed")) && (await refresh())}>
                      Resume
                    </Button>
                  ) : null}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton size={28} label={`More actions for ${job.name}`}>
                        <MoreHorizontal />
                      </IconButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setEditing(job)}>Edit…</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setOpenRuns(openRuns === job.id ? null : job.id)}>{openRuns === job.id ? "Hide history" : "History"}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        disabled={busy}
                        className="text-destructive-text"
                        onSelect={async () => {
                          if ((await confirmAction(`"${job.name}" and its history are deleted.`, { title: "Delete scheduled task?", confirmLabel: "Delete", destructive: true })) && (await run(() => scheduleApi.remove(job.id), "Deleted"))) await refresh();
                        }}
                      >
                        Delete…
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </Row>
                {openRuns === job.id ? <RunsList job={job} /> : null}
              </div>
            ))
          ) : (
            <PaneBlock>
              <EmptyState icon={CalendarClock}>{all.length === 0 ? "No scheduled tasks yet. Create one to have Works work on a schedule." : "No results"}</EmptyState>
            </PaneBlock>
          )}
          <PaneBlock className="flex justify-end">
            <Button variant="primary" size={28} onClick={() => setEditing("new")}>
              New scheduled task
            </Button>
          </PaneBlock>
        </PaneQuery>
      </PaneCard>
      {editing ? <JobForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} /> : null}
    </div>
  );
}
