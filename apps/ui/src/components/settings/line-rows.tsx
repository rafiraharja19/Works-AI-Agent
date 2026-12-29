/** Baris MEMORY Bot dan catatan Team (31e.11b3): satu baris = satu entri dengan menu ⋯. Tanpa Until, "In profile", dan History per baris. */

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Pin } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { Row } from "@/components/kit";
import { paneInput, paneTextarea, PaneBlock, PaneNote, PaneQuery, StaleNotice } from "@/components/settings/pane-form";
import { SaveError } from "@/components/settings/team-form";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";
import { ApiError } from "@/lib/api";
import { botTeamsApi, extractBotApiError, type LineKind, type MemoryLine } from "@/lib/bot-teams-api";
import { confirmAction } from "@/lib/confirm";

export const PREVIEW = 5;

/** Tombol lipat/buka; hanya ada bila barisnya lebih dari `PREVIEW`. */
export function ShowAll({ total, open, onToggle }: { total: number; open: boolean; onToggle: () => void }) {
  if (total <= PREVIEW) return null;
  return (
    <PaneBlock>
      <Button size={24} variant="plain" aria-expanded={open} onClick={onToggle}>
        {open ? "Show less" : `Show all ${total}`}
      </Button>
    </PaneBlock>
  );
}

const COPY = {
  bot: { add: "New memory", placeholder: "Add something to remember", empty: "Nothing remembered yet. Add a note below.", forget: "Forget" },
  team: { add: "New note", placeholder: "Add a note", empty: "No notes yet. Add one below.", forget: "Delete…" },
};
const MAX_CHARS = 1000;
const CHANGED = "This was changed somewhere else, so nothing was saved. The list is up to date now; check it and try again.";
const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, " ");
const more = (text: string) => `More: ${text}`;

/** `version` = versi saat mulai mengubah: muat ulang di belakang layar tidak boleh membuat simpan menimpa diam-diam. */
type Editing = { line: MemoryLine; text: string; version: number };

export function LineRows({ kind, id, describe }: { kind: LineKind; id: string; describe?: (line: MemoryLine) => string | undefined }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["bot-lines", kind, id], queryFn: () => botTeamsApi.lines(kind, id), retry: false, staleTime: 0 });
  const copy = COPY[kind];
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // N-9: ketikan yang belum disimpan ditanyakan dulu sebelum pindah halaman.
  useUnsavedPrompt(note.trim() !== "" || (editing !== null && editing.text !== editing.line.text));

  // Menu nonaktif selagi menyimpan dan barisnya bisa berganti: kembalikan fokus sesudahnya (label pertama yang masih ada).
  const list = useRef<HTMLDivElement>(null);
  const addInput = useRef<HTMLInputElement>(null);
  const toEditor = useRef(false);
  const [refocus, setRefocus] = useState<string[] | null>(null);
  useEffect(() => {
    if (busy || !refocus) return;
    setRefocus(null);
    const buttons = [...(list.current?.querySelectorAll("button") ?? [])];
    const found = refocus.map((label) => buttons.find((button) => button.getAttribute("aria-label") === label)).find(Boolean);
    (found ?? addInput.current)?.focus();
  }, [busy, refocus]);

  const lines = query.data?.lines ?? [];
  const version = query.data?.version ?? 0;

  const reload = () =>
    Promise.all([["bot-lines", kind, id], kind === "bot" ? ["bot-detail", id] : ["bot-team", id], ...(kind === "bot" ? [["bot-history", id]] : [])].map((queryKey) => client.invalidateQueries({ queryKey })));

  /** Satu tulisan. Baris yang sudah berubah atau hilang: muat ulang dan katakan, jangan menimpa. */
  async function run(action: () => Promise<unknown>, done: () => void, stale?: () => void) {
    setBusy(true);
    setError("");
    try {
      await action();
      await reload();
      done();
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : undefined;
      if (code === "doc_version_conflict" || code === "line_not_found") {
        await reload();
        stale?.();
        setError(CHANGED);
      } else setError(extractBotApiError(failure, "Could not save. Your text is still here."));
    } finally {
      setBusy(false);
    }
  }

  function add() {
    const text = note.trim();
    if (!text) return;
    addInput.current?.focus();
    void run(
      () => botTeamsApi.saveLine(kind, id, null, text, version),
      () => setNote((current) => (current.trim() === text ? "" : current)),
    );
  }

  function save() {
    if (!editing) return;
    const { line, text } = editing;
    const next = text.trim();
    if (!next || next === line.text) return cancel();
    void run(
      () => botTeamsApi.saveLine(kind, id, line.key, next, editing.version),
      () => {
        setEditing(null);
        setRefocus([more(next), more(line.text)]);
      },
      () => {
        const latest = client.getQueryData<typeof query.data>(["bot-lines", kind, id]);
        if (latest?.lines.some((item) => item.key === line.key)) setEditing({ line, text, version: latest.version });
        else {
          // Barisnya hilang: draf pindah ke kotak tambah, bukan dibuang.
          setEditing(null);
          setNote((current) => (current.trim() ? `${current} ${next}` : next));
          addInput.current?.focus();
        }
      },
    );
  }

  function cancel() {
    if (!editing) return;
    setRefocus([more(editing.line.text)]);
    setEditing(null);
  }

  async function forget(line: MemoryLine, index: number) {
    const seen = version;
    // Catatan Team tidak punya riwayat, jadi ditanyakan dulu; baris Bot bisa dipulihkan dari History.
    if (kind === "team" && !(await confirmAction("The note is removed for every bot in this team. This cannot be undone.", { title: "Delete note?", confirmLabel: "Delete", destructive: true }))) return;
    const after = [lines[index + 1], lines[index - 1]].filter(Boolean).map((item) => more(item.text));
    void run(
      () => botTeamsApi.forgetLine(kind, id, line.key, seen),
      () => setRefocus(after),
    );
  }

  function pin(line: MemoryLine) {
    setRefocus([more(line.text)]);
    void run(
      () => botTeamsApi.pinLine(kind, id, line.key, !line.pinned),
      () => {},
    );
  }

  // Baris yang sedang diubah tetap tampil walau sudah hilang dari server, sampai pemilik memutuskan.
  const shownLines = editing && !lines.some((line) => line.key === editing.line.key) ? [...lines, editing.line] : lines;
  const editAt = editing ? shownLines.findIndex((line) => line.key === editing.line.key) : -1;
  const first = all ? 0 : Math.max(0, shownLines.length - PREVIEW);

  return (
    <>
      <StaleNotice query={query} />
      <PaneQuery query={query.data ? { isPending: false, isError: false, error: null } : query}>
        {shownLines.length === 0 ? <PaneNote>{copy.empty}</PaneNote> : null}
        <div ref={list}>
          {shownLines.map((line, index) => {
            if (index === editAt && editing)
              return (
                <PaneBlock key="editing">
                  <textarea
                    aria-label={`Edit: ${editing.line.text}`}
                    className={paneTextarea}
                    autoFocus
                    maxLength={MAX_CHARS}
                    value={editing.text}
                    onChange={(event) => setEditing({ ...editing, text: oneLine(event.target.value) })}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing) return;
                      if (event.key === "Enter") {
                        event.preventDefault();
                        if (!busy) save();
                      } else if (event.key === "Escape") {
                        event.preventDefault();
                        event.stopPropagation();
                        cancel();
                      }
                    }}
                  />
                  {line.pinned ? (
                    <p className="mt-2 flex items-center gap-1.5 text-footnote text-muted-foreground">
                      <Pin aria-hidden="true" className="icon-sm" />
                      Pinned. The pin stays on the new text.
                    </p>
                  ) : null}
                  <div className="mt-2 flex justify-end gap-1.5">
                    <Button size={24} variant="plain" disabled={busy} onClick={cancel}>
                      Cancel
                    </Button>
                    <Button size={24} variant="primary" disabled={busy || !editing.text.trim()} onClick={save}>
                      Save changes
                    </Button>
                  </div>
                </PaneBlock>
              );
            if (index < first) return null;
            const about = describe?.(line);
            return (
              <Row
                key={`${index}:${line.key}`}
                label={<span className="break-words whitespace-pre-wrap">{line.text}</span>}
                description={
                  line.pinned || about ? (
                    <span className="flex flex-wrap items-center gap-2">
                      {line.pinned ? (
                        <span className="flex items-center gap-1">
                          <Pin aria-hidden="true" className="icon-sm" />
                          <span>Pinned</span>
                        </span>
                      ) : null}
                      {about ? <span>{about}</span> : null}
                    </span>
                  ) : undefined
                }
              >
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton size={28} label={more(line.text)} disabled={busy}>
                      <MoreHorizontal />
                    </IconButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    onCloseAutoFocus={(event) => {
                      // Edit…: fokus sudah di kotak ubah, jangan dikembalikan ke tombol yang hilang.
                      if (toEditor.current) event.preventDefault();
                      toEditor.current = false;
                    }}
                  >
                    <DropdownMenuItem onSelect={() => pin(line)}>{line.pinned ? "Unpin" : "Pin"}</DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        toEditor.current = true;
                        setError("");
                        setEditing({ line, text: line.text, version });
                      }}
                    >
                      Edit…
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive-text focus:bg-status-danger-bg focus:text-destructive-text" onSelect={() => void forget(line, index)}>
                      {copy.forget}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </Row>
            );
          })}
        </div>
        <ShowAll total={shownLines.length} open={all} onToggle={() => setAll((open) => !open)} />
        <PaneBlock>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              add();
            }}
          >
            <input ref={addInput} aria-label={copy.add} className={paneInput} placeholder={copy.placeholder} maxLength={MAX_CHARS} value={note} onChange={(event) => setNote(event.target.value)} />
            <Button size={24} variant="secondary" type="submit" disabled={!note.trim() || busy}>
              Add
            </Button>
          </form>
        </PaneBlock>
      </PaneQuery>
      <SaveError message={error} />
    </>
  );
}
