import { listShortcuts } from "@/hooks/use-shortcut";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";

function displayShortcut(combo: string) {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
  return combo
    .split("+")
    .map((key) => {
      if (key === "mod") return mac ? "⌘" : "Ctrl";
      if (key === "shift") return "Shift";
      if (key === "escape") return "Esc";
      return key.toUpperCase();
    })
    .join(mac ? "" : " + ");
}

export function ShortcutHelpDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const shortcuts = open ? listShortcuts().filter((shortcut) => shortcut.description) : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogTitle>{t("bot.shortcutHelpTitle")}</DialogTitle>
        <DialogDescription>{t("bot.shortcutHelpDescription")}</DialogDescription>
        <ul className="space-y-2" aria-label={t("bot.shortcutHelpTitle")}>
          {shortcuts.map((shortcut) => (
            <li
              key={shortcut.combo}
              className="flex items-center justify-between gap-4 rounded-lg bg-secondary/60 px-3 py-2 text-sm"
            >
              <span>{shortcut.description}</span>
              <kbd className="shrink-0 rounded border border-border bg-background px-1.5 py-0.5 font-mono text-xs text-foreground">
                {displayShortcut(shortcut.combo)}
              </kbd>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
