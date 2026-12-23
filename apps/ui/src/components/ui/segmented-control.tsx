import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = { value: T; label: string; disabled?: boolean; /** Varian `pane`: ikon menggantikan teks; `label` jadi nama aksesibel dan tooltip. Varian `compact`: ikon di depan teks. */ icon?: ReactNode };

/**
 * Segmented control gaya macOS (docs/design/works-design.md §8 dan Lampiran A A4): 2–5 pilihan setara pada satu tampilan.
 * Dibangun di atas radio group Radix sehingga panah kiri/kanan dan pembaca layar bekerja tanpa kode tambahan.
 * `default` = `.seg` sidebar-kanal; `inbox` = `.seg` inbox (track lebih terang, teks lebih besar, aktif berhairline).
 * Label tampil satu baris penuh (tidak dipotong); lebar kontrol mengikuti isi.
 * `compact` = wadah sempit (filter kanal sidebar): teks kecil, tombol boleh menyusut, teks dipotong sebagai cadangan terakhir.
 */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  variant = "default",
}: {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  variant?: "default" | "inbox" | "pane" | "compact";
}) {
  const inbox = variant === "inbox";
  const pane = variant === "pane";
  const compact = variant === "compact";
  return (
    <RadioGroupPrimitive.Root
      aria-label={label}
      value={value}
      onValueChange={(next) => onChange(next as T)}
      orientation="horizontal"
      data-variant={variant}
      className={cn(
        "inline-flex gap-0.5 p-0.5",
        pane ? "gap-0 overflow-hidden rounded-lg border-hairline-strong bg-surface-2 p-0" : inbox ? "rounded-control bg-surface" : compact ? "rounded-control" : "rounded-control bg-surface-2",
        className,
      )}
    >
      {options.map((option) => (
        <RadioGroupPrimitive.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          data-hit
          // Di wadah yang digulir mendatar, peramban tidak menggeser pilihan yang baru terlihat sebagian.
          onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })}
          aria-label={option.icon && !compact ? option.label : undefined}
          title={option.icon || compact ? option.label : undefined}
          className={cn(
            "cursor-pointer whitespace-nowrap disabled:cursor-default disabled:opacity-50",
            compact && "flex min-h-6 min-w-0 flex-auto items-center justify-center gap-0.5 rounded-item px-1 py-1 text-caption text-foreground data-[state=checked]:bg-shell-selected data-[state=checked]:font-semibold",
            compact && !option.icon && "shrink-0",
            (pane || inbox) && "text-muted-foreground hover:text-foreground",
            !compact && (pane
              ? "min-w-0 truncate flex min-h-7 items-center justify-center border-l-[0.5px] border-border px-[11px] py-[3px] text-footnote first:border-l-0 data-[state=checked]:bg-accent-soft data-[state=checked]:text-foreground"
              : inbox
              ? "min-w-0 truncate rounded-control border-[0.5px] border-transparent px-3 py-1 text-footnote data-[state=checked]:border-border data-[state=checked]:bg-background data-[state=checked]:text-foreground"
              : "min-h-6 flex-1 shrink-0 rounded-item px-3 py-1 text-control text-foreground data-[state=checked]:bg-background data-[state=checked]:font-semibold"),
          )}
        >
          {compact ? <>{option.icon}<span className="truncate">{option.label}</span></> : (option.icon ?? option.label)}
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}
