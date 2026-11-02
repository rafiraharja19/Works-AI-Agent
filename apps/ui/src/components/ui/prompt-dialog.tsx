import * as React from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Pengganti `window.prompt` (apple-design.md §4): dialog satu kolom teks; Enter mengirim, Esc membatalkan. */
type PromptDialogProps = {
  open: boolean;
  title: string;
  description?: string;
  label: string;
  initialValue?: string;
  confirmLabel?: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
};

export function PromptDialog({ open, title, description, label, initialValue = "", confirmLabel = "OK", onSubmit, onCancel }: PromptDialogProps) {
  const [value, setValue] = React.useState(initialValue);
  React.useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);
  const trimmed = value.trim();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent>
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
              className="mt-1 h-8 w-full rounded-md border border-border bg-background px-3 text-body text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          <DialogFooter className="mt-4">
            <Button type="button" variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={!trimmed}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
