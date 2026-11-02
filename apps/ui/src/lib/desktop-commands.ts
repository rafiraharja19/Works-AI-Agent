import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useShortcuts } from "@/hooks/use-shortcut";
import { isRemoteBrowser } from "@/lib/api";
import { startNewConversation } from "@/lib/chat-store";

export type AppCommand = "new-chat" | "settings" | "toggle-sidebar" | "search" | "go-chat" | "go-inbox" | "go-knowledge" | "go-tasks";

type Navigate = ReturnType<typeof useNavigate>;

/** Satu pelaksana untuk menu Electron (apps/desktop/src/app-menu.mjs) dan shortcut keyboard global. */
export function runAppCommand(command: string, navigate: Navigate, toggleSidebar: () => void, openSearch: () => void = () => undefined) {
  switch (command as AppCommand) {
    case "new-chat":
      void navigate({ to: "/chat" });
      startNewConversation();
      break;
    case "settings":
      void navigate({ to: "/settings", search: { section: "models" } });
      break;
    case "toggle-sidebar":
      toggleSidebar(); // memutar expanded → rail → hidden (14b.2)
      break;
    case "search":
      openSearch();
      break;
    case "go-chat":
      void navigate({ to: "/chat" });
      break;
    case "go-inbox":
      void navigate({ to: "/inbox" });
      break;
    case "go-knowledge":
      void navigate({ to: "/knowledge", search: { tab: "memory" } });
      break;
    case "go-tasks":
      void navigate({ to: "/tasks", search: { tab: "scheduled" } });
      break;
  }
}

/** Perintah dari menu aplikasi Electron. Di browser biasa jembatan tidak ada dan tidak terjadi apa-apa. */
export function useDesktopCommands(toggleSidebar: () => void, openSearch?: () => void) {
  const navigate = useNavigate();
  useEffect(() => {
    return window.works?.desktop?.onCommand?.((command) => runAppCommand(command, navigate, toggleSidebar, openSearch));
  }, [navigate, toggleSidebar, openSearch]);
}

/** Kombinasi shortcut global dan perintahnya (sumber tunggal; menu Electron memakai accelerator yang sama). */
export const GLOBAL_SHORTCUTS: ReadonlyArray<readonly [combo: string, command: AppCommand]> = [
  ["mod+n", "new-chat"],
  ["mod+,", "settings"],
  ["mod+\\", "toggle-sidebar"],
  ["mod+k", "search"],
  ["mod+1", "go-chat"],
  ["mod+2", "go-inbox"],
  ["mod+3", "go-knowledge"],
  ["mod+4", "go-tasks"],
];

/** Rute alur masuk: shortcut global tidak boleh melewatinya (wizard awal dan pairing perangkat). */
const ENTRY_ROUTES = ["/setup", "/pair"];

/** Shortcut global (cakupan `global`, juga di kolom isian): Ctrl+N, Ctrl+, Ctrl+\ (memutar sidebar), Ctrl+K (Search), Ctrl+1…4. Mati di alur masuk; Settings mati di akses remote. */
export function useGlobalShortcuts(toggleSidebar: () => void, descriptions: Record<AppCommand, string>, openSearch?: () => void) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const inEntryFlow = ENTRY_ROUTES.some((route) => pathname.startsWith(route));
  useShortcuts(
    GLOBAL_SHORTCUTS.map(([combo, command]) => ({
      combo,
      scope: "global" as const,
      enabled: !inEntryFlow && !(command === "settings" && isRemoteBrowser()),
      allowInInput: true,
      description: descriptions[command],
      handler: () => runAppCommand(command, navigate, toggleSidebar, openSearch),
    })),
  );
}
