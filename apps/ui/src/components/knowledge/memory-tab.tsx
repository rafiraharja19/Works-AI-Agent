import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, PaneHeading, Row, pageInput, pageTextarea, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { Brain } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { memoryApi, type Memory, type MemoryKind } from "@/lib/knowledge-api";
import { confirmAction } from "@/lib/confirm";
import { Select } from "@/components/ui/select";
import { formatWhen } from "@/lib/format-when";

const KINDS: Array<{ id: MemoryKind; label: string; hint: string }> = [
  { id: "preference", label: "Preference", hint: "How you like things done" },
  { id: "fact", label: "Fact", hint: "Something true about you or your work" },
  { id: "procedure", label: "Procedure", hint: "A way of doing something" },
  { id: "episode", label: "Episode", hint: "Something that happened" },
];
const KIND_OPTIONS = KINDS.map((item) => ({ value: item.id, label: item.label, description: item.hint }));
const IMPORTANCE_OPTIONS = [1, 2, 3, 4, 5].map((value) => ({ value: String(value), label: String(value) }));

type MemoryChanges = { content: string; kind: MemoryKind; importance: number };

/** Form tambah/ubah memori: teks panjang `FormRow`, field pendek `Row` kontrol-kanan, aksi rata kanan (P21). */
function MemoryForm({ initial, busy, onSubmit, onCancel }: { initial?: Memory; busy: boolean; onSubmit: (changes: MemoryChanges) => void; onCancel?: () => void }) {
  const uid = useId();
  const [content, setContent] = useState(initial?.content ?? "");
  const [kind, setKind] = useState<MemoryKind>(initial?.kind ?? "preference");
  const [importance, setImportance] = useState(String(initial?.importance ?? 3));
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ content: content.trim(), kind, importance: Number(importance) });
      }}
    >
      <FormRow
        label={initial ? "Memory" : "Something for the agent to remember"}
        description={initial ? undefined : "Never put passwords or keys here. Memories are shown to the model when relevant."}
        htmlFor={`${uid}-content`}
      >
        <textarea id={`${uid}-content`} className={pageTextarea} value={content} onChange={(e) => setContent(e.target.value)} required maxLength={2000} placeholder={initial ? undefined : "I prefer short answers in Indonesian."} />
      </FormRow>
      <Row label="Type" description={KINDS.find((item) => item.id === kind)?.hint}>
        <Select aria-label="Type" className="w-40" value={kind} onValueChange={(next) => setKind(next as MemoryKind)} options={KIND_OPTIONS} />
      </Row>
      <Row label="Importance">
        <Select aria-label="Importance" className="w-40" value={importance} onValueChange={setImportance} options={IMPORTANCE_OPTIONS} />
      </Row>
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        {onCancel ? (
          <Button type="button" size="page" variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button variant="secondary" type="submit" size="page" disabled={busy || !content.trim()}>
          {initial ? "Save changes" : "Save memory"}
        </Button>
      </PaneBlock>
    </form>
  );
}

function MemoryRow({ memory, onDelete, onRestore, onSave, busy }: { memory: Memory; onDelete: () => void; onRestore: () => void; onSave: (changes: MemoryChanges) => Promise<boolean>; busy: boolean }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <MemoryForm
        initial={memory}
        busy={busy}
        onCancel={() => setEditing(false)}
        onSubmit={async (changes) => {
          if (await onSave(changes)) setEditing(false);
        }}
      />
    );
  }
  return (
    <Row
      label={<span className="block whitespace-pre-wrap break-words">{memory.content}</span>}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <Badge>{KINDS.find((kind) => kind.id === memory.kind)?.label ?? memory.kind}</Badge>
          {memory.state === "stale" ? <Badge tone="warn">Not used for a while</Badge> : null}
          {memory.state === "archived" ? <Badge tone="warn">Archived: hidden from the agent</Badge> : null}
          <span>importance {memory.importance}/5</span>
          <span>{memory.source === "user" ? "added by you" : "learned by the agent"}</span>
          <span>{formatWhen(memory.created_at)}</span>
          {memory.use_count > 0 ? <span>used {memory.use_count}×</span> : null}
          {memory.via ? <span>match: {memory.via.join(" + ")}</span> : null}
        </span>
      }
    >
      {memory.state === "stale" || memory.state === "archived" ? (
        <Button size="page" variant="secondary" disabled={busy} onClick={onRestore}>
          Restore
        </Button>
      ) : null}
      <Button size="page" variant="secondary" disabled={busy} onClick={() => setEditing(true)}>
        Edit
      </Button>
      <Button size="page" variant="secondary" disabled={busy} onClick={onDelete}>
        Delete
      </Button>
    </Row>
  );
}

export function MemoryTab() {
  const queryClient = useQueryClient();
  const uid = useId();
  const { busy, run } = useAction({ quiet: true });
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

  async function add(changes: MemoryChanges) {
    const ok = await run(async () => {
      await memoryApi.add(changes.content, changes.kind, changes.importance);
    });
    if (ok) {
      setAdding(false);
      await queryClient.invalidateQueries({ queryKey: ["memories"] });
    }
  }

  async function save(memory: Memory, changes: MemoryChanges) {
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
    <div>
      <PaneHeading note="What the agent remembers about you between conversations.">Memory</PaneHeading>
      <PaneCard>
        <PaneNote>Deleting a memory removes it everywhere, including its search index.</PaneNote>
        <Row label="Add a memory" description="Something you want the agent to keep in mind.">
          <Button variant="primary" size="page" onClick={() => setAdding(!adding)}>
            {adding ? "Close" : "Add memory"}
          </Button>
        </Row>
        {adding ? <MemoryForm busy={busy} onSubmit={(changes) => void add(changes)} /> : null}
      </PaneCard>
      <PaneHeading>Find memories</PaneHeading>
      <PaneCard>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(draft.trim());
          }}
        >
          <FormRow label="Search memories" htmlFor={`${uid}-search`}>
            <input id={`${uid}-search`} className={pageInput} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Describe it in your own words" />
          </FormRow>
          <Row label="Type">
            <Select aria-label="Type" className="w-40" value={kind} onValueChange={(next) => setKind(next as MemoryKind | "")} disabled={Boolean(query)} options={[{ value: "", label: "All" }, ...KIND_OPTIONS]} />
          </Row>
          <PaneBlock className="flex flex-wrap justify-end gap-2">
            {query ? (
              <Button
                type="button"
                size="page"
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  setDraft("");
                }}
              >
                Clear
              </Button>
            ) : null}
            <Button variant="secondary" type="submit" size="page">
              Search
            </Button>
          </PaneBlock>
        </form>
      </PaneCard>
      <PaneHeading>{query ? "Matching memories" : "Saved memories"}</PaneHeading>
      <PaneCard>
        <PaneQuery query={active}>
          {items && items.length > 0 ? (
            <>
              {items.map((memory) => (
                <MemoryRow key={memory.id} memory={memory} busy={busy} onDelete={() => void remove(memory)} onRestore={() => void restore(memory)} onSave={(changes) => save(memory, changes)} />
              ))}
              {!query && total > items.length ? (
                <PaneBlock className="flex justify-end">
                  <Button size="page" variant="secondary" onClick={() => setLimit(limit + 50)}>
                    Show more ({items.length} of {total})
                  </Button>
                </PaneBlock>
              ) : null}
            </>
          ) : (
            <PaneBlock>
              <EmptyState icon={Brain}>{query ? "Nothing matches." : "No memories yet. The agent saves things when you ask it to remember them."}</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
    </div>
  );
}
