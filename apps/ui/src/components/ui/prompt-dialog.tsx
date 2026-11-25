import * as React from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Pengganti `window.prompt` (works-design.md §8 dan Lampiran A A4): dialog satu kolom teks; Enter mengirim, Esc membatalkan. */
type PromptDialogProps = {
  open: boolean;
  title: string;
  description?: string;
  label: string;
  initialValue?: string;
  confirmLabel?: string;
  /** Cadangan bila elemen yang terakhir fokus sebelum dialog terbuka sudah hilang (mis. butir menu yang menutup): fokus kembali ke sini. */
  returnFocusTo?: React.RefObject<HTMLElement | null>;
  onSubmit: (value: string) => void;
  onCancel: () => void;
};

export function PromptDialog({ open, title, description, label, initialValue = "", confirmLabel = "OK", returnFocusTo, onSubmit, onCancel }: PromptDialogProps) {
  const [value, setValue] = React.useState(initialValue);
  React.useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);
  // Dialog ini terkendali tanpa DialogTrigger, jadi Radix tidak punya sasaran untuk mengembalikan fokus (fokus jatuh ke body). Catat elemen yang terakhir fokus selama dialog tertutup.
  const opener = React.useRef<HTMLElement | null>(null);
  React.useEffect(() => {
    if (open) return;
    const remember = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement) opener.current = event.target;
    };
    document.addEventListener("focusin", remember);
    return () => document.removeEventListener("focusin", remember);
  }, [open]);
  const trimmed = value.trim();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          const target = opener.current?.isConnected ? opener.current : returnFocusTo?.current;
          event.preventDefault();
          target?.focus();
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (trimmed) onSubmit(trimmed);
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className={description ? undefined : "sr-only"}>{description ?? label}</DialogDescription>
          </DialogHeader>
          <label className="mt-4 block text-callout text-muted-foreground">
            {label}
            <input
              autoFocus
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="mt-1 h-8 w-full rounded-md border-hairline bg-background px-3 text-body text-foreground "
            />
          </label>
          <DialogFooter className="mt-4">
            <Button type="button" variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={!trimmed}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
