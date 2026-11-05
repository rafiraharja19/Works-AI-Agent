import { Children, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, PanelRight } from "lucide-react";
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
      className={cn("absolute inset-y-0 right-0 z-(--z-sheet) flex max-w-[85%] flex-col gap-2 overflow-y-auto border-l border-border bg-surface p-2", className)}
    >
      {Children.toArray(children).map((child) => (
        <FeatureBoundary key={(child as { key?: string }).key ?? undefined} label="rail-card" resetKey={resetKey}>
          {child}
        </FeatureBoundary>
      ))}
    </aside>
  );
}

/** Kartu sesi: header label + chevron (terbuka ▾, tertutup ▸) + ringkasan abu di kanan. */
export function InspectorCard({ title, summary, defaultOpen = true, children }: { title: string; summary?: ReactNode; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section aria-label={title} className="rounded-lg border border-border bg-card">
      <UnstyledButton
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center gap-1.5 rounded-lg px-3 py-2 text-left text-body font-semibold text-foreground "
      >
        {open ? <ChevronDown className="icon-sm shrink-0" aria-hidden="true" /> : <ChevronRight className="icon-sm shrink-0" aria-hidden="true" />}
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {summary ? <span className="shrink-0 text-footnote font-normal text-muted-foreground">{summary}</span> : null}
      </UnstyledButton>
      {open ? <div className="px-3 pb-3">{children}</div> : null}
    </section>
  );
}
