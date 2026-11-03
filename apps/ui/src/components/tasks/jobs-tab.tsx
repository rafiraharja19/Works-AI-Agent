import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Card, Checkbox, Field, QueryState, inputClass, textareaClass, useAction } from "@/components/kit";
import { CalendarClock } from "lucide-react";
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
import { NativeSelect } from "@/components/ui/unstyled";

const KIND_LABEL: Record<ScheduleKind, string> = { once: "Once", interval: "Every N minutes", daily: "Every day", weekly: "Certain weekdays", cron: "Cron expression" };
const EVENT_LABEL: Record<NotifyEvent, string> = { completed: "Finished", failed: "Failed", needs_approval: "Needs my approval", missed: "Missed (app was off)" };
const MODE_LABEL: Record<JobMode, string> = {
  manual: "Ask me when something needs approval",
  plan: "Research and propose a plan (changes nothing)",
  auto: "Run safe actions on its own",
};
const CHANNEL_LABEL: Record<string, string> = { history: "Notification list", desktop: "Desktop notification", telegram: "Telegram" };

const STATUS: Record<ScheduleJob["status"], { label: string; tone: "good" | "warn" | "neutral" }> = {
  active: { label: "Active", tone: "good" },
  paused: { label: "Paused", tone: "warn" },
  done: { label: "Done", tone: "neutral" },
};

function SchedulePicker({ value, onChange }: { value: ScheduleForm; onChange: (next: ScheduleForm) => void }) {
  const set = <K extends keyof ScheduleForm>(key: K, next: ScheduleForm[K]) => onChange({ ...value, [key]: next });
  return (
    <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
      <Field label="Repeat">
        <NativeSelect className={inputClass} value={value.kind} onChange={(e) => set("kind", e.target.value as ScheduleKind)}>
          {Object.entries(KIND_LABEL).map(([kind, label]) => (
            <option key={kind} value={kind}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {value.kind === "once" ? (
        <Field label="When">
          <input className={inputClass} type="datetime-local" value={value.at} onChange={(e) => set("at", e.target.value)} required />
        </Field>
      ) : null}
      {value.kind === "interval" ? (
        <Field label="Every (minutes)">
          <input className={inputClass} value={value.everyMinutes} onChange={(e) => set("everyMinutes", e.target.value)} inputMode="numeric" />
        </Field>
      ) : null}
      {value.kind === "daily" || value.kind === "weekly" ? (
        <Field label="Time">
          <input className={inputClass} type="time" value={value.time} onChange={(e) => set("time", e.target.value)} required />
        </Field>
      ) : null}
      {value.kind === "weekly" ? (
        <fieldset className="sm:col-span-2">
          <legend className="text-body font-semibold">Days</legend>
          <div className="mt-1 flex flex-wrap gap-x-4">
            {WEEKDAYS.map((day, index) => (
              <Checkbox key={day} label={day.slice(0, 3)} checked={value.days.includes(index)} onChange={(checked) => set("days", checked ? [...value.days, index] : value.days.filter((d) => d !== index))} />
            ))}
          </div>
        </fieldset>
      ) : null}
      {value.kind === "cron" ? (
        <Field label="Cron expression" hint="Five fields: minute hour day month weekday.">
          <input className={inputClass} value={value.cron} onChange={(e) => set("cron", e.target.value)} spellCheck={false} />
        </Field>
      ) : null}
    </div>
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

  if (!spec) return <p className="text-footnote text-muted-foreground sm:col-span-2">Fill in the schedule to preview the next runs.</p>;
  if (!state) return <p className="text-footnote text-muted-foreground sm:col-span-2">Checking…</p>;
  if (state.error) return <p role="alert" className="text-footnote text-destructive-text sm:col-span-2">{state.error}</p>;
  return (
    <p className="text-footnote text-muted-foreground sm:col-span-2">
      Next runs ({state.zone}): {state.times.map((time) => new Date(time).toLocaleString()).join(" · ")}
    </p>
  );
}

function JobForm({ initial, onDone }: { initial?: ScheduleJob; onDone: () => void }) {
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
  const spec = buildScheduleSpec(schedule);
  const seconds = Number.parseInt(maxSeconds, 10);
  const steps = Number.parseInt(maxSteps, 10);
  const invalid = !name.trim() || !instruction.trim() || !spec || !(seconds >= 10 && seconds <= 3600) || !(steps >= 1 && steps <= 50) || notifyChannels.length === 0;
  const toggle = <T extends string>(list: T[], item: T, on: boolean) => (on ? [...list, item] : list.filter((x) => x !== item));

  return (
    <form
      className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2"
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
      <Field label="Name">
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder="Morning summary" />
      </Field>
      <div className="hidden sm:block" />
      <Field className="sm:col-span-2" label="What should the agent do?" hint="It runs unattended with the same permissions as chat. Risky actions wait for your approval instead of running.">
        <textarea className={textareaClass} value={instruction} onChange={(e) => setInstruction(e.target.value)} required maxLength={8000} placeholder="Summarize the files in my notes folder and list anything due this week." />
      </Field>
      <SchedulePicker value={schedule} onChange={setSchedule} />
      <SchedulePreview form={schedule} />
      <Field className="sm:col-span-2" label="How it works unattended" hint={mode === "plan" ? "Each run researches and saves a plan you can approve later. Nothing is changed." : mode === "auto" ? "Safe actions inside your allowed folders run without asking and can be rolled back. Anything else waits for you." : "Anything that changes something stops the run and waits for your approval."}>
        <NativeSelect className={inputClass} value={mode} onChange={(e) => setMode(e.target.value as JobMode)}>
          {(Object.keys(MODE_LABEL) as JobMode[]).map((value) => (
            <option key={value} value={value}>
              {MODE_LABEL[value]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="If the app was off at that time">
        <NativeSelect className={inputClass} value={catchUp} onChange={(e) => setCatchUp(e.target.value as "skip" | "run_once")}>
          <option value="run_once">Run once when the app starts</option>
          <option value="skip">Skip it (only note it)</option>
        </NativeSelect>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Time limit (seconds)">
          <input className={inputClass} value={maxSeconds} onChange={(e) => setMaxSeconds(e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Max tool steps">
          <input className={inputClass} value={maxSteps} onChange={(e) => setMaxSteps(e.target.value)} inputMode="numeric" />
        </Field>
      </div>
      <fieldset>
        <legend className="text-body font-semibold">Notify me through</legend>
        {(channels.data?.available ?? ["history", "desktop"]).map((channel) => (
          <Checkbox key={channel} label={CHANNEL_LABEL[channel] ?? channel} checked={notifyChannels.includes(channel)} onChange={(on) => setNotifyChannels((list) => toggle(list, channel, on))} />
        ))}
        {(channels.data?.planned ?? []).map((channel) => (
          <Checkbox key={channel} label={`${CHANNEL_LABEL[channel] ?? channel} (coming later)`} checked={false} disabled onChange={() => undefined} />
        ))}
      </fieldset>
      <fieldset>
        <legend className="text-body font-semibold">Notify me when it</legend>
        {(channels.data?.events ?? (Object.keys(EVENT_LABEL) as NotifyEvent[])).map((event) => (
          <Checkbox key={event} label={EVENT_LABEL[event]} checked={notifyOn.includes(event)} onChange={(on) => setNotifyOn((list) => toggle(list, event, on))} />
        ))}
      </fieldset>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || invalid}>
          {editing ? "Save changes" : "Create task"}
        </Button>
      </div>
      {initial ? (
        <div className="sm:col-span-2">
          <JobPermissions job={initial} />
        </div>
      ) : (
        <p className="text-footnote text-muted-foreground sm:col-span-2">After you create the task you can approve, in advance, which folders and actions it may use without asking.</p>
      )}
    </form>
  );
}

function RunsList({ job }: { job: ScheduleJob }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["job-runs", job.id], queryFn: () => scheduleApi.runs(job.id), refetchInterval: (q) => (q.state.data?.some((run) => run.status === "running") ? 2500 : false) });
  const { busy, run } = useAction({ quiet: true });
  return (
    <div className="mt-2 rounded-lg bg-surface-2/40 p-2">
      <QueryState query={query}>
        {query.data && query.data.length > 0 ? (
          <ul className="space-y-2">
            {query.data.map((item) => (
              <li key={item.id} className="text-body">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={item.status === "completed" ? "good" : item.status === "running" ? "warn" : item.status === "failed" ? "bad" : "neutral"}>{item.status.replace("_", " ")}</Badge>
                  <span className="text-footnote text-muted-foreground">
                    {new Date(item.started_at ?? item.scheduled_for ?? Date.now()).toLocaleString()} · {item.trigger.replace("_", " ")}
                  </span>
                  {item.status === "running" ? (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => scheduleApi.stopRun(item.id), "Stopping…")) && (await queryClient.invalidateQueries({ queryKey: ["job-runs", job.id] }))}>
                      Stop
                    </Button>
                  ) : null}
                  {item.conversation_id ? (
                    <Link to="/chat" search={{ c: item.conversation_id }} className="text-footnote underline underline-offset-4">
                      Open conversation
                    </Link>
                  ) : null}
                </div>
                {item.result_text ? <p className="mt-1 line-clamp-4 whitespace-pre-wrap break-words text-muted-foreground">{item.result_text}</p> : null}
                {item.error ? <p className="mt-1 text-destructive-text">{item.error}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-muted-foreground">No runs yet.</p>
        )}
      </QueryState>
    </div>
  );
}

export function JobsTab() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["jobs"], queryFn: scheduleApi.list, refetchInterval: 10_000 });
  const { busy, run } = useAction({ quiet: true });
  const [editing, setEditing] = useState<ScheduleJob | "new" | null>(null);
  const [openRuns, setOpenRuns] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["jobs"] });

  return (
    <Card title="Scheduled tasks" description="The agent runs these on its own while the app is open and tells you how they went. You decide what, when, and how you are notified." actions={<Button size="sm" onClick={() => setEditing("new")}>New scheduled task</Button>}>
      <QueryState query={query}>
        {query.data && query.data.length > 0 ? (
          <ul className="divide-y divide-border">
            {query.data.map((job) => (
              <li key={job.id} className="py-3 first:pt-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{job.name}</span>
                  <Badge tone={STATUS[job.status].tone}>{STATUS[job.status].label}</Badge>
                </div>
                <p className="mt-1 text-body text-muted-foreground">{describeSchedule(job.schedule_kind, job.schedule_spec)}</p>
                <p className="text-footnote text-muted-foreground">
                  {job.next_run_at && job.status === "active" ? `Next: ${new Date(job.next_run_at).toLocaleString()}` : "No upcoming run"}
                  {job.last_run_at ? ` · Last: ${new Date(job.last_run_at).toLocaleString()}` : ""}
                </p>
                <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-body">{job.instruction}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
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
                    <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => scheduleApi.pause(job.id), "Paused")) && (await refresh())}>
                      Pause
                    </Button>
                  ) : null}
                  {job.status === "paused" ? (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => scheduleApi.resume(job.id), "Resumed")) && (await refresh())}>
                      Resume
                    </Button>
                  ) : null}
                  <Button size="sm" variant="secondary" onClick={() => setEditing(job)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setOpenRuns(openRuns === job.id ? null : job.id)}>
                    {openRuns === job.id ? "Hide history" : "History"}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                      if ((await confirmAction(`"${job.name}" and its history are deleted.`, { title: "Delete scheduled task?", confirmLabel: "Delete", destructive: true })) && (await run(() => scheduleApi.remove(job.id), "Deleted"))) await refresh();
                    }}
                  >
                    Delete
                  </Button>
                </div>
                {openRuns === job.id ? <RunsList job={job} /> : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={CalendarClock}>No scheduled tasks yet. Create one to have the agent work on a schedule.</EmptyState>
        )}
        {editing ? <JobForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} /> : null}
      </QueryState>
    </Card>
  );
}
