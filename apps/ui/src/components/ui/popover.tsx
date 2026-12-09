import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";

import { cn } from "@/lib/utils";
import { MENU_ANIMATION, MENU_SURFACE } from "./menu-styles";

const Popover = PopoverPrimitive.Root;

const PopoverTrigger = PopoverPrimitive.Trigger;

const PopoverAnchor = PopoverPrimitive.Anchor;

/**
 * Empat nada popover (29.3). Nama dan perannya dari Orca `popover.tsx` (sumber kedua; mockup/PLAN diam),
 * warna/radius diterjemahkan ke token Works:
 * - `default`: kartu isi (bawaan sebelum 29.3, tidak berubah);
 * - `inverted`: callout kontras terhadap tema (`bg-foreground`/`text-background`);
 * - `menu`: sama dengan permukaan menu, untuk picker pencarian;
 * - `panel`: panel opak tanpa padding dalam untuk isi kaya (header lengket, gulir).
 */
export type PopoverTone = "default" | "inverted" | "menu" | "panel";

const TONE: Record<PopoverTone, string> = {
  default: "w-72 rounded-md border bg-popover p-4 text-popover-foreground shadow-popover",
  inverted: "rounded-lg bg-foreground p-2.5 text-footnote text-background shadow-popover",
  menu: cn(MENU_SURFACE, "overflow-hidden"),
  panel: "overflow-hidden rounded-xl border-hairline-strong bg-pop p-0 text-foreground shadow-popover",
};

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content> & { tone?: PopoverTone }
>(({ className, align = "center", sideOffset = 4, tone = "default", ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      data-tone={tone}
      className={cn(
        "z-(--z-menu) origin-(--radix-popover-content-transform-origin)",
        TONE[tone],
        MENU_ANIMATION,
        className,
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = PopoverPrimitive.Content.displayName;

export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor };
