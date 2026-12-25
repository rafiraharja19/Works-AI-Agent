import { useState } from "react";
import { Gauge } from "lucide-react";

import { IconButton } from "@/components/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

import { ResourcePanel } from "./resource-panel";

/** 36.10c: tombol `gauge` di kaki sidebar (RM-7, RM-10). Panel hanya terpasang saat terbuka, jadi tidak ada polling saat tertutup. */
export function ResourceButton({ className, onNavigate }: { className?: string; onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <IconButton label="Resources" title="Resources" className={cn(open && "bg-surface text-foreground", className)}>
          <Gauge aria-hidden="true" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        tone="panel"
        side="top"
        align="start"
        collisionPadding={10}
        aria-label="Resources"
        // Lapisan modal, bukan menu: dialog konfirmasi (dipasang belakangan) harus tampil di atas panel.
        className="z-(--z-modal) flex max-h-[min(660px,var(--radix-popover-content-available-height))] w-110 max-w-[calc(100vw-20px)] flex-col"
        onInteractOutside={(event) => {
          if (document.querySelector('[role="alertdialog"]')) event.preventDefault();
        }}
      >
        <ResourcePanel
          onClose={() => setOpen(false)}
          onNavigate={() => {
            setOpen(false);
            onNavigate?.();
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
