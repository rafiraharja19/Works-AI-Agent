import type { ReactNode } from "react";
import { PanelLeft } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { useAppShell } from "@/lib/app-shell";

/**
 * Toolbar per halaman (docs/design/works-design.md §7, Lampiran A A3): toggle sidebar, judul halaman, aksi utama di kanan.
 * Judul adalah satu-satunya <h1> halaman, jadi halaman tidak boleh punya judul besar sendiri.
 */
export function AppToolbar({ title, status, tabs, actions, bare, titleFade, trail }: { title: string; /** Jejak (N-2) sebagai ganti judul; halaman lalu menyediakan <h1> sendiri. */ trail?: ReactNode; /** Judul memudar saat percakapan menunggu input (L7.4). */ titleFade?: boolean; /** Toolbar chat (5.6, mockup `.tb`): tanpa tombol sidebar dan tanpa garis bawah, tinggi 46 px. */ bare?: boolean; /** Keadaan di samping judul (mis. "Working… 0:23" pada chat). */ status?: ReactNode; /** Segmented control bagian halaman (mis. Knowledge, Tasks). Di layar sempit pindah ke baris sendiri di bawah judul. */ tabs?: ReactNode; actions?: ReactNode }) {
  const { mode, docked, sidebarVisible, toggleRail } = useAppShell();
  return (
    <header className={bare ? "app-toolbar flex h-[46px] shrink-0 items-center gap-0.5 bg-background px-2.5" : "app-toolbar flex min-h-12 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 py-1 border-b border-border bg-background px-2 sm:px-3"}>
      {bare || docked ? null : <IconButton label="Toggle sidebar" size={28} showTooltip aria-expanded={sidebarVisible && !(docked && mode === "rail")} onClick={toggleRail}>
        <PanelLeft aria-hidden="true" />
      </IconButton>}
      {trail ? (
        <div className="flex min-w-0 flex-1 items-center text-muted-foreground">{trail}</div>
      ) : status ? (
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h1 className={`${bare ? "ml-1.5 min-w-0 truncate text-toolbar-title" : "min-w-0 truncate text-headline"}${titleFade ? " title-fade" : ""}`}>{title}</h1>
          {status}
        </div>
      ) : (
        <h1 className="min-w-0 flex-1 truncate text-headline">{title}</h1>
      )}
      {tabs ? <div className="order-last flex w-full min-w-0 overflow-x-auto pb-1 md:order-none md:w-auto md:pb-0">{tabs}</div> : null}
      {actions ? <div className={bare ? "flex shrink-0 items-center gap-0.5" : "flex shrink-0 items-center gap-1"}>{actions}</div> : null}
    </header>
  );
}
