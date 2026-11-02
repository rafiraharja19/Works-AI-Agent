import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, QueryState, inputClass, textareaClass, useAction } from "@/components/kit";
import { Brain } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { memoryApi, type Memory, type MemoryKind } from "@/lib/knowledge-api";
import { confirmAction } from "@/lib/confirm";
import { NativeSelect } from "@/components/ui/unstyled";

const KINDS: Array<{ id: MemoryKind; label: string; hint: string }> = [
  { id: "preference", label: "Preference", hint: "How you like things done" },
  { id: "fact", label: "Fact", hint: "Something true about you or your work" },
  { id: "procedure", label: "Procedure", hint: "A way of doing something" },
  { id: "episode", label: "Episode", hint: "Something that happened" },
];

function EditMemory({ memory, busy, onSave, onCancel }: { memory: Memory; busy: boolean; onSave: (changes: { content: string; kind: MemoryKind; importance: number }) => void; onCancel: () => void }) {
  const [content, setContent] = useState(memory.content);
  const [kind, setKind] = useState<MemoryKind>(memory.kind);
  const [importance, setImportance] = useState(String(memory.importance));
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ content: content.trim(), kind, importance: Number(importance) });
      }}
    >
      <Field className="sm:col-span-2" label="Memory">
        <textarea className={textareaClass} value={content} onChange={(e) => setContent(e.target.value)} required maxLength={2000} />
      </Field>
      <Field label="Type">
        <NativeSelect className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as MemoryKind)}>
          {KINDS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Importance">
        <NativeSelect className={inputClass} value={importance} onChange={(e) => setImportance(e.target.value)}>
          {[1, 2, 3, 4, 5].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="plain" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !content.trim()}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

function MemoryRow({ memory, onDelete, onRestore, onSave, busy }: { memory: Memory; onDelete: () => void; onRestore: () => void; onSave: (changes: { content: string; kind: MemoryKind; importance: number }) => Promise<boolean>; busy: boolean }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="py-3 first:pt-0">
        <EditMemory
          memory={memory}
          busy={busy}
          onCancel={() => setEditing(false)}
          onSave={async (changes) => {
            if (await onSave(changes)) setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li className="py-3 first:pt-0">
      <p className="whitespace-pre-wrap break-words text-body">{memory.content}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-footnote text-muted-foreground">
        <Badge>{KINDS.find((kind) => kind.id === memory.kind)?.label ?? memory.kind}</Badge>
        {memory.state === "stale" ? <Badge tone="warn">Not used for a while</Badge> : null}
        {memory.state === "archived" ? <Badge tone="warn">Archived: hidden from the agent</Badge> : null}
        <span>importance {memory.importance}/5</span>
        <span>{memory.source === "user" ? "added by you" : "learned by the agent"}</span>
        <span>{new Date(memory.created_at).toLocaleDateString()}</span>
        {memory.use_count > 0 ? <span>used {memory.use_count}×</span> : null}
        {memory.via ? <span>match: {memory.via.join(" + ")}</span> : null}
        {memory.state === "stale" || memory.state === "archived" ? (
          <Button size="sm" variant="secondary" className="ml-auto" disabled={busy} onClick={onRestore}>
            Restore
          </Button>
        ) : null}
        <Button size="sm" variant="secondary" className={memory.state === "stale" || memory.state === "archived" ? undefined : "ml-auto"} disabled={busy} onClick={() => setEditing(true)}>
          Edit
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onDelete}>
          Delete
        </Button>
      </div>
    </li>
  );
}

function AddMemory() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [content, setContent] = useState("");
  const [kind, setKind] = useState<MemoryKind>("preference");
  const [importance, setImportance] = useState("3");

  return (
    <form
      className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        let duplicate = false;
        const ok = await run(async () => {
          duplicate = (await memoryApi.add(content.trim(), kind, Number(importance))).duplicate;
        });
        if (ok) {
          toast.success(duplicate ? "Already remembered" : "Memory saved");
          setContent("");
          await queryClient.invalidateQueries({ queryKey: ["memories"] });
        }
      }}
    >
      <Field className="sm:col-span-2" label="Something for the agent to remember" hint="Never put passwords or keys here. Memories are shown to the model when relevant.">
        <textarea className={textareaClass} value={content} onChange={(e) => setContent(e.target.value)} required maxLength={2000} placeholder="I prefer short answers in Indonesian." />
      </Field>
      <Field label="Type" hint={KINDS.find((item) => item.id === kind)?.hint}>
        <NativeSelect className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as MemoryKind)}>
          {KINDS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Importance">
        <NativeSelect className={inputClass} value={importance} onChange={(e) => setImportance(e.target.value)}>
          {[1, 2, 3, 4, 5].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" disabled={busy || !content.trim()}>
          Save memory
        </Button>
      </div>
    </form>
  );
}

export function MemoryTab() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [kind, setKind] = useState<MemoryKind | "">("");
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [limit, setLimit] = useState(50);

  const list = useQuery({ queryKey: ["memories", kind, limit], queryFn: () => memoryApi.list(kind || undefined, 0, limit), enabled: !query });
  const found = useQuery({ queryKey: ["memories-search", query], queryFn: () => memoryApi.search(query), enabled: Boolean(query) });
  const active = query ? found : list;
  const items = query ? found.data : list.data?.memories;
  const total = list.data?.total ?? 0;

  async function save(memory: Memory, changes: { content: string; kind: MemoryKind; importance: number }) {
    const ok = await run(() => memoryApi.update(memory.id, changes), "Memory updated");
    if (ok) {
      await queryClient.invalidateQueries({ queryKey: ["memories"] });
      await queryClient.invalidateQueries({ queryKey: ["memories-search"] });
    }
    return ok;
  }

  async function restore(memory: Memory) {
    if (await run(() => memoryApi.update(memory.id, { state: "active" }), "Memory restored")) {
      await queryClient.invalidateQueries({ queryKey: ["memories"] });
      await queryClient.invalidateQueries({ queryKey: ["memories-search"] });
    }
  }

  async function remove(memory: Memory) {
    if (!(await confirmAction("The agent will forget it completely.", { title: "Delete memory?", confirmLabel: "Delete", destructive: true }))) return;
    if (await run(() => memoryApi.remove(memory.id), "Memory deleted")) {
      await queryClient.invalidateQueries({ queryKey: ["memories"] });
      await queryClient.invalidateQueries({ queryKey: ["memories-search"] });
    }
  }

  return (
    <Card
      title="Memory"
      description="What the agent remembers about you between conversations. Deleting a memory removes it everywhere, including its search index."
      actions={<Button size="sm" onClick={() => setAdding(!adding)}>{adding ? "Close" : "Add memory"}</Button>}
    >
      {adding ? <AddMemory /> : null}
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(draft.trim());
        }}
      >
        <Field label="Search memories" className="flex-1 basis-48">
          <input className={inputClass} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Describe it in your own words" />
        </Field>
        <Field label="Type">
          <NativeSelect className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as MemoryKind | "")} disabled={Boolean(query)}>
            <option value="">All</option>
            {KINDS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button type="submit" variant="secondary">Search</Button>
        {query ? (
          <Button type="button" variant="plain" onClick={() => { setQuery(""); setDraft(""); }}>
            Clear
          </Button>
        ) : null}
      </form>
      <div className="mt-3">
        <QueryState query={active}>
          {items && items.length > 0 ? (
            <>
              <ul className="divide-y divide-border">{items.map((memory) => <MemoryRow key={memory.id} memory={memory} busy={busy} onDelete={() => void remove(memory)} onRestore={() => void restore(memory)} onSave={(changes) => save(memory, changes)} />)}</ul>
              {!query && total > items.length ? (
                <Button className="mt-3" variant="secondary" onClick={() => setLimit(limit + 50)}>
                  Show more ({items.length} of {total})
                </Button>
              ) : null}
            </>
          ) : (
            <EmptyState icon={Brain}>{query ? "Nothing matches." : "No memories yet. The agent saves things when you ask it to remember them."}</EmptyState>
          )}
        </QueryState>
      </div>
    </Card>
  );
}
