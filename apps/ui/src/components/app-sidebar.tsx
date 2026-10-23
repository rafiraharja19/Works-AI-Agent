import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, Inbox, ListChecks, MessageSquare, Settings, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { sidebarRowBase, sidebarRowQuiet } from "@/components/ui/row-classes";
import { useModalPanelFocus } from "@/hooks/use-modal-panel-focus";
import { cn } from "@/lib/utils";

/**
 * Sidebar navigasi aplikasi (docs/design/apple-design.md §3, §3.1): Chat, Inbox (dengan badge), Knowledge, Tasks; Settings di
 * bawah. Di layar ≥ 768 px menempel di kiri; di layar sempit tampil sebagai overlay modal yang dibuka dari bilah atas.
 */
type AppSidebarProps = {
  /** Jumlah permintaan yang menunggu di Inbox. */
  pending: number;
  /** Settings tidak ditampilkan di browser jarak jauh. */
  showSettings: boolean;
  /** Dilipat pengguna: sidebar menempel disembunyikan (layar lebar). */
  collapsed?: boolean;
  overlayOpen: boolean;
  onOverlayClose: () => void;
};

const rowClass = cn(
  sidebarRowBase,
  sidebarRowQuiet,
  "[&.active]:bg-surface-2 [&.active]:font-semibold [&.active]:text-foreground [&_svg]:icon-md [&_svg]:shrink-0",
);

function InboxBadge({ pending }: { pending: number }) {
  if (pending <= 0) return null;
  return (
    <span
      aria-label={`${pending} waiting`}
      className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-footnote font-semibold text-primary-foreground"
    >
      {pending > 99 ? "99+" : pending}
    </span>
  );
}

function NavContent({ pending, showSettings, onNavigate }: { pending: number; showSettings: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-1 p-2">
      <Link to="/chat" className={rowClass} onClick={onNavigate}>
        <MessageSquare aria-hidden="true" />
        Chat
      </Link>
      <Link to="/inbox" className={rowClass} onClick={onNavigate}>
        <Inbox aria-hidden="true" />
        Inbox
        <InboxBadge pending={pending} />
      </Link>
      <Link to="/knowledge" search={{ tab: "memory" }} className={rowClass} onClick={onNavigate}>
        <BookOpen aria-hidden="true" />
        Knowledge
      </Link>
      <Link to="/tasks" search={{ tab: "scheduled" }} className={rowClass} onClick={onNavigate}>
        <ListChecks aria-hidden="true" />
        Tasks
      </Link>
      {showSettings ? (
        <Link to="/settings" search={{ section: "models" }} className={cn(rowClass, "mt-auto")} onClick={onNavigate}>
          <Settings aria-hidden="true" />
          Settings
        </Link>
      ) : null}
    </nav>
  );
}

function SidebarOverlay({ pending, showSettings, onClose }: { pending: number; showSettings: boolean; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModalPanelFocus({ active: true, modal: true, containerRef: panelRef, initialFocusRef: closeRef, onClose });
  return (
    <div className="md:hidden">
      <div data-testid="app-sidebar-backdrop" className="fixed inset-0 z-40 bg-[var(--overlay)]" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Main navigation"
        tabIndex={-1}
        className="fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-border bg-surface shadow-(--shadow-window)"
      >
        <div className="flex items-center justify-between px-4 pt-3">
          <span className="text-headline">Works</span>
          <IconButton ref={closeRef} label="Close navigation" size="sm" onClick={onClose}>
            <X aria-hidden="true" />
          </IconButton>
        </div>
        <NavContent pending={pending} showSettings={showSettings} onNavigate={onClose} />
      </div>
    </div>
  );
}

export function AppSidebar({ pending, showSettings, collapsed = false, overlayOpen, onOverlayClose }: AppSidebarProps) {
  return (
    <>
      <aside className={cn("hidden w-52 shrink-0 flex-col border-r border-border bg-surface", !collapsed && "md:flex")}>
        <div className="app-toolbar-drag flex min-h-12 items-center px-4 text-headline">Works</div>
        <NavContent pending={pending} showSettings={showSettings} />
      </aside>
      {overlayOpen ? <SidebarOverlay pending={pending} showSettings={showSettings} onClose={onOverlayClose} /> : null}
    </>
  );
}
