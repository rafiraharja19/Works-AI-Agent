import type { ReactNode } from "react";
import { PanelRight, TriangleAlert } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { useChatMode } from "@/lib/full-access";
import { MODE_LABEL } from "@/lib/work-mode";

/** Lencana Full access di header pane chat (31d.2): tidak bisa disembunyikan. Plan dan Auto cukup terlihat di composer. */
export function FullAccessPill() {
  return (
    <span data-mode-badge="full_access" className="mr-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-status-warning-bg px-2 py-px text-caption font-semibold leading-normal text-status-warning-text">
      <TriangleAlert className="icon-sm" aria-hidden />
      {MODE_LABEL.full_access}
    </span>
  );
}

export function FullAccessBadge({ conversationId, enabled = true }: { conversationId: string | null; enabled?: boolean }) {
  const { mode } = useChatMode(conversationId, { enabled });
  return mode === "full_access" ? <FullAccessPill /> : null;
}

/**
 * Aksi kanan di slot kanan `WorkspaceTabBar` untuk tab chat aktif: menu `⋯` dan toggle Session Rail (`◫`).
 * Side chat tidak punya tombol luar: lewat menu `⋯` dan `Ctrl+;`.
 */
export function ChatToolbarActions({
  conversationId = null,
  railOpen,
  onToggleRail,
  running = false,
  menu,
}: {
  conversationId?: string | null;
  railOpen: boolean;
  /** undefined = inspector mati (New Chat): tombol toggle tidak dirender. */
  onToggleRail?: () => void;
  /** Ada run berjalan: titik aktivitas di toggle rail. */
  running?: boolean;
  menu: ReactNode;
}) {
  return (
    <>
      {conversationId ? <FullAccessBadge conversationId={conversationId} /> : null}
      {menu}
      {onToggleRail ? (
        <IconButton
          label={railOpen ? "Hide session rail" : "Show session rail"}
          size={28}
          showTooltip
          pressed={railOpen}
          onClick={onToggleRail}
          className="relative"
          data-rail-toggle=""
        >
          <PanelRight aria-hidden="true" />
          {running ? <span data-activity-dot="" aria-hidden="true" className="absolute right-[5px] top-[5px] size-1.5 rounded-full bg-status-warning" /> : null}
        </IconButton>
      ) : null}
    </>
  );
}
