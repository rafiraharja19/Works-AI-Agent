import { useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Archive, BookOpen, ChevronDown, EyeOff, Inbox, ListChecks, Plus, Search, Settings, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { sidebarRowBase, sidebarRowQuiet } from "@/components/ui/row-classes";
import { useModalPanelFocus } from "@/hooks/use-modal-panel-focus";
import { SidebarRecents } from "@/components/sidebar-recents";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useAppShell, type SidebarMode } from "@/lib/app-shell";
import { startNewConversation, toggleIncognito, useChatStore } from "@/lib/chat-store";
import { ChatArchiveDialog } from "@/components/chat-archive-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/**
 * Sidebar navigasi aplikasi (docs/design/apple-design.md §3, §3.1): Chat, Inbox (dengan badge), Knowledge, Tasks; Settings di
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

const rowClass = cn(
  sidebarRowBase,
  sidebarRowQuiet,
  "[&.active]:bg-surface-2 [&.active]:font-semibold [&.active]:text-foreground [&_svg]:icon-md [&_svg]:shrink-0",
);

/** Logo "W" (mockup 14b `#sidebar-kanal`): kotak aksen 24 px; kata "Works" menyertainya hanya saat sidebar lebar. */
function SidebarLogo({ wordmark = true }: { wordmark?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-md bg-primary text-footnote font-semibold text-primary-foreground">
        W
      </span>
      {wordmark ? <span className="text-headline">Works</span> : <span className="sr-only">Works</span>}
    </span>
  );
}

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

function NavContent({ pending, showSettings, onNavigate, rail = false }: { pending: number; showSettings: boolean; onNavigate?: () => void; rail?: boolean }) {
  const navigate = useNavigate();
  const { setSearchOpen } = useAppShell();
  const { incognito } = useChatStore();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const railClass = rail ? "items-center [&_a]:w-10 [&_button]:w-10 [&_a]:justify-center [&_button]:justify-center [&_a]:px-0 [&_button]:px-0 [&_.nav-label]:sr-only" : "";
  return (
    <>
      <nav aria-label="Main" data-rail={rail || undefined} className={cn("flex flex-col gap-1 p-2", railClass)}>
        <div className="flex items-center gap-1">
          <UnstyledButton
            type="button"
            className={cn(rowClass, "min-w-0 flex-1")}
            onClick={() => {
              startNewConversation();
              void navigate({ to: "/chat" });
              onNavigate?.();
            }}
          >
            <Plus aria-hidden="true" />
            <span className="nav-label">New chat</span>
          </UnstyledButton>
          {rail ? null : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton label="More chat options" size="sm">
                  <ChevronDown aria-hidden="true" />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[12rem] p-1.5">
                <DropdownMenuItem
                  onClick={() => {
                    toggleIncognito(!incognito);
                    void navigate({ to: "/chat" });
                    onNavigate?.();
                  }}
                  className="gap-2 rounded-lg"
                >
                  <EyeOff className="icon-md" aria-hidden="true" />
                  {incognito ? "Leave incognito chat" : "New incognito chat"}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setArchiveOpen(true)} className="gap-2 rounded-lg">
                  <Archive className="icon-md" aria-hidden="true" />
                  Archived chats
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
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
        </UnstyledButton>
        <Link to="/inbox" className={rowClass} onClick={onNavigate}>
          <Inbox aria-hidden="true" />
          <span className="nav-label">Inbox</span>
          <InboxBadge pending={pending} />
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
      {rail ? <div className="flex-1" /> : <SidebarRecents />}
      <ChatArchiveDialog open={archiveOpen} onOpenChange={setArchiveOpen} />
      {showSettings ? (
        <div className={cn("border-t border-border p-2", rail && "flex justify-center [&_.nav-label]:sr-only")}>
          <Link to="/settings" search={{ section: "models" }} className={cn(rowClass, rail && "w-10 justify-center px-0")} onClick={onNavigate}>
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
          <SidebarLogo />
          <IconButton ref={closeRef} label="Close navigation" size="sm" onClick={onClose}>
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
  return (
    <>
      <aside data-sidebar-mode={collapsed ? "hidden" : mode} className={cn("hidden shrink-0 flex-col border-r border-border bg-surface", rail ? "w-14" : "w-60", !collapsed && "min-[900px]:flex")}>
        <div className={cn("app-toolbar-drag flex min-h-12 items-center", rail ? "justify-center px-0" : "px-4")}>
          <SidebarLogo wordmark={!rail} />
        </div>
        <NavContent pending={pending} showSettings={showSettings} rail={rail} />
      </aside>
      {overlayOpen ? <SidebarOverlay pending={pending} showSettings={showSettings} onClose={onOverlayClose} /> : null}
    </>
  );
}
