import { formatShortcut, listShortcuts } from "@/hooks/use-shortcut";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export function ShortcutHelpDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const shortcuts = open ? listShortcuts().filter((shortcut) => shortcut.description) : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <DialogDescription>Use these shortcuts for primary Works actions.</DialogDescription>
        <ul className="space-y-2" aria-label="Keyboard shortcuts">
          {shortcuts.map((shortcut, index) => (
            <li
              key={`${shortcut.scope}-${shortcut.combo}-${index}`}
              className="flex items-center justify-between gap-4 rounded-lg bg-surface-2/60 px-3 py-2 text-body"
            >
              <span>{shortcut.description}</span>
              <kbd className="shrink-0 rounded border border-border bg-background px-1.5 py-0.5 font-mono text-footnote text-foreground">
                {formatShortcut(shortcut.combo)}
              </kbd>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
