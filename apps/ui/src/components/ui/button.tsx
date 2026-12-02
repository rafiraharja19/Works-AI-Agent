import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * Tombol (docs/design/works-design.md §8 dan Lampiran A A4). Empat varian: `primary` (aksi utama, paling banyak satu per tampilan, SELALU ditulis eksplisit), `secondary` (bawaan),
 * `plain` (tanpa bingkai, untuk aksi tersier) dan `destructive`. Ukuran `md` (bawaan) dan `sm`; `icon` untuk tombol persegi
 * berikon. Hanya token desain; gerak memakai durasi dan kurva token.
 */
const variantClasses = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control text-body font-semibold cursor-pointer select-none transition-[color,background-color,transform,box-shadow] duration-(--duration-fast) ease-(--ease-standard) disabled:pointer-events-none disabled:opacity-40 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:icon-md [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80",
        secondary: "border-hairline-strong bg-surface-2 text-foreground hover:bg-border active:bg-border-strong",
        plain: "text-foreground hover:bg-surface-2 active:bg-border",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90 active:bg-destructive/80",
      },
      size: {
        md: "h-8 px-3.5",
        /** Mockup `.btn.sm` (25b.15): 13/400, 3x10, tinggi mengikuti teks. */
        sm: "px-2.5 py-[3px] text-control font-normal",
        /** Halaman Tasks/Knowledge (P19): 30 px, teks 13 (`text-footnote` di dalam `.page-scale`). Settings tetap `sm`. */
        page: "h-[30px] px-3 text-footnote",
        icon: "size-8 p-0",
      },
    },
    compoundVariants: [
      { size: "sm", variant: "primary", className: "border-[0.5px] border-primary" },
      { size: "sm", variant: "destructive", className: "border-hairline-strong bg-background text-destructive-text hover:bg-surface active:bg-surface-2" },
      { size: "sm", variant: "secondary", className: "bg-background hover:bg-surface active:bg-surface-2" },
      { size: "sm", variant: "plain", className: "border-[0.5px] border-transparent text-accent-link hover:bg-surface active:bg-surface-2" },
    ],
    defaultVariants: {
      variant: "secondary",
      size: "md",
    },
  },
);

/** Lewat `cn()`: `compoundVariants` menimpa kelas dasar, jadi pemanggil langsung tidak boleh menerima kelas bertabrakan. */
const buttonVariants = (props?: Parameters<typeof variantClasses>[0]) => cn(variantClasses(props));

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof variantClasses> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "secondary", size, asChild = false, type, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    // Bawaan type="button" supaya tombol di dalam <form> tidak mengirim form tanpa sengaja; tidak dipaksakan pada elemen anak (asChild).
    const typeProps = asChild ? { type } : { type: type ?? "button" };
    return <Comp data-variant={variant} className={cn(buttonVariants({ variant, size }), className)} ref={ref} {...typeProps} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
