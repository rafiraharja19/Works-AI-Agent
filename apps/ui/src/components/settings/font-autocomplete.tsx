import * as React from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";

import { UnstyledButton } from "@/components/ui/unstyled";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type FontOption = {
  value: string;
  label: string;
  description?: string;
  fontFamily: string;
  group?: string;
};

export type FontAutocompleteProps = {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly FontOption[];
  "aria-label": string;
  placeholder?: string;
  searchPlaceholder?: string;
  previewSample?: string;
  loading?: boolean;
  className?: string;
};

const DEFAULT_PREVIEW_SAMPLE = "The quick brown fox jumps over 0123456789";

function FontAutocompleteList({
  options,
  value,
  onPick,
  listId,
  searchPlaceholder,
  previewSample,
  loading,
}: {
  options: readonly FontOption[];
  value: string;
  onPick: (value: string) => void;
  listId: string;
  searchPlaceholder: string;
  previewSample: string;
  loading: boolean;
}) {
  const [query, setQuery] = React.useState("");
  const shown = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) => `${option.label} ${option.description ?? ""} ${option.group ?? ""}`.toLowerCase().includes(needle));
  }, [options, query]);

  const [active, setActive] = React.useState(() => Math.max(0, options.findIndex((option) => option.value === value)));
  const boxRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    setActive((prev) => (shown.length === 0 ? 0 : Math.min(prev, shown.length - 1)));
  }, [shown.length]);

  React.useEffect(() => {
    boxRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [active, shown]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (shown.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((prev) => Math.min(shown.length - 1, prev + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((prev) => Math.max(0, prev - 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(shown.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = shown[active];
      if (option) onPick(option.value);
    }
  };

  const previewOption = shown[active] ?? options.find((option) => option.value === value) ?? options[0];
  const hasGroups = React.useMemo(() => {
    const groups = new Set(shown.map((o) => o.group).filter(Boolean));
    return groups.size > 1;
  }, [shown]);

  return (
    <div ref={boxRef} onKeyDown={onKeyDown}>
      <div className="relative mb-1">
        <Search aria-hidden="true" className="icon-sm pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          autoFocus
          aria-label="Search fonts"
          aria-controls={listId}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          placeholder={searchPlaceholder}
          className="h-[30px] w-full rounded-item border-0 bg-surface pl-8 pr-2 text-footnote text-foreground placeholder:text-muted-foreground outline-none"
        />
      </div>
      <div id={listId} role="listbox" tabIndex={-1} className="max-h-56 overflow-y-auto rounded-item">
        {shown.length === 0 ? <p className="px-2 py-[5px] text-footnote text-muted-foreground">No matching fonts</p> : null}
        {shown.map((option, index) => {
          const prevGroup = index > 0 ? shown[index - 1]?.group : undefined;
          const showHeader = hasGroups && option.group && option.group !== prevGroup;
          return (
            <React.Fragment key={option.value}>
              {showHeader ? (
                <div role="presentation" className="select-none px-2 pb-0.5 pt-1.5 text-caption font-medium text-muted-foreground">
                  {option.group}
                </div>
              ) : null}
              <div
                role="option"
                aria-selected={option.value === value}
                data-active={index === active}
                onMouseEnter={() => setActive(index)}
                onClick={() => onPick(option.value)}
                className={cn("flex cursor-pointer items-start gap-2 rounded-item px-2 py-[5px] text-footnote", index === active && "bg-pop-hl")}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-foreground" style={{ fontFamily: option.fontFamily }}>
                    {option.label}
                  </span>
                  {option.description ? <span className="block truncate text-caption leading-[1.35] text-muted-foreground">{option.description}</span> : null}
                </span>
                {option.value === value ? <Check aria-hidden="true" className="mt-0.5 icon-sm shrink-0 text-accent-link" /> : null}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      {previewOption ? (
        <div data-testid="font-live-preview" className="mt-1 border-t-[0.5px] border-border px-2 py-1.5">
          <div className="mb-0.5 flex items-center justify-between gap-2 text-caption text-muted-foreground">
            <span className="truncate">{previewOption.label}</span>
            {loading ? <span className="shrink-0">Loading system fonts…</span> : null}
          </div>
          <p className="truncate text-footnote text-foreground" style={{ fontFamily: previewOption.fontFamily }}>
            {previewSample}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Pemilih font dengan pencarian dan pratinjau langsung (Fase 28.3) untuk Interface font dan Code font di Appearance. */
export function FontAutocomplete({
  value,
  onValueChange,
  options,
  "aria-label": ariaLabel,
  placeholder = "Select font…",
  searchPlaceholder = "Search fonts…",
  previewSample = DEFAULT_PREVIEW_SAMPLE,
  loading = false,
  className,
}: FontAutocompleteProps) {
  const [open, setOpen] = React.useState(false);
  const listId = React.useId();
  const current = options.find((option) => option.value === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <UnstyledButton
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-haspopup="listbox"
          aria-label={ariaLabel}
          onKeyDown={(event) => {
            if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              setOpen(true);
            }
          }}
          className={cn(
            "inline-flex h-8 w-full min-w-0 items-center justify-between gap-2 rounded-control border-[0.5px] border-emphasis bg-background px-2.5 text-footnote text-foreground",
            className,
          )}
        >
          <span
            title={current?.label}
            className={cn("truncate", !current && "text-muted-foreground")}
            style={current ? { fontFamily: current.fontFamily } : undefined}
          >
            {current?.label ?? placeholder}
          </span>
          <ChevronsUpDown aria-hidden="true" className="icon-sm shrink-0 text-muted-foreground" />
        </UnstyledButton>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 rounded-lg border-hairline-strong bg-pop p-[3px] text-foreground shadow-popover">
        <FontAutocompleteList
          options={options}
          value={value}
          listId={listId}
          searchPlaceholder={searchPlaceholder}
          previewSample={previewSample}
          loading={loading}
          onPick={(next) => {
            onValueChange(next);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
