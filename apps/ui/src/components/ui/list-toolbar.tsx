import { ArrowUpDown, Check, ListFilter, Search } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type ListToolbarOption = { value: string; label: string };

/** Satu kelompok pilihan tunggal di menu (mis. Kind, Status). `all` = nilai "tanpa filter" untuk penanda aktif. */
export type ListToolbarGroup = {
  label: string;
  value: string;
  options: readonly ListToolbarOption[];
  onChange: (value: string) => void;
  all?: string;
};

/**
 * ListToolbar (L2.1, acuan mockup `.lt`): kolom Search selebar daftar + tombol filter ("Kind") + tombol urut ("Sort", terpisah)
 * + hitungan 12px muted ("14 of 14"). Filter dan urut opsional; tombol berpenanda titik aksen saat ada filter aktif.
 * Menu memakai komponen DropdownMenu (4.4). Belum dipasang ke halaman (L3/L4).
 */
export function ListToolbar({
  query,
  onQueryChange,
  searchLabel,
  placeholder = "Search…",
  filter,
  sort,
  count,
  trailing,
  className,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  /** Nama aksesibel kolom cari, mis. "Search skills". */
  searchLabel: string;
  placeholder?: string;
  filter?: { label?: string; groups: readonly ListToolbarGroup[] };
  sort?: Omit<ListToolbarGroup, "label" | "all"> & { label?: string };
  /** Teks siap tampil, mis. "14 of 14"; diumumkan pembaca layar saat berubah. */
  count?: string;
  trailing?: ReactNode;
  className?: string;
}) {
  const filterActive = filter?.groups.some((g) => g.all !== undefined && g.value !== g.all) ?? false;
  return (
    <div role="search" className={cn("flex items-center gap-2", className)}>
      <label className="relative min-w-0 flex-1">
        <Search aria-hidden="true" className="icon-sm pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          aria-label={searchLabel}
          value={query}
          placeholder={placeholder}
          onChange={(event) => onQueryChange(event.target.value)}
          className="h-[30px] w-full min-w-0 rounded-lg border-hairline-strong bg-surface-2 pl-8 pr-2.5 text-footnote text-foreground placeholder:text-muted-foreground"
        />
      </label>
      {filter ? (
        <MenuButton label={filter.label ?? "Kind"} icon={<ListFilter aria-hidden="true" className="icon-sm" />} active={filterActive}>
          {filter.groups.map((group, index) => (
            <MenuGroup key={group.label} group={group} first={index === 0} />
          ))}
        </MenuButton>
      ) : null}
      {sort ? (
        <MenuButton label={sort.label ?? "Sort"} icon={<ArrowUpDown aria-hidden="true" className="icon-sm" />}>
          <MenuGroup group={{ ...sort, label: sort.label ?? "Sort" }} first />
        </MenuButton>
      ) : null}
      {count ? (
        <span role="status" className="whitespace-nowrap text-caption text-muted-foreground">
          {count}
        </span>
      ) : null}
      {trailing}
    </div>
  );
}

function MenuButton({ label, icon, active, children }: { label: string; icon: ReactNode; active?: boolean; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size="page" aria-label={active ? `${label} (filter active)` : label} data-active={active ? "true" : undefined}>
          {icon}
          {label}
          {active ? <Check aria-hidden="true" className="icon-sm text-primary" /> : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuGroup({ group, first }: { group: ListToolbarGroup; first: boolean }) {
  return (
    <>
      {first ? null : <DropdownMenuSeparator />}
      <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={group.value} onValueChange={group.onChange}>
        {group.options.map((option) => (
          <DropdownMenuRadioItem key={option.value} value={option.value}>
            {option.label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}
