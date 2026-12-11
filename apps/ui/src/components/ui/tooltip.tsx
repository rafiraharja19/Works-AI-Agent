"use client";

import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";

import { cn } from "@/lib/utils";

const TooltipProvider = TooltipPrimitive.Provider;

const Tooltip = TooltipPrimitive.Root;

const TooltipTrigger = TooltipPrimitive.Trigger;

const FALLBACK_WINDOW_CONTROLS_H = 48;

/** Tinggi strip tombol jendela dari token `--window-controls-h` agar tooltip tidak tertutup minimize/maximize/close. */
function windowControlsHeight(): number {
  if (typeof window === "undefined" || typeof document === "undefined") return FALLBACK_WINDOW_CONTROLS_H;
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue("--window-controls-h").trim();
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : FALLBACK_WINDOW_CONTROLS_H;
}

/** Tooltip terbalik (29.3): latar `foreground` + teks `background`, selalu kontras terhadap tema (Orca `tooltip.tsx` default; mockup/PLAN diam). */
const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 4, collisionPadding, ...props }, ref) => {
  const topPadding = windowControlsHeight();
  const resolvedCollisionPadding =
    collisionPadding === undefined
      ? { top: topPadding, right: 8, bottom: 8, left: 8 }
      : typeof collisionPadding === "number"
        ? { top: Math.max(collisionPadding, topPadding), right: collisionPadding, bottom: collisionPadding, left: collisionPadding }
        : { top: topPadding, ...collisionPadding };
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        ref={ref}
        sideOffset={sideOffset}
        collisionPadding={resolvedCollisionPadding}
        className={cn(
          "z-(--z-menu) overflow-hidden rounded-md bg-foreground px-3 py-1.5 text-footnote text-background animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-(--radix-tooltip-content-transform-origin)",
          className,
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
});
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
