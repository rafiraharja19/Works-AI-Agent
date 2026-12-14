import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useShortcuts } from "@/hooks/use-shortcut";
import { isRemoteBrowser } from "@/lib/api";
import { startNewConversation } from "@/lib/chat-store";
import { openNewChatWorkspaceTab } from "@/lib/workspace";
import appCommands from "../../../desktop/src/app-commands.json";

export type AppCommand = "new-chat" | "settings" | "toggle-sidebar" | "search" | "go-chat" | "go-inbox" | "go-knowledge" | "go-tasks" | "side-chat" | "shortcuts";

/** Peristiwa untuk perintah menu yang pelaksananya ada di komponen lain (root: dialog shortcut; chat: side chat). Side chat tidak berbuat apa-apa di luar rute chat (keputusan pemilik 2026-11-19). */
export const APP_COMMAND_EVENT = "works:app-command";

type Navigate = ReturnType<typeof useNavigate>;

/** Satu pelaksana untuk menu Electron (apps/desktop/src/app-menu.mjs) dan shortcut keyboard global. */
export function runAppCommand(command: string, navigate: Navigate, toggleSidebar: () => void, openSearch: () => void = () => undefined) {
  switch (command as AppCommand) {
    case "new-chat":
      openNewChatWorkspaceTab();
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
    case "side-chat":
    case "shortcuts":
      window.dispatchEvent(new CustomEvent(APP_COMMAND_EVENT, { detail: command }));
      break;
  }
}

/** Pasang pendengar untuk perintah menu `side-chat`/`shortcuts` di komponen pelaksananya. */
export function useAppCommandEvent(command: AppCommand, handler: () => void) {
  useEffect(() => {
    const listen = (event: Event) => {
      if ((event as CustomEvent<string>).detail === command) handler();
    };
    window.addEventListener(APP_COMMAND_EVENT, listen);
    return () => window.removeEventListener(APP_COMMAND_EVENT, listen);
  }, [command, handler]);
}

/** Perintah dari menu aplikasi Electron. Di browser biasa jembatan tidak ada dan tidak terjadi apa-apa. */
export function useDesktopCommands(toggleSidebar: () => void, openSearch?: () => void) {
  const navigate = useNavigate();
  useEffect(() => {
    return window.works?.desktop?.onCommand?.((command) => runAppCommand(command, navigate, toggleSidebar, openSearch));
  }, [navigate, toggleSidebar, openSearch]);
}

/** Kombinasi shortcut global dan perintahnya. Sumber tunggal: apps/desktop/src/app-commands.json (menu Electron membangun akselerator dari berkas yang sama). */
export const GLOBAL_SHORTCUTS: ReadonlyArray<readonly [combo: string, command: AppCommand]> = appCommands.filter((entry) => !("handler" in entry)).map((entry) => [entry.combo, entry.command as AppCommand]);

/** Rute alur masuk: shortcut global tidak boleh melewatinya (pairing perangkat). */
const ENTRY_ROUTES = ["/pair"];

/** Shortcut global (cakupan `global`, juga di kolom isian): Ctrl+N, Ctrl+, Ctrl+B (memutar sidebar), Ctrl+K (Search), Ctrl+1…4. Mati di alur masuk; Settings mati di akses remote. */
export function useGlobalShortcuts(toggleSidebar: () => void, descriptions: Partial<Record<AppCommand, string>>, openSearch?: () => void) {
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
