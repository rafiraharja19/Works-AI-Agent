import { Children, useState, type ReactNode } from "react";
import { ChevronRight, PanelRight, type LucideIcon } from "lucide-react";
import { FeatureBoundary } from "@/components/feature-boundary";
import { IconButton } from "@/components/icon-button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { cn } from "@/lib/utils";

/**
 * Session rail (14b.5c, K3): panel melayang di kanan yang menampung kartu sesi. Ia tidak memindahkan kolom chat lewat
 * transform; area gulir diberi `padding-right` selebar rail oleh halaman chat. Tertutup bawaan, pilihan diingat.
 */
export const SESSION_RAIL_WIDTH_PX = 320;
const RAIL_KEY = "works.sessionRail";

export function readRailOpen(): boolean {
  try {
    return window.localStorage.getItem(RAIL_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeRailOpen(open: boolean): void {
  try {
    window.localStorage.setItem(RAIL_KEY, open ? "1" : "0");
  } catch {
    // penyimpanan diblokir: pilihan tetap berlaku untuk sesi ini
  }
}

/** Ikon pertama di bilah ikon kanan atas toolbar: Hide/Show session rail. */
export function SessionRailToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <IconButton label={open ? "Hide session rail" : "Show session rail"} size="sm" showTooltip pressed={open} onClick={onToggle} data-rail-toggle="">
      <PanelRight aria-hidden="true" />
    </IconButton>
  );
}

export function SessionRail({ open, docked = true, resetKey, children, className }: { open: boolean; docked?: boolean; resetKey?: unknown; children: ReactNode; className?: string }) {
  if (!open) return null;
  return (
    <aside
      aria-label="Session rail"
      data-session-rail=""
      data-docked={docked ? "" : undefined}
      style={{ width: SESSION_RAIL_WIDTH_PX }}
      className={cn("absolute inset-y-0 right-0 z-(--z-rail) flex max-w-[85%] flex-col gap-2 overflow-y-auto border-l border-border bg-surface p-2", className)}
    >
      {Children.toArray(children).map((child) => (
        <FeatureBoundary key={(child as { key?: string }).key ?? undefined} label="rail-card" resetKey={resetKey}>
          {child}
        </FeatureBoundary>
      ))}
    </aside>
  );
}

/** Kartu sesi (4.6, mockup `.card`): ikon depan, judul, ringkasan abu, chevron paling akhir (berputar 90° saat terbuka). */
export function InspectorCard({ title, summary, icon: Icon, defaultOpen = true, children }: { title: string; summary?: ReactNode; icon?: LucideIcon; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section aria-label={title} data-state={open ? "open" : "closed"} className="overflow-hidden rounded-card border-hairline bg-background">
      <UnstyledButton
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex h-[38px] w-full items-center gap-2 px-3 text-left text-callout text-foreground hover:bg-surface"
      >
        {Icon ? <Icon className="size-[15px] shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
        <span className="min-w-0 truncate">{title}</span>
        {summary ? <span className="ml-auto shrink-0 text-footnote tabular-nums text-muted-foreground">{summary}</span> : null}
        <ChevronRight
          className={cn("icon-sm shrink-0 text-muted-foreground transition-transform duration-(--duration-fast) ease-(--ease-standard) motion-reduce:transition-none", !summary && "ml-auto", open && "rotate-90")}
          aria-hidden="true"
        />
      </UnstyledButton>
      {/* grid 0fr→1fr: animasi tinggi 250ms tanpa batas max-height yang memotong isi panjang */}
      <div
        inert={!open}
        className={cn("grid transition-[grid-template-rows] duration-(--duration-base) ease-(--ease-standard) motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="px-3 pb-2.5 pt-0.5 text-footnote text-muted-foreground">{children}</div>
        </div>
      </div>
    </section>
  );
}

/** Baris isi kartu (mockup `.li`): 24px, gap 8, ikon 14px muted. Dipakai P6. */
export function RailRow({ icon: Icon, children, className }: { icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex h-6 items-center gap-2 overflow-hidden whitespace-nowrap", className)}>
      {Icon ? <Icon className="icon-sm shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
      {children}
    </div>
  );
}
