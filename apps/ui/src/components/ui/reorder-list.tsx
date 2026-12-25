import * as React from "react";
import { GripVertical } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { UnstyledButton } from "@/components/ui/unstyled";
import { notify } from "@/lib/notify";
import { NO_MOTION, TWEEN_BASE } from "@/lib/motion";

export interface ReorderListProps<T> {
  items: T[];
  getId: (item: T) => string;
  /** Nama item untuk pengumuman layar dan label pegangan. */
  getLabel: (item: T) => string;
  /** Isi baris di kanan pegangan dan nomor. */
  renderItem: (item: T, index: number) => React.ReactNode;
  /** Simpan otomatis: dipanggil sekali per urutan baru (saat dilepas) dan lagi dengan urutan lama saat Undo. */
  onReorder: (next: T[]) => void;
  /** Nama daftar (aria-label). */
  label: string;
  /** Teks toast Undo. */
  undoMessage?: string;
  className?: string;
  /** Di dalam kartu K1 (36.11b): garis menjorok 20 px, baris boleh dua baris teks, tanpa nomor. */
  inset?: boolean;
}

const HINT = "Drag the handle, or focus it and press Space to pick up.";

function move<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Daftar yang bisa diurutkan: seret pegangan (pointer) atau keyboard (Space ambil, panah pindah, Space lepas, Esc batal). Belum dipasang ke pane (L3.11). */
export function ReorderList<T>({ items, getId, getLabel, renderItem, onReorder, label, undoMessage = "Order updated", className, inset }: ReorderListProps<T>) {
  const reduce = useReducedMotion();
  const [draft, setDraft] = React.useState<T[] | null>(null);
  const [grabbedId, setGrabbedId] = React.useState<string | null>(null);
  const [live, setLive] = React.useState(HINT);
  const draftRef = React.useRef<T[] | null>(null);
  const rows = React.useRef(new Map<string, HTMLElement>());
  const hintId = React.useId();

  const shown = draft ?? items;
  const setBoth = (next: T[] | null) => {
    draftRef.current = next;
    setDraft(next);
  };
  const where = (list: T[], id: string) => `position ${list.findIndex((x) => getId(x) === id) + 1} of ${list.length}`;
  const nameOf = (id: string) => {
    const item = items.find((x) => getId(x) === id);
    return item ? getLabel(item) : id;
  };

  const grab = (id: string) => {
    setGrabbedId(id);
    setBoth(items);
    setLive(`Picked up ${nameOf(id)}, ${where(items, id)}. Use the arrow keys to move, Space to drop, Escape to cancel.`);
  };
  const moveTo = (id: string, to: number) => {
    const cur = draftRef.current ?? items;
    const from = cur.findIndex((x) => getId(x) === id);
    const target = Math.max(0, Math.min(cur.length - 1, to));
    if (from < 0 || from === target) return;
    const next = move(cur, from, target);
    setBoth(next);
    setLive(`${nameOf(id)} moved to ${where(next, id)}.`);
  };
  const end = () => {
    setGrabbedId(null);
    setBoth(null);
  };
  const drop = (id: string) => {
    const next = draftRef.current ?? items;
    const changed = next.some((x, i) => getId(x) !== getId(items[i]));
    end();
    if (!changed) return setLive(`${nameOf(id)} dropped, position unchanged.`);
    setLive(`${nameOf(id)} dropped at ${where(next, id)}.`);
    const previous = items;
    onReorder(next);
    notify.undo(undoMessage, {
      label: "Undo",
      onClick: () => {
        onReorder(previous);
        setLive("Order restored.");
      },
    });
  };
  const cancel = (id: string) => {
    const name = nameOf(id);
    const pos = where(items, id);
    end();
    setLive(`Reorder cancelled. ${name} returned to ${pos}.`);
  };

  const onKeyDown = (event: React.KeyboardEvent, id: string) => {
    if (event.key === " ") {
      event.preventDefault();
      return grabbedId === id ? drop(id) : grab(id);
    }
    if (grabbedId !== id) return;
    const idx = (draftRef.current ?? items).findIndex((x) => getId(x) === id);
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      moveTo(id, idx + (event.key === "ArrowUp" ? -1 : 1));
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel(id);
    }
  };

  const onPointerDown = (event: React.PointerEvent<HTMLElement>, id: string) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    grab(id);
  };
  const onPointerMove = (event: React.PointerEvent, id: string) => {
    if (grabbedId !== id) return;
    const cur = draftRef.current ?? items;
    let to = cur.length - 1;
    for (let i = 0; i < cur.length; i++) {
      const rect = rows.current.get(getId(cur[i]))?.getBoundingClientRect();
      if (rect && event.clientY < rect.top + rect.height / 2) {
        to = i;
        break;
      }
    }
    moveTo(id, to);
  };

  return (
    <div className={className}>
      <ul aria-label={label} className="m-0 list-none p-0">
        {shown.map((item, index) => {
          const id = getId(item);
          const grabbed = grabbedId === id;
          return (
            <motion.li
              key={id}
              ref={(node) => {
                if (node) rows.current.set(id, node);
                else rows.current.delete(id);
              }}
              layout="position"
              transition={reduce ? NO_MOTION : TWEEN_BASE}
              data-grabbed={grabbed || undefined}
              className={
                grabbed
                  ? "relative z-(--z-raised) -mx-1 my-0.5 flex h-10 items-center gap-2.5 rounded-xl border-[1.5px] border-accent bg-background pl-1.5 pr-2.5 text-body shadow-popover"
                  : inset
                    ? "relative mx-5 flex min-h-11 items-center gap-2.5 border-t border-border py-[9px] text-callout first:border-t-0"
                    : "relative flex h-10 items-center gap-2.5 border-t border-border pl-1.5 pr-2.5 text-body first:border-t-0"
              }
            >
              <UnstyledButton
                type="button"
                aria-label={`Reorder ${getLabel(item)}`}
                aria-pressed={grabbed}
                aria-describedby={hintId}
                onKeyDown={(event) => onKeyDown(event, id)}
                onKeyUp={(event) => event.key === " " && event.preventDefault()}
                onBlur={() => grabbed && cancel(id)}
                onPointerDown={(event) => onPointerDown(event, id)}
                onPointerMove={(event) => onPointerMove(event, id)}
                onPointerUp={() => grabbed && drop(id)}
                onPointerCancel={() => grabbed && cancel(id)}
                className={`inline-flex h-7 w-[22px] shrink-0 cursor-grab touch-none items-center justify-center rounded-md ${
                  grabbed ? "bg-accent-soft text-accent" : "text-muted-foreground"
                }`}
              >
                <GripVertical className="icon-md" aria-hidden="true" />
              </UnstyledButton>
              {inset ? null : <span className="w-4 text-right text-footnote text-muted-foreground">{index + 1}</span>}
              <div className="flex min-w-0 flex-1 items-center gap-2.5">{renderItem(item, index)}</div>
            </motion.li>
          );
        })}
      </ul>
      <span id={hintId} className="sr-only">
        {HINT}
      </span>
      <div role="status" aria-live="polite" className={`flex items-center gap-1.5 border-t border-border py-2 text-footnote text-muted-foreground ${inset ? "mx-5" : "px-3.5"}`}>
        {live}
      </div>
    </div>
  );
}
