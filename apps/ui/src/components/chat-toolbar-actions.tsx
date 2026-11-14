import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Globe, Folder, PanelRight, SquareTerminal } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { describeError } from "@/components/kit";
import { apiJson, showBrowser } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { workModeApi } from "@/lib/work-mode";
import { cn } from "@/lib/utils";

/** Badge Mode di samping judul (mockup `.mode`): sumber tunggal query `["work-mode"]`; Plan berwarna accent. */
export function ChatModeBadge({ conversationId, enabled = true }: { conversationId: string | null; enabled?: boolean }) {
  const { t } = useI18n();
  const mode = useQuery({
    queryKey: ["work-mode", conversationId ?? "new"],
    queryFn: async () => (conversationId ? (await workModeApi.get(conversationId)).mode : (await workModeApi.lastMode()).last_mode),
    enabled,
    retry: false,
  }).data;
  if (!mode) return null;
  return (
    <span data-mode-badge={mode} className={cn("ml-2 shrink-0 rounded-full bg-surface px-2 py-px text-caption leading-normal", mode === "plan" ? "text-accent-link" : "text-muted-foreground")}>
      {t(`bot.mode_${mode}`)}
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
  onToggleRail: () => void;
  /** Ada run berjalan: titik aktivitas di toggle rail. */
  running?: boolean;
  menu: ReactNode;
}) {
  const { t } = useI18n();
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
      notify.error(describeError(error) || failed, { cause: error });
    }
  };
  const disabledProps = (enabled: boolean) => ({ "aria-disabled": enabled ? undefined : true });
  return (
    <>
      <IconButton
        label={t("bot.tbShowBrowser")}
        showTooltip
        onClick={() => void showBrowser().catch((error) => notify.error(t("bot.tbBrowserFailed"), { cause: error }))}
      >
        <Globe aria-hidden="true" />
      </IconButton>
      <IconButton
        label={t("bot.tbOpenFolder")}
        tooltip={folder ? t("bot.tbOpenFolder") : t("bot.tbOpenHome")}
        {...disabledProps(canOpen)}
        onClick={guard(t("bot.tbFolderFailed"), (path) => bridge!.openFolder(path))}
      >
        <Folder aria-hidden="true" />
      </IconButton>
      <IconButton
        label={t("bot.tbOpenTerminal")}
        tooltip={folder ? t("bot.tbOpenTerminal") : t("bot.tbOpenTerminalHome")}
        {...disabledProps(canOpen)}
        onClick={guard(t("bot.tbTerminalFailed"), (path) => bridge!.openTerminal(path))}
      >
        <SquareTerminal aria-hidden="true" />
      </IconButton>
      {menu}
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
    </>
  );
}
