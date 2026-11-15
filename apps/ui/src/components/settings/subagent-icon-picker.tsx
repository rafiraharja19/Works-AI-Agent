import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SubagentAvatar } from "@/components/ui/subagent-avatar";
import { UnstyledButton } from "@/components/ui/unstyled";
import { cn } from "@/lib/utils";
import iconData from "@/lib/subagent-icons.json";

const COLUMNS = 10; // mockup `.ig`: 10 kolom × 28 px
// Label dari mockup L0.2 (`amber` tampil "Orange"); kelas = warna isi + cincin terpilih per tint.
const TINTS: Record<string, { label: string; swatch: string }> = {
  neutral: { label: "Neutral", swatch: "bg-muted-foreground ring-muted-foreground" },
  blue: { label: "Blue", swatch: "bg-accent ring-accent" },
  green: { label: "Green", swatch: "bg-status-success ring-status-success" },
  amber: { label: "Orange", swatch: "bg-status-warning ring-status-warning" },
  violet: { label: "Violet", swatch: "bg-status-pro ring-status-pro" },
};

type Props = { open: boolean; name: string; icon: string; tint: string; onCancel: () => void; onDone: (icon: string, tint: string) => void };

/** Pemilih ikon + tint subagen (mockup L0.2 permukaan 9). Pilihan baru berlaku setelah "Done"; Esc/Cancel membuang. */
export function SubagentIconPicker({ open, name, icon, tint, onCancel, onDone }: Props) {
  const [draftIcon, setDraftIcon] = useState(icon);
  const [draftTint, setDraftTint] = useState(tint);
  const [focused, setFocused] = useState(0);
  const cells = useRef<(HTMLButtonElement | null)[]>([]);
  const icons = iconData.icons;
  useEffect(() => {
    if (!open) return;
    setDraftIcon(icon);
    setDraftTint(tint);
    setFocused(Math.max(0, icons.indexOf(icon)));
  }, [open, icon, tint, icons]);

  function move(event: KeyboardEvent, index: number) {
    const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS };
    let next = index + (step[event.key] ?? 0);
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = icons.length - 1;
    else if (!(event.key in step)) return;
    event.preventDefault();
    if (next < 0 || next >= icons.length) return;
    setFocused(next);
    cells.current[next]?.focus();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Choose icon</DialogTitle>
          <DialogDescription>Shown on the subagent card and in the profile list.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Icon" className="grid grid-cols-[repeat(10,28px)] gap-1">
          {icons.map((id, index) => {
            const on = id === draftIcon;
            return (
              <UnstyledButton
                key={id}
                ref={(node) => {
                  cells.current[index] = node;
                }}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={id}
                tabIndex={index === focused ? 0 : -1}
                onFocus={() => setFocused(index)}
                onKeyDown={(event) => move(event, index)}
                onClick={() => setDraftIcon(id)}
                className="cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
              >
                <SubagentAvatar name={id} icon={id} tint={on ? draftTint : "neutral"} className={cn("size-7", on ? "ring-1 ring-current" : "bg-transparent hover:bg-surface")} />
              </UnstyledButton>
            );
          })}
        </div>
        <div>
          <p id="subagent-tint-label" className="mb-2 text-footnote text-muted-foreground">Tint</p>
          <div role="radiogroup" aria-labelledby="subagent-tint-label" className="flex items-center gap-2.5">
            {iconData.tints.map((id) => (
              <UnstyledButton
                key={id}
                type="button"
                role="radio"
                aria-checked={id === draftTint}
                aria-label={TINTS[id]?.label ?? id}
                onClick={() => setDraftTint(id)}
                className={cn("size-6 cursor-pointer rounded-full ring-offset-2 ring-offset-background focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent", TINTS[id]?.swatch, id === draftTint && "ring-2")}
              />
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2.5 rounded-lg border-[0.5px] border-border bg-surface px-2.5 py-2">
          <SubagentAvatar name={name || "Preview"} icon={draftIcon} tint={draftTint} className="size-8" />
          <div className="min-w-0">
            <p className="truncate text-callout">{name || "Untitled"}</p>
            <p className="text-footnote text-muted-foreground">Preview on the Session rail</p>
          </div>
        </div>
        <DialogFooter>
          <Button size="sm" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => onDone(draftIcon, draftTint)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
