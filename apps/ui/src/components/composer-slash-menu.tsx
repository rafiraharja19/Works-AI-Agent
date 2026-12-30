import { useEffect } from "react";
import { UnstyledButton } from "@/components/ui/unstyled";
import { MENU_GROUPS, type MenuItem } from "@/lib/composer-commands";
import { cn } from "@/lib/utils";

/** Menu `/` (38.2b1): baris 34 px berikon, berkelompok bila belum mencari, yang tidak bisa dipilih redup dengan alasannya. */
export function ComposerSlashMenu({
  id,
  items,
  active,
  grouped,
  onHover,
  onSelect,
}: {
  id: string;
  items: MenuItem[];
  active: number;
  grouped: boolean;
  onHover: (index: number) => void;
  onSelect: (item: MenuItem) => void;
}) {
  useEffect(() => {
    document.getElementById(`${id}-option-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [id, active]);

  const row = (item: MenuItem, index: number) => {
    const { command, disabled } = item;
    return (
      <UnstyledButton
        id={`${id}-option-${index}`}
        key={command.id}
        type="button"
        role="option"
        aria-selected={index === active}
        aria-disabled={disabled ? true : undefined}
        // Fokus tetap di editor saat diklik.
        onMouseDown={(event) => event.preventDefault()}
        onMouseEnter={() => (disabled ? undefined : onHover(index))}
        onClick={() => onSelect(item)}
        className={cn(
          "flex h-8.5 w-full shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-body",
          index === active ? "bg-accent-soft" : null,
          disabled ? "cursor-default text-muted-foreground" : "text-foreground",
        )}
      >
        <command.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <b className="max-w-1/2 shrink-0 truncate font-semibold">{command.group === "works" ? command.name : command.name.replace(/^\//, "")}</b>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{command.description}</span>
        {disabled ? <span className="shrink-0 rounded-md border-hairline px-1.5 text-caption text-muted-foreground">{disabled}</span> : null}
      </UnstyledButton>
    );
  };

  return (
    <div className="absolute bottom-full left-0 mb-2 w-full overflow-hidden rounded-xl border-hairline bg-surface shadow-popover">
      <div id={id} role="listbox" aria-label="Type / for quick commands" className="flex max-h-75 flex-col overflow-y-auto p-1.5">
        {grouped
          ? MENU_GROUPS.map(([group, label]) => {
              const rows = items.flatMap((item, index) => (item.command.group === group ? [row(item, index)] : []));
              if (!rows.length) return null;
              return (
                <div key={group} role="group" aria-labelledby={`${id}-${group}`} className="flex shrink-0 flex-col">
                  <div id={`${id}-${group}`} role="presentation" className="px-2.5 pb-1 pt-2 text-caption font-semibold text-muted-foreground">
                    {label}
                  </div>
                  {rows}
                </div>
              );
            })
          : items.map(row)}
      </div>
      {items.length === 0 ? (
        <p role="status" className="px-4 pb-4 pt-3 text-center text-body text-muted-foreground">No command matches</p>
      ) : (
        <p aria-hidden className="border-t border-border px-3.5 py-1.5 text-caption text-muted-foreground">Type to filter · ↑↓ to move · Enter to choose · Esc to close</p>
      )}
    </div>
  );
}
