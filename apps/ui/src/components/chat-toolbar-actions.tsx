import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { PanelRight } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { MODE_LABEL, workModeApi } from "@/lib/work-mode";
import { cn } from "@/lib/utils";

/** Badge Mode di samping judul (mockup `.mode`): sumber tunggal query `["work-mode"]`; Plan berwarna accent. */
export function ChatModeBadge({ conversationId, enabled = true }: { conversationId: string | null; enabled?: boolean }) {
  const mode = useQuery({
    queryKey: ["work-mode", conversationId ?? "new"],
    queryFn: async () => (conversationId ? (await workModeApi.get(conversationId)).mode : (await workModeApi.lastMode()).last_mode),
    enabled,
    retry: false,
  }).data;
  // K-08: Manual adalah keadaan biasa; lencana hanya untuk Plan dan Auto.
  if (!mode || mode === "manual") return null;
  return (
    <span data-mode-badge={mode} className={cn("ml-2 shrink-0 rounded-full bg-surface px-2 py-px text-caption leading-normal", mode === "plan" ? "text-accent-link" : "text-muted-foreground")}>
      {MODE_LABEL[mode]}
    </span>
  );
}

/**
 * Aksi kanan di slot kanan `WorkspaceTabBar` untuk tab chat aktif: menu `⋯` dan toggle Session Rail (`◫`).
 * Side chat tidak punya tombol luar: lewat menu `⋯` dan `Ctrl+;`.
 */
export function ChatToolbarActions({
  railOpen,
  onToggleRail,
  running = false,
  menu,
  needYou,
}: {
  railOpen: boolean;
  /** undefined = inspector mati (New Chat): tombol toggle tidak dirender. */
  onToggleRail?: () => void;
  /** Ada run berjalan: titik aktivitas di toggle rail. */
  running?: boolean;
  menu: ReactNode;
  /** Ada nilainya = chat Boss: toggle yang sama membuka sidebar Items (35.5b). */
  needYou?: number;
}) {
  return (
    <>
      {menu}
      {onToggleRail ? (
        <IconButton
          label={needYou === undefined ? (railOpen ? "Hide session rail" : "Show session rail") : needYou ? `Items, ${needYou} need you` : "Items"}
          size={28}
          showTooltip
          pressed={railOpen}
          onClick={onToggleRail}
          className="relative"
          data-rail-toggle=""
        >
          <PanelRight aria-hidden="true" />
          {needYou && !railOpen ? <span data-needs-you="" aria-hidden="true" className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-surface-2 px-1 text-caption font-semibold leading-4 tabular-nums text-status-warning-text">{needYou}</span> : null}
          {running ? <span data-activity-dot="" aria-hidden="true" className="absolute right-[5px] top-[5px] size-1.5 rounded-full bg-status-warning" /> : null}
        </IconButton>
      ) : null}
    </>
  );
}
