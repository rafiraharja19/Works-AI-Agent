import { useEffect, useLayoutEffect, useRef } from "react";
import { UnstyledButton } from "@/components/ui/unstyled";
import { ProviderLogo } from "@/components/provider-logo";
import { MENU_GROUPS, type MenuItem } from "@/lib/composer-commands";
import { cn } from "@/lib/utils";

/** Menu `/` (38.2b1): baris 30 px berikon, berkelompok bila belum mencari, yang tidak bisa dipilih redup dengan alasannya. */
/** Tinggi daftar paling banyak; sama dengan `maxHeight` yang dipasang di bawah. */
const LIST_MAX = 264;

export function ComposerSlashMenu({
  id,
  items,
  active,
  grouped,
  models = false,
  onHover,
  onSelect,
}: {
  id: string;
  items: MenuItem[];
  active: number;
  grouped: boolean;
  /** Daftar model (`/model`) di menu yang sama. */
  models?: boolean;
  onHover: (index: number) => void;
  onSelect: (item: MenuItem) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Menu harus muat di layar: di atas komposer bila cukup, kalau tidak di sisi yang ruangnya lebih besar. Diukur tiap render.
  useLayoutEffect(() => {
    const place = () => {
      const panel = panelRef.current!;
      const list = panel.firstElementChild as HTMLElement;
      const anchor = panel.parentElement!.getBoundingClientRect();
      let top = 0;
      let bottom = window.innerHeight;
      for (let e = panel.parentElement!.parentElement; e; e = e.parentElement) {
        if (!/auto|scroll|hidden|clip/.test(getComputedStyle(e).overflowY)) continue;
        const clip = e.getBoundingClientRect();
        top = Math.max(top, clip.top);
        bottom = Math.min(bottom, clip.bottom);
      }
      const chrome = panel.offsetHeight - list.offsetHeight; // kaki menu dan garis tepi
      const above = anchor.top - top - 8; // 8 = jarak ke komposer (mb-2/mt-2)
      const below = bottom - anchor.bottom - 8;
      const side = above >= LIST_MAX + chrome || above >= below ? "top" : "bottom";
      panel.dataset.side = side;
      list.style.maxHeight = `${Math.max(0, Math.min(LIST_MAX, (side === "top" ? above : below) - chrome))}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  });
  useEffect(() => {
    document.getElementById(`${id}-option-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [id, active]);

  const row = (item: MenuItem, index: number) => {
    const { command, disabled, replaces } = item;
    const note = disabled ?? (replaces && `Replaces ${replaces}`);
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
          "flex h-7.5 w-full shrink-0 items-center gap-2 rounded-lg px-2 text-left text-callout",
          index === active ? "bg-accent-soft" : null,
          disabled ? "cursor-default text-muted-foreground" : "text-foreground",
        )}
      >
        {command.providerId ? <ProviderLogo providerId={command.providerId} className="icon-sm" /> : <command.icon className="icon-sm shrink-0 text-muted-foreground" aria-hidden />}
        <b className="max-w-1/2 shrink-0 truncate font-semibold">{command.group === "works" ? command.name : command.name.replace(/^\//, "")}</b>
        <span className="min-w-0 flex-1 truncate text-footnote text-muted-foreground">{command.description}</span>
        {note ? <span className="max-w-1/2 shrink-0 truncate rounded-md border-hairline px-1.5 text-caption text-muted-foreground">{note}</span> : null}
      </UnstyledButton>
    );
  };

  return (
    // Paling lebar 640 px, kecuali ada baris project di bawah composer (New chat): selebar composer supaya baris itu tertutup.
    <div ref={panelRef} data-slash-menu="" className="absolute left-0 w-full max-w-160 in-[:has(>[data-composer-strip])]:max-w-none text-left data-[side=bottom]:top-full data-[side=bottom]:mt-2 data-[side=top]:bottom-full data-[side=top]:mb-2 overflow-hidden rounded-xl border-hairline bg-surface shadow-popover">
      <div id={id} role="listbox" aria-label={models ? "Choose a model" : "Type / for quick commands"} className="flex flex-col overflow-y-auto p-1">
        {grouped
          ? MENU_GROUPS.map(([group, label]) => {
              const rows = items.flatMap((item, index) => (item.command.group === group ? [row(item, index)] : []));
              if (!rows.length) return null;
              return (
                <div key={group} role="group" aria-labelledby={`${id}-${group}`} className="flex shrink-0 flex-col">
                  <div id={`${id}-${group}`} role="presentation" className="px-2 pb-0.5 pt-1.5 text-caption font-semibold text-muted-foreground">
                    {label}
                  </div>
                  {rows}
                </div>
              );
            })
          : items.map(row)}
      </div>
      {items.length === 0 ? (
        <p role="status" className="px-3 py-3 text-center text-callout text-muted-foreground">{models ? "No model matches" : "No command matches"}</p>
      ) : (
        <p aria-hidden className="border-t border-border px-3 py-1 text-caption text-muted-foreground">{models ? "Choose a model" : "Type to filter"} · ↑↓ to move · Enter to choose · Esc to close</p>
      )}
    </div>
  );
}
