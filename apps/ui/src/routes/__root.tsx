import { Outlet, RouterProvider, createMemoryHistory, createRootRoute, createRouter, useRouter, useRouterState, type ErrorComponentProps } from "@tanstack/react-router";
import { AppToaster } from "@/components/ui/app-toaster";
import { MotionConfig } from "framer-motion";
import { createContext, useCallback, useContext, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { ChatHistorySearchModal } from "@/components/chat-history-search-modal";
import { NotFoundPage } from "@/components/route-pages";
import { ShortcutHelpDialog } from "@/components/shortcut-help-dialog";
import { WorkspaceProvider } from "@/components/workspace";
import { useShortcut } from "@/hooks/use-shortcut";
import { AppShellProvider, useAppShell } from "@/lib/app-shell";
import { ConfirmHost } from "@/lib/confirm";
import { isRemoteBrowser } from "@/lib/api";
import { useSideChatWindowReturn } from "@/lib/side-chat/window-bridge";
import { setChatPrefill } from "@/lib/chat-store";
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

/** Router latar modal Settings (14b 8.1): hanya isi halaman, tanpa shell, lihat `RootLayout`. */
const BackgroundContext = createContext(false);

/** Halaman sebelum Settings dirender redup di belakang modal (mockup `settings`). Router kedua dengan riwayat memori; tidak bisa diklik atau difokus. */
function SettingsBackdrop({ href }: { href: string }) {
  const parent = useRouter();
  const router = useMemo(() => createRouter({ routeTree: parent.options.routeTree, history: createMemoryHistory({ initialEntries: [href] }) }), [parent, href]);
  return (
    <div inert aria-hidden="true" className="pointer-events-none absolute inset-0 flex min-h-0 flex-col">
      <BackgroundContext.Provider value>
        <RouterProvider router={router} />
      </BackgroundContext.Provider>
    </div>
  );
}

function Shell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const href = useRouterState({ select: (state) => state.location.href });
  // Halaman terakhir selain Settings; dibuka langsung dari URL (tanpa halaman sebelumnya) -> latar chat.
  const lastPage = useRef("/chat");
  if (pathname !== "/settings") lastPage.current = href;
  const pending = useInboxCount();
  const { collapsed, mode, overlayOpen, closeOverlay, cycleMode, searchOpen, setSearchOpen } = useAppShell();
  const openSearch = useCallback(() => setSearchOpen(true), [setSearchOpen]);
  useDesktopCommands(cycleMode, openSearch);
  const router = useRouter();
  // "Send to main chat" dari jendela OS (R1): teks masuk ke composer (ditambahkan di bawah isi yang ada, tidak dikirim), halaman Chat dibuka dan composer difokuskan.
  const forwardToComposer = useCallback(
    (text: string) => {
      setChatPrefill(text, { append: true });
      void router.navigate({ to: "/chat" });
      let tries = 0;
      const focus = () => {
        const input = document.querySelector<HTMLElement>("[data-composer-input]");
        if (input) input.focus();
        else if (tries++ < 30) window.requestAnimationFrame(focus);
      };
      window.requestAnimationFrame(focus);
    },
    [router],
  );
  useSideChatWindowReturn(forwardToComposer);
  useGlobalShortcuts(cycleMode, {
    "new-chat": "New chat",
    settings: "Open Settings",
    "toggle-sidebar": "Cycle sidebar (expanded, rail, hidden)",
    search: "Search conversations and memory",
    "go-chat": "Go to Chat",
    "go-inbox": "Go to Inbox",
    "go-knowledge": "Go to Knowledge",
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
        <AppSidebar pending={pending} showSettings collapsed={collapsed} mode={mode} overlayOpen={overlayOpen} onOverlayClose={closeOverlay} />
        {/* Toolbar (toggle sidebar, judul, aksi) dirender oleh setiap halaman: lihat AppToolbar. */}
        <main id="main" className="relative flex min-w-0 min-h-0 flex-1 flex-col">
          {pathname === "/settings" && !isRemoteBrowser() && <SettingsBackdrop href={lastPage.current} />}
          <Outlet />
        </main>
        <ChatHistorySearchModal open={searchOpen} onOpenChange={setSearchOpen} />
        <ShortcutHelpDialog open={shortcutHelpOpen} onOpenChange={setShortcutHelpOpen} />
        <ConfirmHost />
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
  if (useContext(BackgroundContext)) return <Outlet />;
  return (
    <MotionPreference>
      <AppShellProvider>
        <Shell />
      </AppShellProvider>
    </MotionPreference>
  );
}
