/** Soul, memori, dan riwayat Bot (35.6b, mockup suplemen): Soul disimpan manual, satu baris memori = satu entri, riwayat + Restore, konflik per versi (K5, K6). */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { TriangleAlert } from "lucide-react";
import { BotDocConflict } from "@/components/bots/bot-doc-conflict";
import { Badge, PaneCard, Row } from "@/components/kit";
import { paneInput, paneTextarea, PANE_SELECT, PaneBlock, PaneNote, PaneQuery, StaleNotice } from "@/components/settings/pane-form";
import { SaveError } from "@/components/settings/team-form";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import { botTeamsApi, extractBotApiError, type BotDetailResponse, type BotDoc, type BotDocKind, type BotDocSource, type BotRecord, type BotRevision } from "@/lib/bot-teams-api";
import { confirmAction } from "@/lib/confirm";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<BotDocKind, string> = { soul: "Soul", memory: "Memory" };
const SOURCE_BADGE: Record<BotDocSource, { label: string; tone: "neutral" | "info" | "good" | "warn"; origin: string }> = {
  owner: { label: "You", tone: "neutral", origin: "Added by you" },
  bot_chat: { label: "Chat", tone: "info", origin: "From chat" },
  upkeep: { label: "Upkeep", tone: "good", origin: "Memory upkeep" },
  import: { label: "Import", tone: "neutral", origin: "Imported" },
  undo: { label: "Undo", tone: "warn", origin: "Restored" },
};
const FILTERS = [
  { value: "all", label: "All" },
  { value: "soul", label: "Soul" },
  { value: "memory", label: "Memory" },
];

const ago = (iso?: string) => (iso && !Number.isNaN(Date.parse(iso)) ? formatDistanceToNow(new Date(iso), { addSuffix: true }) : "");
const entryLines = (content: string) => content.split("\n").filter((line) => line.trim());
const describe = (revision: BotRevision) =>
  revision.summary === "initial" || revision.summary === "ensure_boss" ? "Created" : revision.summary || `${KIND_LABEL[revision.doc_kind]} edited`;

/** `mine` = dokumen utuh yang ditolak; `done` membersihkan draf setelah pemilik memilih. */
type Conflict = { kind: BotDocKind; mine: string; summary: string; theirs: BotDoc; done: () => void };

type SoulDraft = { text: string; base: number } | null;
/** Draf Soul hidup selama aplikasi, bukan selama komponen: pindah Team atau menutup halaman Bot tidak membuangnya. */
const soulDrafts = new WeakMap<QueryClient, Map<string, SoulDraft>>();

const PREVIEW = 5;
/** Sama dengan `estimate_tokens` di backend (agent_context/documents.py): perkiraan, bukan tokenizer. */
const estimateTokens = (text: string) => Math.max(1, Math.floor(([...text].length * 2 + 6) / 7));
const LONG_SOUL_TOKENS = 1000;
/** Diumumkan sekali saat batas terlewati; teks tetap, angka hanya di tampilan (tidak berubah tiap ketikan). */
const LONG_SOUL_ANNOUNCE = "Long Soul: about 1,000 tokens or more. It is sent with every message to this bot, so answers cost more and may follow it less closely. You can still save it.";

/** Tombol lipat/buka; hanya ada bila barisnya lebih dari `PREVIEW`. */
function ShowAll({ total, open, onToggle }: { total: number; open: boolean; onToggle: () => void }) {
  if (total <= PREVIEW) return null;
  return (
    <PaneBlock>
      <Button size={24} variant="plain" aria-expanded={open} onClick={onToggle}>
        {open ? "Show less" : `Show all ${total}`}
      </Button>
    </PaneBlock>
  );
}

/** `children` disisipkan di antara Memory dan History (halaman Bot satu halaman). */
export function BotDocs({ bot, docs, children }: { bot: BotRecord; docs: BotDetailResponse["docs"]; children?: ReactNode }) {
  const client = useQueryClient();
  const history = useQuery({ queryKey: ["bot-history", bot.id], queryFn: () => botTeamsApi.botHistory(bot.id), retry: false });
  const soul = docs?.soul?.content ?? "";
  const soulVersion = docs?.soul?.version ?? 0;
  const memory = docs?.memory?.content ?? "";
  const memoryVersion = docs?.memory?.version ?? 0;

  // `base` = versi saat mulai mengetik: muat ulang di belakang layar tidak boleh membuat simpan menimpa diam-diam.
  const drafts = soulDrafts.get(client) ?? new Map<string, SoulDraft>();
  soulDrafts.set(client, drafts);
  const [draft, setDraftState] = useState<SoulDraft>(() => drafts.get(bot.id) ?? null);
  const setDraft = (next: SoulDraft | ((current: SoulDraft) => SoulDraft)) => {
    const value = typeof next === "function" ? next(drafts.get(bot.id) ?? null) : next;
    drafts.set(bot.id, value);
    setDraftState(value);
  };
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<BotDocKind | "history", string>>>({});
  const [conflict, setConflict] = useState<Conflict | null>(null);

  const [allNotes, setAllNotes] = useState(false);
  const [allHistory, setAllHistory] = useState(false);
  // Tombol dinonaktifkan selagi menyimpan lalu barisnya bisa hilang: kembalikan fokus sesudahnya (label pertama yang masih ada).
  const noteInput = useRef<HTMLInputElement>(null);
  const memoryList = useRef<HTMLDivElement>(null);
  const [refocus, setRefocus] = useState<string[] | null>(null);
  useEffect(() => {
    if (busy || conflict || !refocus) return;
    setRefocus(null);
    const buttons = [...(memoryList.current?.querySelectorAll("button") ?? [])];
    const found = refocus.map((label) => buttons.find((button) => button.getAttribute("aria-label") === label)).find(Boolean);
    (found ?? noteInput.current)?.focus();
  }, [busy, conflict, refocus]);

  const refresh = () => Promise.all([["bot-detail", bot.id], ["bot-history", bot.id]].map((queryKey) => client.invalidateQueries({ queryKey })));

  /** Jalankan satu tulisan; `onConflict` menangani 409, galat lain tampil di dekat bagiannya. */
  async function run(key: BotDocKind | "history", action: () => Promise<unknown>, done: () => void, onConflict?: () => Promise<void>) {
    setBusy(true);
    setErrors({});
    try {
      await action();
      await refresh();
      done();
    } catch (error) {
      const stale = error instanceof ApiError && error.code === "doc_version_conflict";
      if (stale && onConflict) await onConflict().catch(() => setErrors({ [key]: "Could not load the newer version. Your text is still here." }));
      else if (stale) {
        await refresh();
        setErrors({ [key]: "It changed in the meantime. Check the latest version and try again." });
      } else setErrors({ [key]: extractBotApiError(error, "Could not save. Your text is still here.") });
    } finally {
      setBusy(false);
    }
  }

  function write(kind: BotDocKind, mine: string, base: number, summary: string, done: () => void) {
    return run(
      kind,
      () => botTeamsApi.saveBotDoc(bot.id, kind, mine, base, summary),
      () => {
        setConflict(null);
        done();
      },
      async () => {
        const latest = await botTeamsApi.getBot(bot.id);
        await refresh();
        setConflict({ kind, mine, summary, done, theirs: latest.docs?.[kind] ?? {} });
      },
    );
  }

  function resolve(choice: "theirs" | "mine") {
    if (!conflict) return;
    const { kind, mine, summary, theirs, done } = conflict;
    const version = theirs.version ?? 0;
    setConflict(null);
    if (choice === "mine") void write(kind, mine, version, summary, done);
    else
      void run(
        kind,
        () => botTeamsApi.saveBotDoc(bot.id, kind, mine, version, summary, true),
        done,
        async () => {
          await refresh();
          setConflict({ ...conflict, theirs: (await botTeamsApi.getBot(bot.id)).docs?.[kind] ?? {} });
        },
      );
  }

  const soulText = draft?.text ?? soul;
  const soulTokens = estimateTokens(soulText);
  const longSoul = soulTokens >= LONG_SOUL_TOKENS;
  const [announce, setAnnounce] = useState("");
  useEffect(() => setAnnounce(longSoul ? LONG_SOUL_ANNOUNCE : ""), [longSoul]);
  const dirty = draft !== null && draft.text !== soul;
  const lines = entryLines(memory);
  // N-9: Soul atau catatan yang belum disimpan ditanyakan dulu sebelum pindah halaman.
  const unsaved = dirty || note.trim() !== "";
  useBlocker({
    disabled: !unsaved,
    enableBeforeUnload: false,
    shouldBlockFn: async ({ current, next }) => {
      if (JSON.stringify([current.pathname, current.search]) === JSON.stringify([next.pathname, next.search])) return false;
      const leave = await confirmAction("Your changes to this bot have not been saved.", { title: "Discard unsaved changes?", confirmLabel: "Discard", destructive: true });
      if (leave) {
        setDraft(null);
        setNote("");
      }
      return !leave;
    },
  });
  const origins = new Map((history.data?.entries ?? []).map((entry) => [entry.text, entry]));

  function saveSoul() {
    if (!draft) return;
    const sent = draft.text;
    void write("soul", sent, draft.base, "Soul edited", () => setDraft((current) => (current?.text === sent ? null : current)));
  }

  function addNote() {
    const text = note.trim();
    if (!text) return;
    noteInput.current?.focus();
    const before = memory.replace(/\n+$/, "");
    void write("memory", before ? `${before}\n${text}` : text, memoryVersion, "Added 1 memory", () => setNote((current) => (current.trim() === text ? "" : current)));
  }

  function forget(index: number) {
    setRefocus([lines[index], lines[index + 1], lines[index - 1]].filter(Boolean).map((line) => `Forget: ${line}`));
    let seen = -1;
    const next = memory.split("\n").filter((line) => !line.trim() || ++seen !== index);
    void write("memory", next.join("\n"), memoryVersion, "Forgot 1 memory", () => {});
  }

  const revisions = (history.data?.revisions ?? []).filter((revision) => filter === "all" || revision.doc_kind === filter);
  const firstNote = allNotes ? 0 : Math.max(0, lines.length - PREVIEW);
  const currentVersion: Record<BotDocKind, number> = { soul: soulVersion, memory: memoryVersion };
  const soulSaved = history.data?.revisions.find((revision) => revision.doc_kind === "soul" && revision.version === soulVersion);
  const theirsSource = conflict && history.data?.revisions.find((revision) => revision.doc_kind === conflict.kind && revision.version === conflict.theirs.version)?.source;

  return (
    <>
      <PaneCard title="Soul">
        <PaneNote>Who this bot is. Added to its instructions in every chat.</PaneNote>
        <PaneBlock>
          <textarea
            aria-label="Soul"
            className={cn(paneTextarea, "min-h-40")}
            placeholder="Who is this bot and how should it work?"
            value={soulText}
            maxLength={65536}
            onChange={(event) => setDraft(event.target.value === soul ? null : { text: event.target.value, base: draft?.base ?? soulVersion })}
          />
          <p aria-live="polite" className="sr-only">
            {announce}
          </p>
          {longSoul ? (
            <div className="mt-2 flex gap-2 rounded-md border-hairline bg-surface-2 px-2.5 py-2 text-footnote leading-[1.45] text-foreground">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-status-warning-text" />
              <span>
                <b className="font-semibold">Long Soul: about {soulTokens.toLocaleString("en-US")} tokens.</b> It is sent with every message to this bot, so answers cost more and may follow it less closely. You can still save it.
              </span>
            </div>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-footnote text-muted-foreground">
              {dirty
                ? `Unsaved changes${longSoul ? ` · about ${soulTokens.toLocaleString("en-US")} tokens` : ""}`
                : !soul
                  ? "Empty · the bot uses its role only"
                  : [`Version ${soulVersion}`, `saved ${soulSaved?.source === "owner" ? "by you, " : ""}${ago(docs?.soul?.updated_at)}`].join(" · ")}
            </span>
            <span className="ml-auto flex gap-1.5">
              <Button size={24} variant="plain" disabled={!dirty || busy} onClick={() => setDraft(null)}>
                Discard
              </Button>
              <Button size={24} variant="primary" disabled={!dirty || busy} onClick={saveSoul}>
                Save
              </Button>
            </span>
          </div>
        </PaneBlock>
        <SaveError message={errors.soul} />
      </PaneCard>

      <PaneCard title="Memory">
        <PaneNote>Only {bot.name} reads this. Other teams never see it.</PaneNote>
        <PaneBlock>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              addNote();
            }}
          >
            <input ref={noteInput} aria-label="New memory" className={paneInput} placeholder="Add something to remember" maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
            <Button size={24} variant="secondary" type="submit" disabled={!note.trim() || busy}>
              Add
            </Button>
          </form>
        </PaneBlock>
        {lines.length === 0 ? <PaneNote>Nothing remembered yet. Add a note above.</PaneNote> : null}
        <div ref={memoryList}>
        {lines.slice(firstNote).map((line, shown) => {
          const index = firstNote + shown;
          const origin = origins.get(line);
          return (
            <Row
              key={`${index}:${line}`}
              label={<span className="break-words whitespace-pre-wrap">{line}</span>}
              description={origin ? `${SOURCE_BADGE[origin.source].origin} · ${ago(origin.created_at)}` : undefined}
            >
              <Button size={24} variant="plain" className="text-destructive-text" disabled={busy} aria-label={`Forget: ${line}`} onClick={() => forget(index)}>
                Forget
              </Button>
            </Row>
          );
        })}
        </div>
        <ShowAll total={lines.length} open={allNotes} onToggle={() => setAllNotes((open) => !open)} />
        <SaveError message={errors.memory} />
      </PaneCard>

      {children}

      <PaneCard
        title="History"
        actions={<Select aria-label="Show history for" className={PANE_SELECT} value={filter} options={FILTERS} onValueChange={setFilter} />}
      >
        <PaneNote>Sources: You, Chat, Upkeep, Import, Undo.</PaneNote>
        <StaleNotice query={history} />
        <PaneQuery query={history.data ? { isPending: false, isError: false, error: null } : history}>
          {revisions.length === 0 ? <PaneNote>No changes yet.</PaneNote> : null}
          <div>
            {revisions.slice(0, allHistory ? undefined : PREVIEW).map((revision) => {
              const badge = SOURCE_BADGE[revision.source];
              const current = revision.version === currentVersion[revision.doc_kind];
              const name = `${KIND_LABEL[revision.doc_kind]} version ${revision.version}`;
              return (
                <Row key={name} label={describe(revision)} description={`${name} · ${ago(revision.created_at)}`}>
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                  {current ? (
                    <Badge>Current</Badge>
                  ) : (
                    <Button
                      size={24}
                      variant="plain"
                      disabled={busy}
                      aria-label={`Restore ${name}`}
                      onClick={() => void run("history", () => botTeamsApi.restoreBotDoc(bot.id, revision.doc_kind, revision.version, currentVersion[revision.doc_kind]), () => {})}
                    >
                      Restore
                    </Button>
                  )}
                </Row>
              );
            })}
          </div>
          <ShowAll total={revisions.length} open={allHistory} onToggle={() => setAllHistory((open) => !open)} />
        </PaneQuery>
        <SaveError message={errors.history} />
      </PaneCard>

      {conflict ? (
        <BotDocConflict
          title={`${KIND_LABEL[conflict.kind]} changed while you were editing`}
          saved={ago(conflict.theirs.updated_at)}
          theirsTitle={theirsSource ? `Theirs · from ${SOURCE_BADGE[theirsSource].label.toLowerCase()}` : "Theirs · saved"}
          theirs={conflict.theirs.content ?? ""}
          mine={conflict.mine}
          busy={busy}
          onCancel={() => setConflict(null)}
          onResolve={resolve}
        />
      ) : null}
    </>
  );
}
