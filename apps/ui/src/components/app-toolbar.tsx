import type { ReactNode } from "react";
import { PanelLeft } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { useAppShell } from "@/lib/app-shell";

/**
 * Toolbar per halaman (docs/design/apple-design.md §3): toggle sidebar, judul halaman, aksi utama di kanan.
 * Judul adalah satu-satunya <h1> halaman, jadi halaman tidak boleh punya judul besar sendiri.
 */
export function AppToolbar({ title, actions }: { title: string; actions?: ReactNode }) {
  const { sidebarVisible, toggleSidebar } = useAppShell();
  return (
    <header className="app-toolbar flex min-h-12 shrink-0 items-center gap-2 border-b border-border bg-background px-2 sm:px-3">
      <IconButton label="Toggle sidebar" size="sm" showTooltip aria-expanded={sidebarVisible} onClick={toggleSidebar}>
        <PanelLeft aria-hidden="true" />
      </IconButton>
      <h1 className="min-w-0 flex-1 truncate text-headline">{title}</h1>
      {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
    </header>
  );
}
