import { formatShortcut, listShortcuts } from "@/hooks/use-shortcut";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";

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
