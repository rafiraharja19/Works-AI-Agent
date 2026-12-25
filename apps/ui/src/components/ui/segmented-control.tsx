import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = { value: T; label: string; disabled?: boolean; /** Ikon menggantikan teks; `label` jadi nama aksesibel dan tooltip. */ icon?: ReactNode };

/**
 * Filter kanal sidebar (36.0f): pilihan berjarak sama rata tanpa kotak, yang aktif bergaris bawah 2 px. Di atas radio group Radix
 * sehingga panah kiri/kanan dan pembaca layar bekerja tanpa kode tambahan. Hanya untuk `sidebar-recents.tsx`;
 * pemilih nilai lain memakai `Select` (works-design.md Lampiran A §11).
 */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <RadioGroupPrimitive.Root
      aria-label={label}
      value={value}
      onValueChange={(next) => onChange(next as T)}
      orientation="horizontal"
      className={cn("inline-flex border-b border-border", className)}
    >
      {options.map((option) => (
        <RadioGroupPrimitive.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          data-hit
          // Di wadah yang digulir mendatar, peramban tidak menggeser pilihan yang baru terlihat sebagian.
          onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })}
          aria-label={option.icon ? option.label : undefined}
          title={option.icon ? option.label : undefined}
          className="relative flex h-7.5 min-w-0 flex-1 cursor-pointer items-center justify-center whitespace-nowrap text-footnote text-muted-foreground after:absolute after:inset-x-1/5 after:-bottom-px after:h-0.5 after:rounded-full hover:text-foreground disabled:cursor-default disabled:opacity-50 data-[state=checked]:text-foreground data-[state=checked]:after:bg-foreground"
        >
          {option.icon ?? option.label}
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}
