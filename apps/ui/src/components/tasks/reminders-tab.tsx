import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, Card, Checkbox, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { AlarmClock } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/lib/confirm";
import { isoToLocalInput, localToIso, remindersApi, type Reminder } from "@/lib/reminders-api";
import { Select } from "@/components/ui/select";
import { DateTimeField } from "@/components/ui/date-time-field";

const PRIORITY_TONE = { low: "neutral", medium: "neutral", high: "warn" } as const;
const RECURRENCE_LABEL = { none: "Does not repeat", daily: "Every day", weekly: "Every week", monthly: "Every month" } as const;

function ReminderForm({ initial, onDone, onCancel }: { initial?: Reminder; onDone: () => void; onCancel?: () => void }) {
  const { busy, run } = useAction({ quiet: true });
  const [title, setTitle] = useState(initial?.title ?? "");
  const [detail, setDetail] = useState(initial?.detail ?? "");
  const [due, setDue] = useState(isoToLocalInput(initial?.due_at ?? null));
  const [priority, setPriority] = useState<Reminder["priority"]>(initial?.priority ?? "medium");
  const [recurrence, setRecurrence] = useState<Reminder["recurrence"]>(initial?.recurrence ?? "none");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const payload = { title: title.trim(), detail: detail.trim() || null, due_at: localToIso(due), priority, recurrence };
    const ok = await run(() => (initial ? remindersApi.update(initial.id, payload) : remindersApi.create(payload)), initial ? "Reminder saved" : "Reminder added");
    if (ok) {
      if (!initial) {
        setTitle("");
        setDetail("");
        setDue("");
      }
      onDone();
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <Field label="Title" className="sm:col-span-2">
        <input className={inputClass} value={title} maxLength={300} onChange={(event) => setTitle(event.target.value)} />
      </Field>
      <Field label="Notes (optional)" className="sm:col-span-2">
        <input className={inputClass} value={detail} maxLength={5000} onChange={(event) => setDetail(event.target.value)} />
      </Field>
      <Field label="Due (optional)">
        <DateTimeField aria-label="Due (optional)" value={due} onChange={setDue} />
      </Field>
      <Field label="Priority">
        <Select
          aria-label="Priority"
          value={priority}
          onValueChange={(next) => setPriority(next as Reminder["priority"])}
          options={[
            { value: "low", label: "Low" },
            { value: "medium", label: "Medium" },
            { value: "high", label: "High" },
          ]}
        />
      </Field>
      <Field label="Repeat">
        <Select aria-label="Repeat" value={recurrence} onValueChange={(next) => setRecurrence(next as Reminder["recurrence"])} options={Object.entries(RECURRENCE_LABEL).map(([value, label]) => ({ value, label }))} />
      </Field>
      <div className="flex flex-wrap items-end gap-2">
        <Button type="submit" disabled={busy || !title.trim()}>
          {initial ? "Save" : "Add reminder"}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function RemindersTab() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["reminders"], queryFn: () => remindersApi.list("all") });
  const { busy, run } = useAction({ quiet: true });
  const [editing, setEditing] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["reminders"] });
  const pending = query.data?.filter((item) => !item.is_completed) ?? [];
  const completed = query.data?.filter((item) => item.is_completed) ?? [];

  function row(item: Reminder) {
    if (editing === item.id) {
      return (
        <li key={item.id} className="py-3 first:pt-0 last:pb-0">
          <ReminderForm
            initial={item}
            onCancel={() => setEditing(null)}
            onDone={() => {
              setEditing(null);
              void refresh();
            }}
          />
        </li>
      );
    }
    return (
      <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Checkbox
            aria-label={`Mark "${item.title}" as ${item.is_completed ? "not done" : "done"}`}
            checked={item.is_completed}
            disabled={busy}
            onChange={async () => (await run(() => remindersApi.complete(item.id, !item.is_completed))) && (await refresh())}
          />
          <span className="min-w-0">
            <span className={item.is_completed ? "break-words text-body text-muted-foreground line-through" : "break-words text-body font-semibold"}>{item.title}</span>
            {item.detail ? <span className="mt-0.5 block break-words text-body text-muted-foreground">{item.detail}</span> : null}
            <span className="mt-1 flex flex-wrap items-center gap-2 text-footnote text-muted-foreground">
              {item.due_at ? <span>Due {new Date(item.due_at).toLocaleString()}</span> : <span>No due date</span>}
              {item.priority === "high" ? <Badge tone={PRIORITY_TONE.high}>High priority</Badge> : null}
              {item.recurrence !== "none" ? <Badge>{RECURRENCE_LABEL[item.recurrence]}</Badge> : null}
            </span>
          </span>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setEditing(item.id)}>
            Edit
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => (await confirmAction(`"${item.title}" is deleted.`, { title: "Delete reminder?", confirmLabel: "Delete", destructive: true })) && (await run(() => remindersApi.remove(item.id), "Reminder deleted")) && (await refresh())}
          >
            Delete
          </Button>
        </div>
      </li>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 overflow-y-auto px-4 py-4">
      <Card title="New reminder" description="You can also ask the agent in chat to create reminders; it asks for your approval first.">
        <ReminderForm onDone={() => void refresh()} />
      </Card>
      <Card title={`To do ${pending.length ? `(${pending.length})` : ""}`}>
        <QueryState query={query}>{pending.length ? <ul className="divide-y divide-border">{pending.map(row)}</ul> : <EmptyState icon={AlarmClock}>No open reminders.</EmptyState>}</QueryState>
      </Card>
      {completed.length ? (
        <Card title={`Done (${completed.length})`}>
          <ul className="divide-y divide-border">{completed.map(row)}</ul>
        </Card>
      ) : null}
    </div>
  );
}
