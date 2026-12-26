import { useState, type ReactNode, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { Gauge } from "lucide-react";

import { IconButton } from "@/components/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { memoryTone, readResources, type WorksData } from "@/lib/resources";
import { cn } from "@/lib/utils";

import { ResourcePanel } from "./resource-panel";

const ALERT_MS = 60_000;
export const ALERT_LABELS = { high: ", memory is high", full: ", memory is almost full" };

/** Pembacaan ringan untuk titik saat panel tertutup (rencana §4): sekali per menit; TanStack menghentikan interval saat jendela tersembunyi. Galat diam. */
export function useMemoryAlert(enabled: boolean) {
  const query = useQuery({ queryKey: ["resources", "alert"], queryFn: () => readResources("works"), enabled, refetchInterval: ALERT_MS, staleTime: ALERT_MS, retry: false });
  return query.isError || !query.data ? null : memoryTone(query.data as WorksData);
}

/** 36.10c: tombol `gauge` di kaki sidebar (RM-7, RM-10). Panel hanya terpasang saat terbuka, jadi polling 2 detik berhenti saat ditutup. */
export function ResourceButton({ className, onNavigate }: { className?: string; onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  const tone = useMemoryAlert(!open);
  return (
    <ResourcePopover open={open} onOpenChange={setOpen} onNavigate={onNavigate}>
      <PopoverTrigger asChild>
        <IconButton label={`Resources${tone ? ALERT_LABELS[tone] : ""}`} title="Resources" className={cn("relative", open && "bg-surface text-foreground", className)}>
          <Gauge aria-hidden="true" />
          {tone ? <span aria-hidden="true" className={cn("absolute top-1 right-1 size-2 rounded-full", tone === "full" ? "bg-destructive" : "bg-warning")} /> : null}
        </IconButton>
      </PopoverTrigger>
    </ResourcePopover>
  );
}

/** Panel Resources. `children` = pemicu atau jangkarnya; `returnFocus` dipakai bila jangkarnya bukan `PopoverTrigger` (menu ⋯). */
export function ResourcePopover({ open, onOpenChange, onNavigate, returnFocus, children }: { open: boolean; onOpenChange: (open: boolean) => void; onNavigate?: () => void; returnFocus?: RefObject<HTMLElement | null>; children: ReactNode }) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {children}
      <PopoverContent
        tone="panel"
        side="top"
        align="start"
        collisionPadding={10}
        aria-label="Resources"
        // Lapisan modal, bukan menu: dialog konfirmasi (dipasang belakangan) harus tampil di atas panel.
        className="z-(--z-modal) flex max-h-[min(660px,var(--radix-popover-content-available-height))] w-88 max-w-[calc(100vw-20px)] flex-col"
        onCloseAutoFocus={(event) => {
          if (!returnFocus) return;
          event.preventDefault();
          // Klik di luar pada kontrol lain sudah memindahkan fokus: jangan direbut.
          if (document.activeElement === document.body) returnFocus.current?.focus();
        }}
        onInteractOutside={(event) => {
          if (document.querySelector('[role="alertdialog"]')) event.preventDefault();
        }}
      >
        <ResourcePanel
          onClose={() => onOpenChange(false)}
          onNavigate={() => {
            onOpenChange(false);
            onNavigate?.();
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
