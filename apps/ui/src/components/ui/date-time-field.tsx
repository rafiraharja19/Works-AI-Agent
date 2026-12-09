import * as React from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Combobox } from "@/components/ui/select";
import { formatDateTime, pad, parseDateTime, parseTime, type DateTimeParts } from "@/lib/date-time-parts";
import { cn } from "@/lib/utils";

/**
 * Tanggal-jam dan jam bergaya Works (docs/design/works-design.md §8 dan Lampiran A A4), pengganti `datetime-local` dan `time` bawaan peramban.
 * Nilai tetap string lokal yang sama dengan input bawaannya (`YYYY-MM-DDTHH:mm` dan `HH:mm`), jadi kode pemanggil, API, dan tes lama tidak berubah.
 * Boleh diketik langsung (`2026-11-04 14:30`, juga dengan `T`) atau dipilih dari popover (kalender bulanan + jam/menit); tanpa pustaka tanggal.
 * Teks yang tidak valid atau di luar `min`/`max` tidak pernah memanggil `onChange`; kolom ditandai `aria-invalid`. Mengosongkan teks memanggil `onChange("")`.
 */
const display = (value: string) => value.replace("T", " ");
const DEFAULT_TIME = { hour: 9, minute: 0 };
const HOURS = Array.from({ length: 24 }, (_, hour) => ({ value: pad(hour), label: pad(hour) }));
const MINUTES = Array.from({ length: 60 }, (_, minute) => ({ value: pad(minute), label: pad(minute) }));
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type FieldProps = {
  id?: string;
  name?: string;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
};

const WRAPPER =
  "inline-flex h-8 w-full min-w-0 items-center rounded-control border-[0.5px] border-emphasis bg-background text-body text-foreground has-[input:disabled]:opacity-60 aria-[invalid=true]:border-destructive";
const TEXT = "min-w-0 flex-1 bg-transparent px-3 text-body text-foreground placeholder:text-muted-foreground disabled:cursor-not-allowed";

function TimeSelects({ hour, minute, onChange, label }: { hour: number; minute: number; onChange: (hour: number, minute: number) => void; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <Combobox aria-label={`${label} hour`} size="sm" className="w-16" value={pad(hour)} options={HOURS} onValueChange={(next) => onChange(Number(next), minute)} />
      <span aria-hidden="true">:</span>
      <Combobox aria-label={`${label} minute`} size="sm" className="w-16" value={pad(minute)} options={MINUTES} onValueChange={(next) => onChange(hour, Number(next))} />
    </div>
  );
}

function Calendar({ selected, min, max, onPick }: { selected: DateTimeParts | null; min?: string; max?: string; onPick: (year: number, month: number, day: number) => void }) {
  const today = new Date();
  const start = selected ?? { year: today.getFullYear(), month: today.getMonth() + 1, day: today.getDate() };
  const [view, setView] = React.useState({ year: start.year, month: start.month });
  const [focus, setFocus] = React.useState(start.day);
  const days = new Date(view.year, view.month, 0).getDate();
  const offset = new Date(view.year, view.month - 1, 1).getDay();
  const iso = (day: number) => `${view.year}-${pad(view.month)}-${pad(day)}`;
  const blocked = (day: number) => Boolean((min && iso(day) < min.slice(0, 10)) || (max && iso(day) > max.slice(0, 10)));
  const cellRefs = React.useRef(new Map<number, HTMLButtonElement>());
  const move = (to: Date) => {
    setView({ year: to.getFullYear(), month: to.getMonth() + 1 });
    setFocus(to.getDate());
    requestAnimationFrame(() => cellRefs.current.get(to.getDate())?.focus());
  };
  const shiftMonth = (delta: number) => {
    const next = new Date(view.year, view.month - 1 + delta, 1);
    setView({ year: next.getFullYear(), month: next.getMonth() + 1 });
    setFocus(1);
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    const current = new Date(view.year, view.month - 1, focus);
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (event.key in steps) {
      event.preventDefault();
      move(new Date(current.getFullYear(), current.getMonth(), current.getDate() + steps[event.key]!));
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      move(new Date(current.getFullYear(), current.getMonth() + (event.key === "PageUp" ? -1 : 1), 1));
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      move(new Date(current.getFullYear(), current.getMonth(), event.key === "Home" ? 1 : days));
    }
  };
  const cells: Array<number | null> = [...Array.from({ length: offset }, () => null), ...Array.from({ length: days }, (_, index) => index + 1)];
  while (cells.length % 7) cells.push(null);
  const rows = Array.from({ length: cells.length / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7));
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <Button variant="plain" size={32} square aria-label="Previous month" onClick={() => shiftMonth(-1)}>
          <ChevronLeft aria-hidden="true" />
        </Button>
        <span aria-live="polite" className="text-callout font-semibold text-foreground">
          {MONTHS[view.month - 1]} {view.year}
        </span>
        <Button variant="plain" size={32} square aria-label="Next month" onClick={() => shiftMonth(1)}>
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      <div role="grid" aria-label={`${MONTHS[view.month - 1]} ${view.year}`} onKeyDown={onKeyDown}>
        <div role="row" className="grid grid-cols-7 text-center text-footnote text-muted-foreground">
          {WEEKDAYS.map((name) => (
            <span key={name} role="columnheader" className="py-1">
              {name}
            </span>
          ))}
        </div>
        {rows.map((row, rowIndex) => (
          <div key={rowIndex} role="row" className="grid grid-cols-7">
            {row.map((day, columnIndex) =>
              day === null ? (
                <span key={columnIndex} role="gridcell" aria-hidden="true" />
              ) : (
                <button
                  key={columnIndex}
                  ref={(node) => {
                    if (node) cellRefs.current.set(day, node);
                    else cellRefs.current.delete(day);
                  }}
                  type="button"
                  role="gridcell"
                  tabIndex={day === focus ? 0 : -1}
                  disabled={blocked(day)}
                  aria-selected={selected?.year === view.year && selected.month === view.month && selected.day === day}
                  aria-current={today.getFullYear() === view.year && today.getMonth() + 1 === view.month && today.getDate() === day ? "date" : undefined}
                  aria-label={`${MONTHS[view.month - 1]} ${day}, ${view.year}`}
                  onClick={() => onPick(view.year, view.month, day)}
                  className={cn(
                    "mx-auto flex size-8 items-center justify-center rounded-md text-callout text-foreground hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40 aria-[current=date]:font-semibold aria-[current=date]:text-accent-link aria-selected:bg-primary aria-selected:text-primary-foreground aria-selected:hover:bg-primary",
                  )}
                >
                  {day}
                </button>
              ),
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DateTimeField({ value, onChange, min, max, id, name, disabled, required, placeholder = "YYYY-MM-DD HH:mm", className, "aria-label": ariaLabel }: FieldProps & { value: string; onChange: (value: string) => void; min?: string; max?: string }) {
  const [draft, setDraft] = React.useState(display(value));
  const [invalid, setInvalid] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    setDraft(display(value));
    setInvalid(false);
  }, [value]);
  const parts = parseDateTime(value);
  const inRange = (candidate: string) => !((min && candidate < min) || (max && candidate > max));
  const commit = (text: string) => {
    if (!text.trim()) {
      setInvalid(Boolean(required));
      if (value !== "") onChange("");
      return;
    }
    const parsed = parseDateTime(text);
    const next = parsed ? formatDateTime(parsed) : null;
    if (!next || !inRange(next)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (next !== value) onChange(next);
  };
  const set = (patch: Partial<DateTimeParts>) => {
    const today = new Date();
    const base = parts ?? { year: today.getFullYear(), month: today.getMonth() + 1, day: today.getDate(), ...DEFAULT_TIME };
    const next = formatDateTime({ ...base, ...patch });
    if (inRange(next)) onChange(next);
  };
  return (
    <div className={cn(WRAPPER, className)} aria-invalid={invalid || undefined}>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-required={required || undefined}
        placeholder={placeholder}
        disabled={disabled}
        value={draft}
        className={TEXT}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => commit(draft)}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit(draft);
        }}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" disabled={disabled} aria-label="Choose date and time" className="mr-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-2 disabled:cursor-not-allowed">
            <CalendarDays aria-hidden="true" className="icon-md" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-3">
          <Calendar selected={parts} min={min} max={max} onPick={(year, month, day) => set({ year, month, day })} />
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
            <TimeSelects hour={parts?.hour ?? DEFAULT_TIME.hour} minute={parts?.minute ?? DEFAULT_TIME.minute} label="Time" onChange={(hour, minute) => set({ hour, minute })} />
            <Button variant="primary" size={24} onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function TimeField({ value, onChange, id, name, disabled, required, placeholder = "HH:mm", className, "aria-label": ariaLabel }: FieldProps & { value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = React.useState(value);
  const [invalid, setInvalid] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    setDraft(value);
    setInvalid(false);
  }, [value]);
  const parsed = parseTime(value);
  const commit = (text: string) => {
    if (!text.trim()) {
      setInvalid(Boolean(required));
      if (value !== "") onChange("");
      return;
    }
    const time = parseTime(text);
    if (!time) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    const next = `${pad(time.hour)}:${pad(time.minute)}`;
    if (next !== value) onChange(next);
  };
  return (
    <div className={cn(WRAPPER, className)} aria-invalid={invalid || undefined}>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-required={required || undefined}
        placeholder={placeholder}
        disabled={disabled}
        value={draft}
        className={TEXT}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => commit(draft)}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit(draft);
        }}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" disabled={disabled} aria-label="Choose time" className="mr-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-2 disabled:cursor-not-allowed">
            <Clock aria-hidden="true" className="icon-md" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-3">
          <TimeSelects hour={parsed?.hour ?? DEFAULT_TIME.hour} minute={parsed?.minute ?? DEFAULT_TIME.minute} label="Time" onChange={(hour, minute) => onChange(`${pad(hour)}:${pad(minute)}`)} />
        </PopoverContent>
      </Popover>
    </div>
  );
}
