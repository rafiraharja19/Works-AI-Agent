import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, PanelRight, type LucideIcon } from "lucide-react";
import { FeatureBoundary } from "@/components/feature-boundary";
import { IconButton } from "@/components/icon-button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { DURATION_BASE, STAGGER } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Session rail (14b.5c, K3): panel melayang di kanan yang menampung kartu sesi. Ia tidak memindahkan kolom chat lewat
 * transform; area gulir diberi `padding-right` selebar rail oleh halaman chat. Tertutup bawaan, pilihan diingat.
 * 5.8: kartu mengambang tanpa latar/border; buka-tutup memakai opacity + translateX(24px) dan kartu masuk bertahap (STAGGER).
 */
export const SESSION_RAIL_WIDTH_PX = 258;
/** Sidebar Items (35.5b, mockup v3) lebih lebar: di 258 px judul dan pilihan terpotong. */
export const ITEMS_RAIL_WIDTH_PX = 320;
/** Jendela selebar ini atau lebih: rail menempel; lebih sempit: melayang menutupi chat. */
export const RAIL_DOCK_QUERY = "(min-width: 1280px)";
/** `--insw` (mockup side-chat v3): lebar rail + jarak kanan 18 + celah 6; ruang yang dicadangkan kolom gulir dan dock. */
export const SESSION_RAIL_INSET_PX = 282;
export const railInsetPx = (width: number) => width + SESSION_RAIL_INSET_PX - SESSION_RAIL_WIDTH_PX;
/** 11.2p: kolom tetap terpusat di area penuh dan hanya bergeser sejauh perlu agar tepi kanannya + 24 px tidak melewati tepi kiri rail (lebar 258 + kanan 18). Nilai = tambahan padding kanan (2 x geser, maksimal 276 = kolom menyempit alih-alih menimpa rail); `100%` = lebar area. */
export const railPushCss = (width: number) => `min(${width + 18}px, max(0px, calc(2 * (${width}px + 18px + 24px) + var(--chat-column-width) - 100%)))`;
export const SESSION_RAIL_PUSH_CSS = railPushCss(SESSION_RAIL_WIDTH_PX);
/** Kolom chat minimum (diukur dengan rail terbuka) sebelum rail yang docked menutup otomatis (mockup 5.8a). */
export const RAIL_MIN_COLUMN_PX = 620;
export function railNeedsAutoClose(docked: boolean, areaWidth: number, width = SESSION_RAIL_WIDTH_PX): boolean {
  return docked && areaWidth > 0 && areaWidth - railInsetPx(width) < RAIL_MIN_COLUMN_PX;
}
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
    <IconButton label={open ? "Hide session rail" : "Show session rail"} size={28} showTooltip pressed={open} onClick={onToggle} data-rail-toggle="">
      <PanelRight aria-hidden="true" />
    </IconButton>
  );
}

/** Klik di dalam menu/dialog yang dibuka dari kartu (portal) bukan klik di luar rail. */
const KEEP_OPEN_SELECTOR = "[data-session-rail],[data-rail-toggle],[role=menu],[role=dialog],[role=listbox],[data-radix-popper-content-wrapper]";

/**
 * 5.8b (mockup 5.8a): `docked=false` (jendela < 1280) membuat rail menjadi panel overlay di atas kolom chat (tanpa menggeser kolom).
 * Esc atau klik di luar memanggil `onDismiss`; fokus masuk ke rail saat dibuka pengguna dan kembali ke toggle saat Esc.
 */
export function SessionRail({ open, docked = true, onDismiss, resetKey, children, className, width = SESSION_RAIL_WIDTH_PX }: { width?: number; open: boolean; docked?: boolean; onDismiss?: () => void; resetKey?: unknown; children: ReactNode; className?: string }) {
  // Tetap terpasang sampai transisi tutup selesai; `shown` menyalakan transisi masuk satu frame setelah dipasang.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      const frame = window.requestAnimationFrame(() => setShown(true));
      return () => window.cancelAnimationFrame(frame);
    }
    setShown(false);
    const timer = window.setTimeout(() => setMounted(false), DURATION_BASE);
    return () => window.clearTimeout(timer);
  }, [open]);
  const asideRef = useRef<HTMLElement>(null);
  const startedOpenRef = useRef(open);
  const overlayOpen = !docked && shown;
  useEffect(() => {
    if (!overlayOpen) return;
    // Rail yang sudah terbuka saat dimuat tidak mencuri fokus.
    if (startedOpenRef.current) {
      startedOpenRef.current = false;
      return;
    }
    asideRef.current?.focus({ preventScroll: true });
  }, [overlayOpen]);
  useEffect(() => {
    if (!overlayOpen || !onDismiss) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      onDismiss();
      document.querySelector<HTMLElement>("[data-rail-toggle]")?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest(KEEP_OPEN_SELECTOR)) onDismiss();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [overlayOpen, onDismiss]);
  if (!mounted) return null;
  return (
    <aside
      ref={asideRef}
      tabIndex={docked ? undefined : -1}
      data-overlay={docked ? undefined : ""}
      aria-label="Session rail"
      data-session-rail=""
      data-docked={docked ? "" : undefined}
      data-state={shown ? "open" : "closed"}
      inert={!shown}
      style={{ width: docked ? width : width + 16 }}
      className={cn(
        "absolute right-3 top-1 z-(--z-rail) flex max-h-[calc(100%-8px)] max-w-[85%] flex-col gap-2 overflow-y-auto transition-[opacity,transform] duration-(--duration-base) ease-(--ease-standard) motion-reduce:transition-none",
        !docked && "right-2.5 rounded-lg bg-surface-2 p-2 shadow-popover outline-none",
        shown ? "translate-x-0 opacity-100" : "pointer-events-none translate-x-6 opacity-0",
        className,
      )}
    >
      {Children.toArray(children).map((child, index) => (
        <div
          key={(child as { key?: string }).key ?? index}
          data-rail-slot=""
          style={{ transitionDelay: shown ? `${index * STAGGER}ms` : "0ms" }}
          className={cn("empty:hidden transition-[opacity,transform] duration-(--duration-base) ease-(--ease-standard) motion-reduce:transition-none", shown ? "translate-x-0 opacity-100" : "translate-x-6 opacity-0")}
        >
          <FeatureBoundary label="rail-card" resetKey={resetKey}>
            {child}
          </FeatureBoundary>
        </div>
      ))}
    </aside>
  );
}

/** Kartu sesi (4.6, mockup `.card`; 11.1i SR1: tertutup bawaan, hanya Sources yang terbuka): ikon depan, judul, ringkasan abu, chevron paling akhir (berputar 90° saat terbuka). */
export function InspectorCard({ title, summary, icon: Icon, defaultOpen = false, action, children }: { title: string; summary?: ReactNode; icon?: LucideIcon; defaultOpen?: boolean; action?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section aria-label={title} data-state={open ? "open" : "closed"} className="overflow-hidden rounded-xl border-rail bg-chat-surface">
      <div className="relative">
      <UnstyledButton
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={cn("flex h-[38px] w-full items-center gap-2 px-3 text-left text-callout text-foreground hover:bg-surface-2", action && "pr-[68px]")}
      >
        {Icon ? <Icon className="size-[15px] shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
        <span className="min-w-0 truncate">{title}</span>
        {summary ? <span className="ml-auto shrink-0 text-footnote tabular-nums text-muted-foreground">{summary}</span> : null}
        <ChevronRight
          className={cn("icon-sm shrink-0 text-muted-foreground transition-transform duration-(--duration-fast) ease-(--ease-standard) motion-reduce:transition-none", !summary && "ml-auto", open && "rotate-90")}
          aria-hidden="true"
        />
      </UnstyledButton>
      {/* aksi header (mis. Settings) di antara ringkasan dan chevron; saudara tombol, bukan anak, agar tidak ada tombol bersarang */}
      {action ? <span className="absolute right-9 top-1/2 -translate-y-1/2">{action}</span> : null}
      </div>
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
