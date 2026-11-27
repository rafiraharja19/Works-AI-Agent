import { ChevronDown, ChevronRight, Minus } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { ListToolbar } from "@/components/ui/list-toolbar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type ToolListItem = {
  name: string;
  /** Nama tampil (mis. tanpa awalan server); `name` tetap kunci pilihan. */
  label?: string;
  description?: string;
  /** "write" = subgrup "Write tools"; selain itu "Read-only tools". */
  tier?: "read" | "write";
  /** Tidak bisa dipilih (mis. tool terkunci untuk subagen); `description` memuat alasannya dan dibaca lewat `aria-describedby`. */
  disabled?: boolean;
};
export type ToolListGroup = { id: string; label: string; badge?: string; items: readonly ToolListItem[] };

/** Nama tool dipotong di 120 karakter (penuh ada di tooltip). */
export const TOOL_NAME_LIMIT = 120;
const SHORT_NAME = 28; // shortcut: tooltip hanya untuk nama > 28 karakter (tanpa mengukur piksel); upgrade bila ada nama pendek yang terpotong.

export function clipToolName(name: string): string {
  return name.length > TOOL_NAME_LIMIT ? `${name.slice(0, TOOL_NAME_LIMIT - 1)}…` : name;
}

type Show = "all" | "selected" | "unselected";
type SortKey = "source" | "name";

/**
 * ToolList (L2.2, acuan mockup `settings-lanjutan` `.tl`): ListToolbar (cari + filter pilihan + urut) di atas daftar grup per sumber (terlipat),
 * subgrup "Read-only tools"/"Write tools", "Select all"/"Clear" per grup dan subgrup, nama mono ber-ellipsis + tooltip, hitungan "3 of 113 selected",
 * tinggi daftar maks 60% viewport. Kontrol penuh (selected/onChange dari pemanggil). Belum dipasang ke pane (L3.5).
 */
export function ToolList({
  groups,
  selected,
  onChange,
  searchLabel = "Search tools",
  readOnly = false,
  expandAll = false,
  className,
}: {
  groups: readonly ToolListGroup[];
  selected: readonly string[];
  onChange: (selected: string[]) => void;
  searchLabel?: string;
  /** Hanya daftar: tanpa kotak centang, "Select all"/"Clear", filter "Show", dan footer hitungan (mis. Skills & tools › Installed). */
  readOnly?: boolean;
  /** Buka semua grup yang cocok saat pencarian eksternal aktif (mis. pencarian halaman Knowledge). */
  expandAll?: boolean;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [sort, setSort] = useState<SortKey>("source");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const chosen = useMemo(() => new Set(selected), [selected]);
  const total = groups.reduce((n, g) => n + g.items.filter((i) => !i.disabled).length, 0);
  const needle = query.trim().toLowerCase();
  const filtering = needle !== "" || show !== "all";

  const view = useMemo(() => {
    const byLabel = (a: ToolListItem, b: ToolListItem) => (a.label ?? a.name).localeCompare(b.label ?? b.name);
    const ordered = sort === "name" ? [...groups].sort((a, b) => a.label.localeCompare(b.label)) : groups;
    return ordered
      .map((group) => {
        const items = group.items
          .filter((item) => (show === "all" ? true : show === "selected" ? chosen.has(item.name) : !chosen.has(item.name)))
          .filter((item) => !needle || `${item.label ?? item.name} ${item.name} ${item.description ?? ""}`.toLowerCase().includes(needle));
        return { group, items: sort === "name" ? [...items].sort(byLabel) : items };
      })
      .filter(({ items }) => items.length > 0);
  }, [groups, sort, show, needle, chosen]);
  const shown = view.reduce((n, v) => n + v.items.length, 0);

  const setMany = (names: readonly string[], on: boolean) => {
    const next = new Set(selected);
    for (const name of names) {
      if (on) next.add(name);
      else next.delete(name);
    }
    onChange([...next]);
  };
  const toggleOpen = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <TooltipProvider delayDuration={300}>
      <div className={cn("flex flex-col gap-2", className)}>
        <ListToolbar
          query={query}
          onQueryChange={setQuery}
          searchLabel={searchLabel}
          placeholder="Search tools…"
          filter={readOnly ? undefined : {
            label: "Show",
            groups: [
              {
                label: "Show",
                value: show,
                all: "all",
                onChange: (v) => setShow(v as Show),
                options: [
                  { value: "all", label: "All" },
                  { value: "selected", label: "Selected" },
                  { value: "unselected", label: "Not selected" },
                ],
              },
            ],
          }}
          sort={{
            value: sort,
            onChange: (v) => setSort(v as SortKey),
            options: [
              { value: "source", label: "Source" },
              { value: "name", label: "Name" },
            ],
          }}
          count={filtering ? `${shown} of ${total}` : undefined}
        />
        <div className="max-h-[60vh] overflow-y-auto rounded-md border-hairline bg-surface-2">
          {view.length === 0 ? <p className="px-3 py-4 text-footnote text-muted-foreground">No tools match.</p> : null}
          {view.map(({ group, items }) => {
            const names = items.filter((i) => !i.disabled).map((i) => i.name);
            const count = names.filter((n) => chosen.has(n)).length;
            // Saat mencari/menyaring (internal atau eksternal), grup berisi hasil dibuka otomatis.
            const autoOpen = filtering || expandAll;
            const expanded = autoOpen || open.has(group.id);
            return (
              <section key={group.id} aria-label={group.label} className="border-t-[0.5px] border-border first:border-t-0">
                <div className="flex h-[34px] items-center gap-2 bg-surface px-2.5 text-callout font-medium">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-label={`${group.label}, ${items.length} tools`}
                    disabled={autoOpen}
                    onClick={() => toggleOpen(group.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {expanded ? <ChevronDown aria-hidden="true" className="icon-sm text-muted-foreground" /> : <ChevronRight aria-hidden="true" className="icon-sm text-muted-foreground" />}
                    <span className="truncate">{group.label}</span>
                    {group.badge ? <span className="rounded-sm bg-surface-2 px-1.5 text-caption font-normal text-muted-foreground">{group.badge}</span> : null}
                    <span className="whitespace-nowrap text-footnote font-normal text-muted-foreground">{items.length} tools</span>
                  </button>
                  {readOnly || names.length === 0 ? null : (
                    <>
                      <Box checked={count === names.length} mixed={count > 0 && count < names.length} onChange={(on) => setMany(names, on)} label={`Select all in ${group.label}`} />
                      <TextAction onClick={() => setMany(names, true)} label={`Select all in ${group.label}`}>Select all</TextAction>
                      <TextAction muted onClick={() => setMany(names, false)} label={`Clear ${group.label}`}>Clear</TextAction>
                    </>
                  )}
                </div>
                {expanded
                  ? (items.every((i) => i.disabled) ? (["flat"] as const) : (["read", "write"] as const)).map((tier) => {
                      const flat = tier === "flat";
                      const rows = flat ? items : items.filter((i) => !i.disabled && (i.tier ?? "read") === tier);
                      if (rows.length === 0) return null;
                      const heading = tier === "write" ? "Write tools" : "Read-only tools";
                      const rowNames = rows.filter((r) => !r.disabled).map((r) => r.name);
                      return (
                        <div key={tier} role="group" aria-label={flat ? group.label : `${heading} in ${group.label}`}>
                          {flat ? null : <div className="flex items-center pb-1 pl-8 pr-2.5 pt-2 text-caption text-muted-foreground">
                            {heading}
                            {readOnly ? null : <TextAction className="ml-auto" onClick={() => setMany(rowNames, true)} label={`Select all ${heading.toLowerCase()} in ${group.label}`}>Select all</TextAction>}
                          </div>}
                          {rows.map((item) => (
                            <ToolRow key={item.name} item={item} readOnly={readOnly} checked={chosen.has(item.name)} onChange={(on) => setMany([item.name], on)} />
                          ))}
                        </div>
                      );
                    })
                  : null}
              </section>
            );
          })}
        </div>
        {readOnly ? null : <div className="flex items-center">
          <span role="status" className="text-footnote text-muted-foreground">
            {selected.length} of {total} selected
          </span>
          {selected.length > 0 ? (
            <button type="button" onClick={() => onChange([])} className="ml-auto text-footnote text-accent-link">
              Clear all
            </button>
          ) : null}
        </div>}
      </div>
    </TooltipProvider>
  );
}

function ToolRow({ item, checked, onChange, readOnly }: { item: ToolListItem; checked: boolean; onChange: (on: boolean) => void; readOnly?: boolean }) {
  const shownName = item.label ?? item.name;
  const reasonId = useId();
  const name = <span className="min-w-0 max-w-[40%] shrink-0 truncate font-mono text-footnote">{clipToolName(shownName)}</span>;
  return (
    <label className={cn("flex h-[30px] items-center gap-2 pl-8 pr-2.5 text-footnote", item.disabled ? "cursor-not-allowed text-muted-foreground" : readOnly ? "" : "cursor-pointer")}>
      {readOnly ? null : <Box checked={item.disabled ? false : checked} onChange={onChange} label={item.name} bare disabled={item.disabled} describedBy={item.disabled && item.description ? reasonId : undefined} />}
      {shownName.length > SHORT_NAME ? (
        <Tooltip>
          <TooltipTrigger asChild>{name}</TooltipTrigger>
          <TooltipContent className="max-w-xs break-all">{shownName}</TooltipContent>
        </Tooltip>
      ) : (
        name
      )}
      {item.description ? <span id={reasonId} className="min-w-0 flex-1 truncate text-muted-foreground">{item.description}</span> : null}
    </label>
  );
}

function TextAction({ children, onClick, label, muted, className }: { children: string; onClick: () => void; label: string; muted?: boolean; className?: string }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={cn("whitespace-nowrap text-footnote font-normal", muted ? "text-muted-foreground" : "text-accent-link", className)}>
      {children}
    </button>
  );
}

/** Kotak centang 16 px (gaya `Checkbox`) dengan keadaan campuran; input asli disembunyikan (`sr-only`). `bare` = label baris yang membungkusnya. */
function Box({ checked, mixed, onChange, label, bare, disabled, describedBy }: { checked: boolean; mixed?: boolean; onChange: (on: boolean) => void; label: string; bare?: boolean; disabled?: boolean; describedBy?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!mixed;
  }, [mixed]);
  const on = checked || !!mixed;
  const box = (
    <>
      <input ref={ref} type="checkbox" aria-label={label} aria-describedby={describedBy} disabled={disabled} className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden="true"
        data-checkbox-box=""
        className={cn("inline-flex size-4 shrink-0 items-center justify-center rounded-sm border text-primary-foreground", disabled ? "border-border bg-surface opacity-60" : on ? "border-primary bg-primary" : "border-border-strong bg-background")}
      >
        {mixed ? (
          <Minus className="icon-sm" />
        ) : checked ? (
          <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8.5l2.5 2.5L12 5.5" />
          </svg>
        ) : null}
      </span>
    </>
  );
  return bare ? <span className="inline-flex">{box}</span> : <label className="inline-flex cursor-pointer">{box}</label>;
}
