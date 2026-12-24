import { useId, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, Checkbox, FormRow, PaneCard, PaneHeading, Row, pageInput, useAction } from "@/components/kit";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { AlarmClock } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/lib/confirm";
import { isoToLocalInput, localToIso, remindersApi, type Reminder } from "@/lib/reminders-api";
import { Select } from "@/components/ui/select";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { LIST_TOOLBAR_MIN, matchText } from "@/lib/list-filter";
import { DateTimeField } from "@/components/ui/date-time-field";
import { formatWhen } from "@/lib/format-when";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";

const PRIORITY_TONE = { low: "neutral", medium: "neutral", high: "warn" } as const;
const RECURRENCE_LABEL = { none: "Does not repeat", daily: "Every day", weekly: "Every week", monthly: "Every month" } as const;

export function ReminderForm({ initial, onDone, onCancel }: { initial?: Reminder; onDone: () => void; onCancel?: () => void }) {
  const uid = useId();
  const { busy, run } = useAction({ quiet: true });
  const [title, setTitle] = useState(initial?.title ?? "");
  const [detail, setDetail] = useState(initial?.detail ?? "");
  const [due, setDue] = useState(isoToLocalInput(initial?.due_at ?? null));
  const [priority, setPriority] = useState<Reminder["priority"]>(initial?.priority ?? "medium");
  const [recurrence, setRecurrence] = useState<Reminder["recurrence"]>(initial?.recurrence ?? "none");
  const draft = JSON.stringify([title, detail, due, priority, recurrence]);
  const [saved] = useState(draft);
  useUnsavedPrompt(draft !== saved);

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
    <form onSubmit={submit}>
      <FormRow label="Title" htmlFor={`${uid}-title`}>
        <input id={`${uid}-title`} className={pageInput} value={title} maxLength={300} onChange={(event) => setTitle(event.target.value)} />
      </FormRow>
      <FormRow label="Notes (optional)" htmlFor={`${uid}-notes`}>
        <input id={`${uid}-notes`} className={pageInput} value={detail} maxLength={5000} onChange={(event) => setDetail(event.target.value)} />
      </FormRow>
      <Row label="Due (optional)">
        <DateTimeField aria-label="Due (optional)" value={due} onChange={setDue} className="w-56" />
      </Row>
      <Row label="Priority">
        <Select
          aria-label="Priority"
          className="w-40"
          value={priority}
          onValueChange={(next) => setPriority(next as Reminder["priority"])}
          options={[
            { value: "low", label: "Low" },
            { value: "medium", label: "Medium" },
            { value: "high", label: "High" },
          ]}
        />
      </Row>
      <Row label="Repeat">
        <Select aria-label="Repeat" className="w-40" value={recurrence} onValueChange={(next) => setRecurrence(next as Reminder["recurrence"])} options={Object.entries(RECURRENCE_LABEL).map(([value, label]) => ({ value, label }))} />
      </Row>
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        {onCancel ? (
          <Button type="button" size={28} variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button variant="secondary" type="submit" size={28} disabled={busy || !title.trim()}>
          {initial ? "Save" : "Add reminder"}
        </Button>
      </PaneBlock>
    </form>
  );
}

export function RemindersTab() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["reminders"], queryFn: () => remindersApi.list("all") });
  const { busy, run } = useAction({ quiet: true });
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["reminders"] });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const all = query.data ?? [];
  const needle = search.trim().toLowerCase();
  const visible = all.filter((item) => matchText(needle, item.title, item.detail));
  const pending = statusFilter === "done" ? [] : visible.filter((item) => !item.is_completed);
  const completed = statusFilter === "open" ? [] : visible.filter((item) => item.is_completed);
  const filtering = needle !== "" || statusFilter !== "all";

  function row(item: Reminder) {
    if (editing === item.id) {
      return (
        <ReminderForm
          key={item.id}
          initial={item}
          onCancel={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            void refresh();
          }}
        />
      );
    }
    return (
      <Row
        key={item.id}
        icon={
          <Checkbox
            aria-label={`Mark "${item.title}" as ${item.is_completed ? "not done" : "done"}`}
            checked={item.is_completed}
            disabled={busy}
            onChange={async () => (await run(() => remindersApi.complete(item.id, !item.is_completed))) && (await refresh())}
          />
        }
        label={<span className={item.is_completed ? "break-words text-muted-foreground line-through" : "break-words font-semibold"}>{item.title}</span>}
        description={
          <>
            {item.detail ? <span className="block break-words">{item.detail}</span> : null}
            <span className="mt-0.5 flex flex-wrap items-center gap-2">
              {item.due_at ? <span>Due {formatWhen(item.due_at, { time: true })}</span> : <span>No due date</span>}
              {item.priority === "high" ? <Badge tone={PRIORITY_TONE.high}>High priority</Badge> : null}
              {item.recurrence !== "none" ? <Badge>{RECURRENCE_LABEL[item.recurrence]}</Badge> : null}
            </span>
          </>
        }
      >
        <Button size={28} variant="secondary" disabled={busy} onClick={() => setEditing(item.id)}>
          Edit
        </Button>
        <Button
          size={28}
          variant="secondary"
          disabled={busy}
          onClick={async () => (await confirmAction(`"${item.title}" is deleted.`, { title: "Delete reminder?", confirmLabel: "Delete", destructive: true })) && (await run(() => remindersApi.remove(item.id), "Reminder deleted")) && (await refresh())}
        >
          Delete
        </Button>
      </Row>
    );
  }

  return (
    <div>
      <PaneHeading note="You can also ask Works in chat to create reminders; it asks for your approval first.">Reminders</PaneHeading>
      <PaneCard>
        {adding ? (
          <ReminderForm
            onCancel={() => setAdding(false)}
            onDone={() => {
              setAdding(false);
              void refresh();
            }}
          />
        ) : (
          <PaneBlock className="flex justify-end">
            <Button variant="primary" size={28} onClick={() => setAdding(true)}>
              New reminder
            </Button>
          </PaneBlock>
        )}
      </PaneCard>
      {all.length > LIST_TOOLBAR_MIN || filtering ? (
        <PaneCard>
          <PaneBlock>
            <ListToolbar
              query={search}
              onQueryChange={setSearch}
              searchLabel="Search reminders"
              placeholder="Search reminders…"
              filter={{ label: "Status", groups: [{ label: "Status", value: statusFilter, all: "all", onChange: setStatusFilter, options: [{ value: "all", label: "All" }, { value: "open", label: "To do" }, { value: "done", label: "Done" }] }] }}
              count={`${pending.length + completed.length} of ${all.length}`}
            />
          </PaneBlock>
        </PaneCard>
      ) : null}
      <PaneHeading>To do {pending.length ? `(${pending.length})` : ""}</PaneHeading>
      <PaneCard>
        <PaneQuery query={query}>
          {pending.length ? (
            pending.map(row)
          ) : (
            <PaneBlock>
              <EmptyState icon={AlarmClock}>{filtering && all.length > 0 && completed.length === 0 ? "No results" : "No open reminders."}</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
      {completed.length ? (
        <>
          <PaneHeading>Done ({completed.length})</PaneHeading>
          <PaneCard>{completed.map(row)}</PaneCard>
        </>
      ) : null}
    </div>
  );
}
