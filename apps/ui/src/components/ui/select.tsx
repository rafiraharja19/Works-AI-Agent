import * as React from "react";
import { Check, ChevronDown, ChevronsUpDown, Search } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Pemilih satu nilai (pengganti `<select>` mentah) dan varian yang bisa disaring (`Combobox`), di atas Radix Popover + listbox
 * (docs/design/works-design.md §8 dan Lampiran A A4). Panah naik/turun menggeser sorotan, Enter memilih, Esc menutup, Home/End ke ujung. Pilihan
 * memakai `role="option"` dengan `aria-selected`; pemicu `role="combobox"` membawa `aria-expanded`.
 */
export type SelectOption = { value: string; label: string; description?: string; /** Deskripsi dibungkus ke baris berikut, tidak dipotong. */ wrapDescription?: boolean; disabled?: boolean; /** Pratinjau: baris opsi ditulis dengan font ini (pemilih font). */ fontFamily?: string; /** Alasan opsi dinonaktifkan atau penjelasan panjang; tampil sebagai tooltip bawaan. */ title?: string };

type SelectProps = {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  "aria-label"?: string;
  id?: string;
  className?: string;
  /** `sm` (28 px) untuk kontrol di dalam blok pesan; `md` (32 px) bawaan. */
  size?: "sm" | "md";
  /** Nama bidang: nilai ikut `FormData` lewat input tersembunyi (pemicu sendiri hanya tombol). Peramban tidak memvalidasi `required` pada input tersembunyi; form harus memeriksanya dari state. */
  name?: string;
  required?: boolean;
  /** Combobox: teks placeholder kolom cari (bawaan "Search…"). */
  searchPlaceholder?: string;
  /** Combobox: kolom cari berikon kaca pembesar, latar `surface`, tanpa cincin (mockup pemilih tema kode). */
  searchIcon?: boolean;
  /** Ikon naik-turun (mockup `ti-selector`) menggantikan chevron di pemicu; dipakai kontrol baris pane Settings. */
  selectorIcon?: boolean;
};

function Listbox({ options, value, onPick, searchable, listId, searchPlaceholder = "Search…", searchIcon }: { options: SelectOption[]; value: string; onPick: (value: string) => void; searchable: boolean; listId: string; searchPlaceholder?: string; searchIcon?: boolean }) {
  const [query, setQuery] = React.useState("");
  const shown = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return options.filter((option) => !needle || `${option.label} ${option.description ?? ""}`.toLowerCase().includes(needle));
  }, [options, query]);
  const nextEnabled = (from: number, step: 1 | -1) => {
    for (let index = from; index >= 0 && index < shown.length; index += step) if (!shown[index]!.disabled) return index;
    return -1;
  };
  const [active, setActive] = React.useState(() => Math.max(0, options.findIndex((option) => option.value === value)));
  const boxRef = React.useRef<HTMLDivElement>(null);
  // Fokus awal ke daftar hanya saat dipasang. Ref callback inline akan memfokuskan ulang di setiap render (mis. token streaming),
  // sehingga fokus tercuri kembali dari pemicu selama animasi tutup (14b.17d).
  const listRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!searchable) listRef.current?.focus();
  }, [searchable]);
  React.useEffect(() => {
    boxRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [active, shown]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const move = (target: number) => {
      event.preventDefault();
      if (target >= 0) setActive(target);
    };
    if (event.key === "ArrowDown") move(nextEnabled(active + 1, 1));
    else if (event.key === "ArrowUp") move(nextEnabled(active - 1, -1));
    else if (event.key === "Home") move(nextEnabled(0, 1));
    else if (event.key === "End") move(nextEnabled(shown.length - 1, -1));
    else if (event.key === "Enter") {
      event.preventDefault();
      const option = shown[active];
      if (option && !option.disabled) onPick(option.value);
    }
  };

  return (
    <div ref={boxRef} onKeyDown={onKeyDown}>
      {searchable ? (
        <div className={cn("relative", searchIcon && "mb-1")}>
          {searchIcon ? <Search aria-hidden="true" className="icon-sm pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" /> : null}
          <input
            autoFocus
            aria-label="Filter options"
            aria-controls={listId}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            placeholder={searchPlaceholder}
            className={cn(
              "w-full text-footnote text-foreground placeholder:text-muted-foreground",
              searchIcon ? "h-[30px] rounded-item border-0 bg-surface pl-8 pr-2" : "mb-1 h-8 rounded-item border-hairline bg-background px-2",
            )}
          />
        </div>
      ) : null}
      <div
        id={listId}
        role="listbox"
        tabIndex={searchable ? -1 : 0}
        ref={listRef}
        className="max-h-64 overflow-y-auto rounded-item"
      >
        {shown.length === 0 ? <p className="px-2 py-[5px] text-footnote text-muted-foreground">No matches</p> : null}
        {shown.map((option, index) => (
          <div
            key={option.value}
            role="option"
            aria-selected={option.value === value}
            aria-disabled={option.disabled || undefined}
            title={option.title}
            data-active={index === active}
            onMouseEnter={() => !option.disabled && setActive(index)}
            onClick={() => !option.disabled && onPick(option.value)}
            className={cn("flex cursor-pointer items-start gap-2 rounded-item px-2 py-[5px] text-footnote", index === active && "bg-pop-hl", option.disabled && "cursor-not-allowed opacity-40")}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-foreground" style={option.fontFamily ? { fontFamily: option.fontFamily } : undefined}>{option.label}</span>
              {option.description ? <span className={cn("block text-caption leading-[1.35] text-muted-foreground", !option.wrapDescription && "truncate")}>{option.description}</span> : null}
            </span>
            {option.value === value ? <Check aria-hidden="true" className="mt-0.5 icon-sm shrink-0 text-accent-link" /> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function Picker({ value, onValueChange, options, placeholder = "Select…", disabled, searchable, className, id, size = "md", name, required, searchPlaceholder, searchIcon, selectorIcon, ...rest }: SelectProps & { searchable: boolean }) {
  const [open, setOpen] = React.useState(false);
  const listId = React.useId();
  const current = options.find((option) => option.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-haspopup="listbox"
          aria-required={required || undefined}
          aria-label={rest["aria-label"]}
          disabled={disabled}
          onKeyDown={(event) => {
            // Pola select-only combobox: panah membuka daftar (Enter dan Spasi sudah membuka lewat klik tombol).
            if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              setOpen(true);
            }
          }}
          className={cn(
            "inline-flex w-full min-w-0 items-center justify-between gap-2 rounded-control border-[0.5px] border-emphasis bg-background text-foreground disabled:cursor-not-allowed disabled:opacity-60",
            size === "sm" ? "h-7 px-2 text-control" : "h-8 px-2.5 text-body",
            className,
          )}
        >
          <span title={current?.label} className={cn("truncate", !current && "text-muted-foreground")}>{current?.label ?? placeholder}</span>
          {selectorIcon ? <ChevronsUpDown aria-hidden="true" className="icon-sm shrink-0 text-muted-foreground" /> : <ChevronDown aria-hidden="true" className="icon-sm shrink-0 text-muted-foreground" />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" tone="menu" className="w-(--radix-popover-trigger-width) min-w-48">
        <Listbox
          options={options}
          value={value}
          searchable={searchable}
          searchPlaceholder={searchPlaceholder}
          searchIcon={searchIcon}
          listId={listId}
          onPick={(next) => {
            onValueChange(next);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export const Select = (props: SelectProps) => <Picker {...props} searchable={false} />;
export const Combobox = (props: SelectProps) => <Picker {...props} searchable />;
