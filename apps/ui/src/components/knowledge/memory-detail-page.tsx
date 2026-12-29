import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AppToolbar } from "@/components/app-toolbar";
import { IconButton } from "@/components/icon-button";
import { FormRow, PaneCard, Row, pageTextarea, useAction } from "@/components/kit";
import { allMemories, DELETE_MEMORY_TEXT, KINDS } from "@/components/knowledge/memory-data";
import { MemoryMeta } from "@/components/knowledge/memory-meta";
import { PageShell } from "@/components/page-shell";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { Trail } from "@/components/trail";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";
import { confirmAction } from "@/lib/confirm";
import { memoryApi, type Memory, type MemoryKind } from "@/lib/knowledge-api";

const KIND_OPTIONS = KINDS.map((item) => ({ value: item.id, label: item.label, description: item.hint }));
const IMPORTANCE_OPTIONS = [1, 2, 3, 4, 5].map((value) => ({ value: String(value), label: String(value) }));
const short = (text: string) => (text.length > 36 ? `${text.slice(0, 36)}…` : text);

/** Isi, jenis, dan bobot satu memori; `memory` kosong = memori baru. */
function MemoryForm({ memory, onDone }: { memory?: Memory; onDone: () => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const [content, setContent] = useState(memory?.content ?? "");
  const [kind, setKind] = useState<MemoryKind>(memory?.kind ?? "preference");
  const [importance, setImportance] = useState(String(memory?.importance ?? 3));
  const dirty = content !== (memory?.content ?? "") || kind !== (memory?.kind ?? "preference") || importance !== String(memory?.importance ?? 3);
  useUnsavedPrompt(dirty);

  async function submit() {
    const changes = { content: content.trim(), kind, importance: Number(importance) };
    const ok = await run(async () => {
      await (memory ? memoryApi.update(memory.id, changes) : memoryApi.add(changes.content, changes.kind, changes.importance));
    });
    if (!ok) return;
    await queryClient.invalidateQueries({ queryKey: ["memories"] });
    await queryClient.invalidateQueries({ queryKey: ["memories-search"] });
    onDone();
  }

  return (
    <PaneCard title={memory ? "Memory" : "New memory"}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {memory ? (
          <PaneBlock className="text-footnote text-muted-foreground">
            <MemoryMeta memory={memory} />
          </PaneBlock>
        ) : null}
        {memory?.pinned ? <PaneBlock className="text-footnote text-muted-foreground">Pinned. The pin stays on the new text.</PaneBlock> : null}
        <FormRow label="Memory" description={memory ? undefined : "Something for Works to keep in mind. Never put passwords or keys here."} htmlFor={`${uid}-content`}>
          <textarea id={`${uid}-content`} className={pageTextarea} value={content} onChange={(event) => setContent(event.target.value)} required maxLength={2000} placeholder={memory ? undefined : "I prefer short answers in Indonesian."} />
        </FormRow>
        <Row label="Type" description={KINDS.find((item) => item.id === kind)?.hint}>
          <Select aria-label="Type" className="w-40" value={kind} onValueChange={(next) => setKind(next as MemoryKind)} options={KIND_OPTIONS} />
        </Row>
        <Row label="Importance" description="1 is low, 5 is high.">
          <Select aria-label="Importance" className="w-40" value={importance} onValueChange={setImportance} options={IMPORTANCE_OPTIONS} />
        </Row>
        <PaneBlock className="flex flex-wrap justify-end gap-2">
          <Button type="button" size={28} variant="secondary" disabled={busy} onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" size={28} variant="primary" disabled={busy || !content.trim()}>
            {memory ? "Save changes" : "Save memory"}
          </Button>
        </PaneBlock>
      </form>
    </PaneCard>
  );
}

/** Pulihkan (bila basi atau diarsipkan) dan hapus; hapus selalu paling bawah. */
function MemoryActions({ memory, onDone }: { memory: Memory; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["memories"] });
    await queryClient.invalidateQueries({ queryKey: ["memories-search"] });
  }

  async function restore() {
    if (await run(() => memoryApi.update(memory.id, { state: "active" }))) await refresh();
  }

  async function remove() {
    if (!(await confirmAction(DELETE_MEMORY_TEXT, { title: "Delete memory?", confirmLabel: "Delete", destructive: true }))) return;
    if (!(await run(() => memoryApi.remove(memory.id)))) return;
    // Pergi dulu: setelah daftar dimuat ulang, halaman ini tidak punya memori lagi.
    onDone();
    await refresh();
  }

  return (
    <>
      {memory.state === "stale" || memory.state === "archived" ? (
        <PaneCard title="State">
          <Row label={memory.state === "archived" ? "Archived: hidden from Works" : "Not used for a while"} description="Restore it to make Works use it again.">
            <Button size={28} variant="secondary" disabled={busy} onClick={() => void restore()}>
              Restore
            </Button>
          </Row>
        </PaneCard>
      ) : null}
      <PaneCard title="Delete">
        <Row label="Delete memory" description={DELETE_MEMORY_TEXT}>
          <Button size={28} variant="destructive" disabled={busy} onClick={() => void remove()}>
            Delete memory
          </Button>
        </Row>
      </PaneCard>
    </>
  );
}

export function MemoryDetailPage({ id }: { id: string }) {
  const navigate = useNavigate();
  const list = useQuery({ queryKey: ["memories"], queryFn: allMemories });
  const isNew = id === "new";
  const memory = isNew ? undefined : list.data?.find((item) => item.id === id);
  const current = isNew ? "New memory" : memory ? short(memory.content) : "Memory";
  const back = () => void navigate({ to: "/memory" });
  // Simpan, Cancel, dan Delete adalah keputusan sadar: tidak perlu peringatan "belum disimpan".
  const done = () => void navigate({ to: "/memory", ignoreBlocker: true });

  return (
    <>
      <AppToolbar
        title={current}
        trail={
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-callout">
            <IconButton label="Back to Memory" size={28} className="md:hidden" onClick={back}>
              <ArrowLeft aria-hidden="true" />
            </IconButton>
            <Trail crumbs={[{ label: "Memory", onClick: back }, { label: current }]} />
          </nav>
        }
      />
      <PageShell>
        <h1 className="sr-only">{current}</h1>
        {isNew ? (
          <MemoryForm onDone={done} />
        ) : list.isPending || list.isError ? (
          <PaneCard>
            <PaneQuery query={list}>{null}</PaneQuery>
          </PaneCard>
        ) : memory ? (
          <>
            {/* key: isi form ikut memori yang dibuka. */}
            <MemoryForm key={memory.id} memory={memory} onDone={done} />
            <MemoryActions memory={memory} onDone={done} />
          </>
        ) : (
          <PaneCard>
            <PaneBlock className="flex flex-wrap items-center justify-between gap-2">
              <span>This memory no longer exists.</span>
              <Button size={28} variant="secondary" onClick={back}>
                Back to Memory
              </Button>
            </PaneBlock>
          </PaneCard>
        )}
      </PageShell>
    </>
  );
}
