import type { ReactNode } from "react";
import { PanelLeft } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { useAppShell } from "@/lib/app-shell";

/**
 * Toolbar per halaman (docs/design/apple-design.md §3): toggle sidebar, judul halaman, aksi utama di kanan.
 * Judul adalah satu-satunya <h1> halaman, jadi halaman tidak boleh punya judul besar sendiri.
 */
export function AppToolbar({ title, status, tabs, actions }: { title: string; /** Keadaan di samping judul (mis. "Working… 0:23" pada chat). */ status?: ReactNode; /** Segmented control bagian halaman (mis. Knowledge, Tasks). Di layar sempit pindah ke baris sendiri di bawah judul. */ tabs?: ReactNode; actions?: ReactNode }) {
  const { mode, docked, sidebarVisible, toggleRail } = useAppShell();
  return (
    <header className="app-toolbar flex min-h-12 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 py-1 border-b border-border bg-background px-2 sm:px-3">
      <IconButton label="Toggle sidebar" size="sm" showTooltip aria-expanded={sidebarVisible && !(docked && mode === "rail")} onClick={toggleRail}>
        <PanelLeft aria-hidden="true" />
      </IconButton>
      {status ? (
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h1 className="min-w-0 truncate text-headline">{title}</h1>
          {status}
        </div>
      ) : (
        <h1 className="min-w-0 flex-1 truncate text-headline">{title}</h1>
      )}
      {tabs ? <div className="order-last flex w-full min-w-0 overflow-x-auto pb-1 md:order-none md:w-auto md:pb-0">{tabs}</div> : null}
      {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
    </header>
  );
}
