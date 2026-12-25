import { Outlet, createRootRoute, useRouter, useRouterState, type ErrorComponentProps } from "@tanstack/react-router";
import { AppToaster } from "@/components/ui/app-toaster";
import { BotQueueBridge } from "@/components/bots/bot-queue-bridge";
import { CrossTeamSignalBridge } from "@/components/bots/cross-team-signal-bridge";
import { MotionConfig } from "framer-motion";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { ChatHistorySearchModal } from "@/components/chat-history-search-modal";
import { NotFoundPage } from "@/components/route-pages";
import { UiZoomIndicator } from "@/components/ui-zoom-indicator";
import { ShortcutHelpDialog } from "@/components/shortcut-help-dialog";
import { WorkspaceProvider } from "@/components/workspace";
import { useShortcut } from "@/hooks/use-shortcut";
import { AppShellProvider, useAppShell } from "@/lib/app-shell";
import { ConfirmHost } from "@/lib/confirm";
import { isRemoteBrowser } from "@/lib/api";
import { useAppCommandEvent, useDesktopCommands, useGlobalShortcuts } from "@/lib/desktop-commands";
import { useInboxCount } from "@/lib/inbox-api";
import { APPEARANCE_EVENT, getAppearance, motionConfigValue } from "@/lib/appearance";

/** Halaman cadangan sederhana (14b.5b); versi lengkap `NotFoundPage` dibuat di 14b.12d. */
function RootError({ error }: ErrorComponentProps) {
  console.error("Route error", error);
  return (
    <div role="alert" className="flex h-dvh flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground">
      <p role="heading" aria-level={1} className="text-title font-semibold">Something went wrong</p>
      <p className="max-w-sm text-body text-muted-foreground">This page could not be shown. Your conversations are safe.</p>
      <a href="#/chat" className="text-body font-semibold text-accent-link hover:underline" onClick={() => window.location.reload()}>
        Reload Works
      </a>
    </div>
  );
}

export const Route = createRootRoute({ component: RootLayout, errorComponent: RootError, notFoundComponent: NotFoundPage });

function Shell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // Settings layar penuh (36.0a): sidebar aplikasi disembunyikan (tetap terpasang agar fokus bisa kembali ke pemicu).
  const settingsOpen = pathname === "/settings" && !isRemoteBrowser();
  // Pemicu dicatat di render ini: sidebar belum tersembunyi, jadi Chromium belum melepas fokusnya.
  const settingsOpener = useRef<Element | null>(null);
  if (settingsOpen) settingsOpener.current ??= document.activeElement;
  useEffect(() => {
    if (settingsOpen) return;
    const from = settingsOpener.current;
    settingsOpener.current = null;
    if (!(from instanceof HTMLElement) || from === document.body || !from.isConnected) return;
    // Penanda dibaca auto-focus composer: halaman yang dipasang ulang tidak merebut fokus yang baru dikembalikan.
    from.setAttribute("data-restored-focus", "");
    from.addEventListener("blur", () => from.removeAttribute("data-restored-focus"), { once: true });
    from.focus();
  }, [settingsOpen]);
  const pending = useInboxCount();
  const { collapsed, mode, overlayOpen, closeOverlay, cycleMode, searchOpen, setSearchOpen } = useAppShell();
  const openSearch = useCallback(() => setSearchOpen(true), [setSearchOpen]);
  useDesktopCommands(cycleMode, openSearch);
  const router = useRouter();
  useGlobalShortcuts(cycleMode, {
    "new-chat": "New chat",
    settings: "Open Settings",
    "toggle-sidebar": "Cycle sidebar (expanded, rail, hidden)",
    search: "Search conversations and memory",
    "go-chat": "Go to Chat",
    "go-inbox": "Go to Inbox",
    "go-memory": "Go to Memory",
    "go-tasks": "Go to Tasks",
  }, openSearch);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const openShortcutHelp = useCallback(() => setShortcutHelpOpen(true), []);
  useAppCommandEvent("shortcuts", openShortcutHelp);
  useShortcut("mod+/", openShortcutHelp, { scope: "global", allowInInput: true, description: "View keyboard shortcuts" });
  // Jendela OS side chat: tanpa sidebar dan toolbar aplikasi.
  if (pathname === "/side-chat-window") return <Outlet />;
  return (
    <WorkspaceProvider>
      <div className="flex h-dvh overflow-hidden bg-background text-foreground">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-(--z-modal) focus:rounded-md focus:bg-background focus:px-3 focus:py-2 ">
          Skip to content
        </a>
        <div data-app-sidebar-slot="" className={settingsOpen ? "hidden" : "contents"}>
          <AppSidebar pending={pending} showSettings collapsed={collapsed} mode={mode} overlayOpen={overlayOpen} onOverlayClose={closeOverlay} />
        </div>
        {/* Toolbar (toggle sidebar, judul, aksi) dirender oleh setiap halaman: lihat AppToolbar. */}
        <main id="main" className="relative flex min-w-0 min-h-0 flex-1 flex-col">
          <Outlet />
        </main>
        <ChatHistorySearchModal open={searchOpen} onOpenChange={setSearchOpen} />
        <ShortcutHelpDialog open={shortcutHelpOpen} onOpenChange={setShortcutHelpOpen} />
        <ConfirmHost />
        <CrossTeamSignalBridge />
        <BotQueueBridge />
        <AppToaster />
      </div>
    </WorkspaceProvider>
  );
}

function subscribeAppearance(notify: () => void) {
  window.addEventListener(APPEARANCE_EVENT, notify);
  return () => window.removeEventListener(APPEARANCE_EVENT, notify);
}

/** Motion (Settings > Appearance) menimpa pengaturan OS untuk semua animasi framer-motion; CSS mengikuti lewat `data-motion`. */
function MotionPreference({ children }: { children: React.ReactNode }) {
  const motion = useSyncExternalStore(subscribeAppearance, () => getAppearance().motion, () => "system" as const);
  return <MotionConfig reducedMotion={motionConfigValue(motion)}>{children}</MotionConfig>;
}

function RootLayout() {
  return (
    <MotionPreference>
      <AppShellProvider>
        <Shell />
        <UiZoomIndicator />
      </AppShellProvider>
    </MotionPreference>
  );
}
