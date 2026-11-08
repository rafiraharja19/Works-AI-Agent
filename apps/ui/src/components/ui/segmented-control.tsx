import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";

import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = { value: T; label: string };

/**
 * Segmented control gaya macOS (docs/design/apple-design.md §4): 2–5 pilihan setara pada satu tampilan.
 * Dibangun di atas radio group Radix sehingga panah kiri/kanan dan pembaca layar bekerja tanpa kode tambahan.
 * `default` = `.seg` sidebar-kanal; `inbox` = `.seg` inbox (track lebih terang, teks lebih besar, aktif berhairline).
 * Label panjang tampil satu baris dengan ellipsis.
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
  variant?: "default" | "inbox";
}) {
  const inbox = variant === "inbox";
  return (
    <RadioGroupPrimitive.Root
      aria-label={label}
      value={value}
      onValueChange={(next) => onChange(next as T)}
      orientation="horizontal"
      data-variant={variant}
      className={cn(
        "inline-flex gap-0.5 p-0.5",
        inbox ? "rounded-control bg-surface" : "rounded-control bg-surface-2",
        className,
      )}
    >
      {options.map((option) => (
        <RadioGroupPrimitive.Item
          key={option.value}
          value={option.value}
          data-hit
          className={cn(
            "min-w-0 cursor-pointer truncate whitespace-nowrap text-muted-foreground hover:text-foreground",
            inbox
              ? "rounded-control border-[0.5px] border-transparent px-3 py-1 text-footnote data-[state=checked]:border-border data-[state=checked]:bg-background data-[state=checked]:text-foreground"
              : "flex-1 rounded-sm px-0.5 py-1 text-caption data-[state=checked]:bg-background data-[state=checked]:text-foreground",
          )}
        >
          {option.label}
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}
