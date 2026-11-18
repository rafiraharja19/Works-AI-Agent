import { UnstyledButton } from "@/components/ui/unstyled";
import type { SteerNote } from "@/lib/steer-store";

/** Strip "1 note waiting" di atas composer (mockup 14c-0): catatan steer yang belum disisipkan bisa diubah atau dihapus. */
export function ChatSteerStrip({ notes, onEdit, onRemove }: { notes: readonly SteerNote[]; onEdit: (note: SteerNote) => void; onRemove: (note: SteerNote) => void }) {
  const waiting = notes.filter((note) => note.state === "waiting");
  if (waiting.length === 0) return null;
  return (
    <ul aria-label="Notes waiting" data-steer-strip="" className="mx-auto flex w-full max-w-(--chat-column-width) flex-col gap-1 px-4 pb-2">
      {waiting.map((note, index) => (
        <li key={note.id} className="flex items-center justify-between gap-2 rounded-md bg-surface-2 px-3 py-1 text-footnote text-muted-foreground">
          <span className="min-w-0 truncate">{waiting.length === 1 ? "1 note waiting" : `Note ${index + 1} of ${waiting.length} waiting`}</span>
          <span className="flex shrink-0 gap-1">
            <UnstyledButton type="button" data-hit className="rounded px-2 py-0.5 text-footnote text-foreground hover:bg-foreground/10" onClick={() => onEdit(note)}>
              Edit
            </UnstyledButton>
            <UnstyledButton type="button" data-hit className="rounded px-2 py-0.5 text-footnote text-foreground hover:bg-foreground/10" onClick={() => onRemove(note)}>
              Remove
            </UnstyledButton>
          </span>
        </li>
      ))}
    </ul>
  );
}
