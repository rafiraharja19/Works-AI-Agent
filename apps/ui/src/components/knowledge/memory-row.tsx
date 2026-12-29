import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, MoreHorizontal, Pin } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { Badge, ROW_CLASS, useAction } from "@/components/kit";
import { DELETE_MEMORY_TEXT } from "@/components/knowledge/memory-data";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { Button } from "@/components/ui/button";
import { DateTimeField } from "@/components/ui/date-time-field";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuItemText, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UnstyledButton } from "@/components/ui/unstyled";
import { confirmAction } from "@/lib/confirm";
import { formatDateTime, parseDateTime } from "@/lib/date-time-parts";
import { memoryApi, type Memory } from "@/lib/knowledge-api";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;
const local = (date: Date) => formatDateTime({ year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), hour: date.getHours(), minute: date.getMinutes() });

/** "4 Jan"; tahun hanya bila tanggalnya jauh dari hari ini. */
function dayOf(value: string) {
  const date = new Date(value);
  const year = Math.abs(date.getTime() - Date.now()) > 300 * DAY ? ` ${date.getFullYear()}` : "";
  return `${date.getDate()} ${date.toLocaleDateString("en-US", { month: "short" })}${year}`;
}

function originOf(memory: Memory) {
  if (memory.origin === "owner_approved") return "You approved";
  if (memory.source === "user") return "Added by you";
  if (memory.origin === "owner_said") return "You said";
  return memory.origin === "outside" ? "Works learned" : "Unknown";
}

const SHORT_UNTIL: Array<[string, (date: Date) => void]> = [
  ["1 day", (date) => date.setDate(date.getDate() + 1)],
  ["1 week", (date) => date.setDate(date.getDate() + 7)],
  ["1 month", (date) => date.setMonth(date.getMonth() + 1)],
];

/** Satu ingatan umum: isi, tanda, dan menu ⋯ (31e.11b2). Edit = halaman rincian yang sudah ada. */
export function MemoryRow({ memory, onOpen }: { memory: Memory; onOpen: () => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const [dialog, setDialog] = useState<"until" | "history" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const expires = memory.expires_at ?? null;
  const ended = expires !== null && Date.parse(expires) <= Date.now();

  async function change(action: () => Promise<unknown>) {
    const ok = await run(action);
    if (ok) await Promise.all(["memories", "memories-search", "memory-history"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
    return ok;
  }

  async function remove() {
    if (!(await confirmAction(DELETE_MEMORY_TEXT, { title: "Delete memory?", confirmLabel: "Delete", destructive: true }))) return;
    await change(() => memoryApi.remove(memory.id));
  }

  async function restore(version: Memory) {
    if (!(await change(() => memoryApi.restore(version.id)))) return;
    setDialog(null);
    notify.action("Version restored", { description: `“${version.content}” is current again.`, label: "Undo", onClick: () => void change(() => memoryApi.restore(memory.id)) });
  }

  const untilFor = (add: (date: Date) => void) => {
    const date = new Date();
    add(date);
    return date.toISOString();
  };
  // Dialog dibuka dari menu tanpa DialogTrigger: fokus dikembalikan ke tombol ⋯ baris ini.
  const back = (event: Event) => {
    event.preventDefault();
    trigger.current?.focus();
  };

  return (
    <div className={cn("card-link flex items-center gap-2.5", ROW_CLASS, "py-0")}>
      <UnstyledButton type="button" onClick={onOpen} className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col items-start justify-center gap-0.5 py-[9px] text-left">
        <span className={cn("line-clamp-3 whitespace-pre-wrap break-words font-medium", ended ? "text-muted-foreground" : "text-foreground")}>{memory.content}</span>
        <span className="flex flex-wrap items-center gap-2 text-footnote text-muted-foreground">
          {memory.pinned ? (
            <span className="flex items-center gap-1">
              <Pin aria-hidden="true" className="icon-sm" />
              <span>Pinned</span>
            </span>
          ) : null}
          {memory.in_profile ? <Badge tone="info">In profile</Badge> : null}
          <span>{originOf(memory)}</span>
          {expires ? ended ? <Badge>{`Ended ${dayOf(expires)} · not sent`}</Badge> : <Badge tone="warn">{`Until ${dayOf(expires)}`}</Badge> : null}
          {memory.state === "stale" ? <Badge tone="warn">Not used for a while</Badge> : null}
          {memory.state === "archived" ? <Badge tone="warn">Archived: hidden from Works</Badge> : null}
        </span>
      </UnstyledButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton ref={trigger} size={28} label={`More: ${memory.content}`} disabled={busy}>
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => void change(() => memoryApi.setPinned(memory.id, !memory.pinned))}>{memory.pinned ? "Unpin" : "Pin"}</DropdownMenuItem>
          <DropdownMenuItem onSelect={onOpen}>Edit…</DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <DropdownMenuItemText description={expires ? dayOf(expires) : "No end date"}>Until</DropdownMenuItemText>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem onSelect={() => void change(() => memoryApi.setUntil(memory.id, null))}>
                No end date
                {expires ? null : <Check aria-hidden="true" className="ml-auto" />}
              </DropdownMenuItem>
              {SHORT_UNTIL.map(([label, add]) => (
                <DropdownMenuItem key={label} onSelect={() => void change(() => memoryApi.setUntil(memory.id, untilFor(add)))}>
                  {label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem onSelect={() => setDialog("until")}>Pick a date…</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onSelect={() => setDialog("history")}>{`History (${memory.version_count ?? 1})…`}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive-text focus:bg-status-danger-bg focus:text-destructive-text" onSelect={() => void remove()}>
            Delete…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent aria-describedby={undefined} onCloseAutoFocus={back}>
          <DialogHeader>
            <DialogTitle>{dialog === "until" ? "Keep until" : "History"}</DialogTitle>
          </DialogHeader>
          {dialog === "until" ? (
            <UntilForm initial={expires && !ended ? local(new Date(expires)) : null} busy={busy} onCancel={() => setDialog(null)} onSave={(value) => void change(() => memoryApi.setUntil(memory.id, value)).then((ok) => ok && setDialog(null))} />
          ) : dialog === "history" ? (
            <History id={memory.id} busy={busy} onRestore={(version) => void restore(version)} onClose={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UntilForm({ initial, busy, onSave, onCancel }: { initial: string | null; busy: boolean; onSave: (value: string) => void; onCancel: () => void }) {
  // Bawaan sepekan lagi, sampai akhir hari: memilih tanggal lain di kalender mempertahankan jamnya.
  const [value, setValue] = useState(() => initial ?? `${local(new Date(Date.now() + 7 * DAY)).slice(0, 10)}T23:59`);
  const valid = parseDateTime(value) !== null && value > local(new Date());
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onSave(value);
      }}
    >
      <DateTimeField aria-label="End date and time" value={value} onChange={setValue} min={local(new Date())} />
      <DialogFooter className="mt-4">
        <Button type="button" size={28} variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size={28} variant="primary" disabled={busy || !valid}>
          Set date
        </Button>
      </DialogFooter>
    </form>
  );
}

function History({ id, busy, onRestore, onClose }: { id: string; busy: boolean; onRestore: (version: Memory) => void; onClose: () => void }) {
  const history = useQuery({ queryKey: ["memory-history", id], queryFn: () => memoryApi.history(id), staleTime: 0 });
  return (
    <>
      <div className="max-h-[50vh] overflow-y-auto">
        <PaneQuery query={history}>
          {history.data?.map((version) => (
            <PaneBlock key={version.id} className="flex items-center gap-2 px-0">
              <div className="min-w-0 flex-1">
                <p className={cn("whitespace-pre-wrap break-words text-callout font-medium", version.superseded_at ? "text-muted-foreground" : "text-foreground")}>{version.content}</p>
                <p className="text-footnote text-muted-foreground">{[originOf(version), dayOf(version.created_at), version.superseded_at ? `replaced ${dayOf(version.superseded_at)}` : null].filter(Boolean).join(" · ")}</p>
              </div>
              {version.superseded_at ? (
                <Button size={24} variant="secondary" disabled={busy} onClick={() => onRestore(version)}>
                  Restore
                </Button>
              ) : (
                <Badge tone="good">Current</Badge>
              )}
            </PaneBlock>
          ))}
        </PaneQuery>
      </div>
      <DialogFooter className="mt-4">
        <Button size={28} variant="secondary" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </>
  );
}
