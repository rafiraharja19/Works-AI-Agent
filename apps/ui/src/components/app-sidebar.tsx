import { useRef } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { BookOpen, Inbox, ListChecks, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { useModalPanelFocus } from "@/hooks/use-modal-panel-focus";
import { SidebarRecents } from "@/components/sidebar-recents";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useAppShell, type SidebarMode } from "@/lib/app-shell";
import { startNewConversation } from "@/lib/chat-store";
import { cn } from "@/lib/utils";

/**
 * Sidebar navigasi aplikasi (docs/design/works-design.md §7, Lampiran A A3.1): Chat, Inbox (dengan badge), Knowledge, Tasks; Settings di
 * bawah. Di layar ≥ 900 px menempel di kiri; di layar sempit tampil sebagai overlay modal yang dibuka dari bilah atas.
 */
type AppSidebarProps = {
  /** Jumlah permintaan yang menunggu di Inbox. */
  pending: number;
  /** Settings tidak ditampilkan di browser jarak jauh. */
  showSettings: boolean;
  /** Dilipat pengguna: sidebar menempel disembunyikan (layar lebar). */
  collapsed?: boolean;
  /** `rail`: hanya ikon (layar lebar). Bawaan `expanded`. */
  mode?: SidebarMode;
  overlayOpen: boolean;
  onOverlayClose: () => void;
};

/** Baris nav (mockup `.row`): 34 px, radius kontrol 8, jarak 10, ikon 18. Aktif tidak tebal. */
const navRowBase = "flex min-h-[34px] w-full items-center gap-2.5 rounded-control px-2.5 py-0.5 text-body transition-colors";
const rowClass = cn(
  navRowBase,
  "text-foreground hover:bg-surface-2",
  "[&.active]:bg-selected [&.active]:text-foreground [&_svg]:size-[18px] [&_svg]:text-muted-foreground [&_svg]:shrink-0",
);

/** Logo "W" (mockup 14b `#sidebar-kanal`): kotak aksen 24 px; kata "Works" menyertainya hanya saat sidebar lebar. */
function SidebarLogo({ wordmark = true }: { wordmark?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-md bg-primary text-callout font-semibold text-primary-foreground">
        W
      </span>
      {wordmark ? <span className="text-body font-semibold">Works</span> : <span className="sr-only">Works</span>}
    </span>
  );
}

/** Rail: badge teks pindah ke sudut ikon (`top:2px; right:0`, mockup `.rail .bd`). */
function InboxBadge({ pending, rail = false }: { pending: number; rail?: boolean }) {
  if (pending <= 0) return null;
  return (
    <span
      aria-label={`${pending} waiting`}
      className={cn(
        "inline-flex items-center justify-center rounded-full text-caption",
        rail
          ? "absolute right-0 top-0.5 h-4 min-w-4 bg-primary px-1 font-semibold text-primary-foreground"
          : "ml-auto min-w-[18px] bg-accent/8 [.active_&]:bg-surface px-1.5 py-px text-accent",
      )}
    >
      {pending > 99 ? "99+" : pending}
    </span>
  );
}

function NavContent({ pending, showSettings, onNavigate, rail = false }: { pending: number; showSettings: boolean; onNavigate?: () => void; rail?: boolean }) {
  const navigate = useNavigate();
  const { setSearchOpen } = useAppShell();
  const railClass = rail ? "items-center [&_a]:relative [&_a]:size-9 [&_a]:min-h-9 [&_button]:size-9 [&_button]:min-h-9 [&_a]:justify-center [&_button]:justify-center [&_a]:p-0 [&_button]:p-0 [&_.nav-label]:sr-only" : "";
  return (
    <>
      <nav aria-label="Main" data-rail={rail || undefined} className={cn("flex flex-col gap-0.5", railClass)}>
        <UnstyledButton
          type="button"
          className={rowClass}
          onClick={() => {
            startNewConversation();
            void navigate({ to: "/chat" });
            onNavigate?.();
          }}
        >
          <Plus aria-hidden="true" />
          <span className="nav-label">New chat</span>
        </UnstyledButton>
        <UnstyledButton
          type="button"
          className={rowClass}
          onClick={() => {
            setSearchOpen(true);
            onNavigate?.();
          }}
        >
          <Search aria-hidden="true" />
          <span className="nav-label">Search</span>
          {rail ? null : (
            <span aria-hidden="true" className="ml-auto text-caption text-muted-foreground">
              Ctrl K
            </span>
          )}
        </UnstyledButton>
        <Link to="/inbox" className={rowClass} onClick={onNavigate}>
          <Inbox aria-hidden="true" />
          <span className="nav-label">Inbox</span>
          <InboxBadge pending={pending} rail={rail} />
        </Link>
        <Link to="/knowledge" search={{ tab: "memory" }} className={rowClass} onClick={onNavigate}>
          <BookOpen aria-hidden="true" />
          <span className="nav-label">Knowledge</span>
        </Link>
        <Link to="/tasks" search={{ tab: "scheduled" }} className={rowClass} onClick={onNavigate}>
          <ListChecks aria-hidden="true" />
          <span className="nav-label">Tasks</span>
        </Link>
      </nav>
      {rail ? <div className="flex-1" /> : <div className="-mx-2 flex min-h-0 flex-1 flex-col"><SidebarRecents /></div>}
      {showSettings ? (
        <div className={cn("border-t-[0.5px] border-border pt-2", rail && "flex justify-center [&_.nav-label]:sr-only")}>
          <Link to="/settings" search={{ section: "models" }} className={cn(rowClass, rail && "size-9 min-h-9 justify-center p-0")} onClick={onNavigate}>
            <Settings aria-hidden="true" />
            <span className="nav-label">Settings</span>
          </Link>
        </div>
      ) : null}
    </>
  );
}

function SidebarOverlay({ pending, showSettings, onClose }: { pending: number; showSettings: boolean; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModalPanelFocus({ active: true, modal: true, containerRef: panelRef, initialFocusRef: closeRef, onClose });
  return (
    <div className="min-[900px]:hidden">
      <div data-testid="app-sidebar-backdrop" className="fixed inset-0 z-(--z-rail) bg-[var(--overlay)]" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Main navigation"
        tabIndex={-1}
        className="fixed inset-y-0 left-0 z-(--z-modal) flex w-64 flex-col gap-0.5 border-r-[0.5px] border-border bg-surface px-2 py-2.5 shadow-(--shadow-window)"
      >
        <div className="flex items-center justify-between px-2.5">
          <SidebarLogo />
          <IconButton ref={closeRef} label="Close navigation" size={28} onClick={onClose}>
            <X aria-hidden="true" />
          </IconButton>
        </div>
        <NavContent pending={pending} showSettings={showSettings} onNavigate={onClose} />
      </div>
    </div>
  );
}

export function AppSidebar({ pending, showSettings, collapsed = false, mode = "expanded", overlayOpen, onOverlayClose }: AppSidebarProps) {
  const rail = mode === "rail";
  const { toggleRail } = useAppShell();
  return (
    <>
      <aside
        data-sidebar-mode={collapsed ? "hidden" : mode}
        className={cn(
          "hidden shrink-0 flex-col gap-0.5 overflow-hidden whitespace-nowrap border-r-[0.5px] border-border bg-surface px-2 py-2.5 transition-[width] duration-(--duration-base) ease-(--ease-standard)",
          rail ? "w-14" : "w-70",
          !collapsed && "min-[900px]:flex",
        )}
      >
        <div className={cn("app-toolbar-drag flex min-h-9 items-center", rail ? "justify-center" : "justify-between px-2.5")}>
          <SidebarLogo wordmark={!rail} />
          {rail ? null : (
            <IconButton label="Collapse sidebar" size={28} showTooltip data-no-drag="" onClick={toggleRail}>
              <PanelLeftClose aria-hidden="true" />
            </IconButton>
          )}
        </div>
        {rail ? (
          <IconButton label="Expand sidebar" size={36} showTooltip data-no-drag="" className="self-center" onClick={toggleRail}>
            <PanelLeftOpen aria-hidden="true" />
          </IconButton>
        ) : null}
        <NavContent pending={pending} showSettings={showSettings} rail={rail} />
      </aside>
      {overlayOpen ? <SidebarOverlay pending={pending} showSettings={showSettings} onClose={onOverlayClose} /> : null}
    </>
  );
}
