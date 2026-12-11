import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Globe, Folder, PanelRight, SquareTerminal } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { describeError } from "@/lib/describe-error";
import { apiJson, showBrowser } from "@/lib/api";
import { notify } from "@/lib/notify";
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
 * Bilah ikon kanan header chat (5.6, mockup `.tb`): Globe · Folder · Terminal · menu ⋯ · toggle rail, urutan tetap.
 * Folder dan Terminal butuh jembatan Electron; tanpa folder kerja membuka folder home; tanpa jembatan tombolnya nonaktif (aria-disabled agar tooltip tetap muncul).
 * Side chat tidak punya tombol luar: lewat menu ⋯ dan Ctrl+;.
 */
export function ChatToolbarActions({
  conversationId,
  railOpen,
  onToggleRail,
  running = false,
  menu,
}: {
  conversationId: string | null;
  railOpen: boolean;
  /** undefined = inspector mati (New Chat): tombol toggle tidak dirender. */
  onToggleRail?: () => void;
  /** Ada run berjalan: titik aktivitas di toggle rail. */
  running?: boolean;
  menu: ReactNode;
}) {
  const bridge = typeof window === "undefined" ? undefined : window.works?.desktop;
  const folder =
    useQuery({
      queryKey: ["work-folder", conversationId],
      queryFn: () => apiJson<{ work_folder: string | null }>(`/api/conversations/${encodeURIComponent(conversationId as string)}/work-folder`),
      enabled: Boolean(conversationId),
      retry: false,
    }).data?.work_folder ?? "";
  // Selalu aktif bila ada jembatan; tanpa folder kerja, proses utama memakai folder home (argumen undefined).
  const canOpen = Boolean(bridge);
  const guard = (failed: string, action: (path?: string) => Promise<unknown>) => async () => {
    if (!canOpen) return;
    try {
      const result = await action(folder || undefined);
      if (typeof result === "string" && result) notify.error(`${failed} ${result}`);
    } catch (error) {
      notify.error(describeError(error).title || failed, { cause: error });
    }
  };
  const disabledProps = (enabled: boolean) => ({ "aria-disabled": enabled ? undefined : true });
  return (
    <>
      <IconButton
        label="Show browser"
        showTooltip
        onClick={() => void showBrowser().catch((error) => notify.error("Could not show the browser.", { cause: error }))}
      >
        <Globe aria-hidden="true" />
      </IconButton>
      <IconButton
        label="Open work folder"
        tooltip={folder ? "Open work folder" : "Open home folder"}
        {...disabledProps(canOpen)}
        onClick={guard("Could not open the folder.", (path) => bridge!.openFolder(path))}
      >
        <Folder aria-hidden="true" />
      </IconButton>
      <IconButton
        label="Open terminal"
        tooltip={folder ? "Open terminal" : "Open terminal in home"}
        {...disabledProps(canOpen)}
        onClick={guard("Could not open the terminal.", (path) => bridge!.openTerminal(path))}
      >
        <SquareTerminal aria-hidden="true" />
      </IconButton>
      {menu}
      {onToggleRail ? (
        <IconButton
          label={railOpen ? "Hide session rail" : "Show session rail"}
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
