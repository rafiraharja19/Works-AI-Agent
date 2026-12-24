import { useId, useState, type FormEvent } from "react";
import { FormRow, Row, pageInput, useAction } from "@/components/kit";
import { PaneBlock } from "@/components/settings/pane-form";
import { Button } from "@/components/ui/button";
import { isoToLocalInput, localToIso, remindersApi, type Reminder } from "@/lib/reminders-api";
import { Select } from "@/components/ui/select";
import { DateTimeField } from "@/components/ui/date-time-field";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";

export const PRIORITY_TONE = { low: "neutral", medium: "neutral", high: "warn" } as const;
export const RECURRENCE_LABEL = { none: "Does not repeat", daily: "Every day", weekly: "Every week", monthly: "Every month" } as const;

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
        <Button variant="primary" type="submit" size={28} disabled={busy || !title.trim()}>
          {initial ? "Save changes" : "Create reminder"}
        </Button>
      </PaneBlock>
    </form>
  );
}
