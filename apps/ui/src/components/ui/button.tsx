import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * Tombol (docs/design/works-design.md §8 dan Lampiran A A4). Empat varian: `primary` (aksi utama, paling banyak satu per tampilan, SELALU ditulis eksplisit), `secondary` (bawaan),
 * `plain` (tanpa bingkai, untuk aksi tersier) dan `destructive`. Skala tinggi tepat 24/28/32/36 px (Fase 29.1), bawaan 32; `square` untuk tombol persegi
 * berikon. Hanya token desain; gerak memakai durasi dan kurva token. `IconButton`, `ToolbarButton`, dan `ButtonGroup` memakai skala yang sama.
 */
export type ControlSize = 24 | 28 | 32 | 36;

/** Tinggi, padding, dan ikon per skala; satu sumber untuk Button, IconButton, ToolbarButton, dan ButtonGroup. */
export const controlSizeClasses: Record<ControlSize, { box: string; icon: string }> = {
  24: { box: "h-6 min-w-6", icon: "[&_svg]:icon-sm" },
  28: { box: "h-7 min-w-7", icon: "[&_svg]:icon-md" },
  32: { box: "h-8 min-w-8", icon: "[&_svg]:icon-md" },
  36: { box: "h-9 min-w-9", icon: "[&_svg]:icon-md" },
};

const variantClasses = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control font-semibold cursor-pointer select-none transition-[color,background-color,transform,box-shadow] duration-(--duration-fast) ease-(--ease-standard) disabled:pointer-events-none disabled:opacity-40 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80",
        secondary: "border-hairline-strong bg-surface-2 text-foreground hover:bg-border active:bg-border-strong",
        plain: "text-foreground hover:bg-surface-2 active:bg-border",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90 active:bg-destructive/90",
      },
      size: {
        /** Mockup `.btn.sm` (25b.15): 12/400. Bekas `sm`. */
        "24": `${controlSizeClasses[24].box} px-2.5 text-control font-normal ${controlSizeClasses[24].icon}`,
        /** Halaman Tasks/Knowledge (P19): teks 11 (`text-footnote` di dalam `.page-scale`). Bekas `page`. */
        "28": `${controlSizeClasses[28].box} px-3 text-footnote ${controlSizeClasses[28].icon}`,
        /** Bawaan. Bekas `md` dan `icon`. */
        "32": `${controlSizeClasses[32].box} px-3.5 text-body ${controlSizeClasses[32].icon}`,
        "36": `${controlSizeClasses[36].box} px-4 text-body ${controlSizeClasses[36].icon}`,
      },
      square: { true: "px-0", false: "" },
    },
    compoundVariants: [
      { size: "24", variant: "primary", className: "border-[0.5px] border-primary" },
      { size: "24", variant: "destructive", className: "border-hairline-strong bg-background text-destructive-text hover:bg-surface active:bg-surface-2" },
      { size: "24", variant: "secondary", className: "bg-background hover:bg-surface active:bg-surface-2" },
      { size: "24", variant: "plain", className: "border-[0.5px] border-transparent text-accent-link hover:bg-surface active:bg-surface-2" },
    ],
    defaultVariants: {
      variant: "secondary",
      size: "32",
      square: false,
    },
  },
);

/** Lewat `cn()`: `compoundVariants` menimpa kelas dasar, jadi pemanggil langsung tidak boleh menerima kelas bertabrakan. */
type VariantProps2 = { variant?: "primary" | "secondary" | "plain" | "destructive" | null; size?: ControlSize; square?: boolean; className?: string };
const buttonVariants = ({ variant, size, square, className }: VariantProps2 = {}) =>
  cn(variantClasses({ variant, size: String(size ?? 32) as "32", square: square ?? false }), className);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, Omit<VariantProps2, "className"> {
  asChild?: boolean;
  /** Menunggu hasil: menonaktifkan klik dan memberi `aria-busy`. */
  loading?: boolean;
  /** Tombol toggle: mengisi `aria-pressed`. */
  pressed?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "secondary", size, square, asChild = false, loading, pressed, disabled, type, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    // Bawaan type="button" supaya tombol di dalam <form> tidak mengirim form tanpa sengaja; tidak dipaksakan pada elemen anak (asChild).
    const typeProps = asChild ? { type } : { type: type ?? "button" };
    return <Comp
        data-variant={variant}
        aria-busy={loading || undefined}
        aria-pressed={pressed}
        disabled={disabled || loading}
        className={cn(buttonVariants({ variant, size, square }), pressed && "bg-border", className)}
        ref={ref}
        {...typeProps}
        {...props}
      />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
