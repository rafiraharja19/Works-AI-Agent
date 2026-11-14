import { Outlet, RouterProvider, createMemoryHistory, createRootRoute, createRouter, useRouter, useRouterState, type ErrorComponentProps } from "@tanstack/react-router";
import { MotionConfig } from "framer-motion";
import { createContext, useCallback, useContext, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { Toaster } from "sonner";
import { AppSidebar } from "@/components/app-sidebar";
import { ChatHistorySearchModal } from "@/components/chat-history-search-modal";
import { ShortcutHelpDialog } from "@/components/shortcut-help-dialog";
import { useShortcut } from "@/hooks/use-shortcut";
import { isRemoteBrowser } from "@/lib/api";
import { AppShellProvider, useAppShell } from "@/lib/app-shell";
import { ConfirmHost } from "@/lib/confirm";
import { useSideChatWindowReturn } from "@/lib/side-chat/window-bridge";
import { useDesktopCommands, useGlobalShortcuts } from "@/lib/desktop-commands";
import { useI18n } from "@/lib/i18n";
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

function RootNotFound() {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground">
      <p role="heading" aria-level={1} className="text-title font-semibold">Page not found</p>
      <p className="max-w-sm text-body text-muted-foreground">There is nothing at this address.</p>
      <a href="#/chat" className="text-body font-semibold text-accent-link hover:underline">
        Go to Chat
      </a>
    </div>
  );
}

export const Route = createRootRoute({ component: RootLayout, errorComponent: RootError, notFoundComponent: RootNotFound });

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
  useSideChatWindowReturn();
  const { t } = useI18n();
  useGlobalShortcuts(cycleMode, {
    "new-chat": t("shortcut.newChat"),
    settings: t("shortcut.settings"),
    "toggle-sidebar": t("shortcut.toggleSidebar"),
    search: t("bot.shortcutSearch"),
    "go-chat": t("shortcut.goChat"),
    "go-inbox": t("shortcut.goInbox"),
    "go-knowledge": t("shortcut.goKnowledge"),
    "go-tasks": t("shortcut.goTasks"),
  }, openSearch);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  useShortcut("mod+/", () => setShortcutHelpOpen(true), { scope: "global", allowInInput: true, description: t("bot.shortcutHelp") });
  // Jendela OS side chat: tanpa sidebar dan toolbar aplikasi.
  if (pathname === "/side-chat-window") return <Outlet />;
  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-(--z-modal) focus:rounded-md focus:bg-background focus:px-3 focus:py-2 ">
        Skip to content
      </a>
      <AppSidebar pending={pending} showSettings={!isRemoteBrowser()} collapsed={collapsed} mode={mode} overlayOpen={overlayOpen} onOverlayClose={closeOverlay} />
      {/* Toolbar (toggle sidebar, judul, aksi) dirender oleh setiap halaman: lihat AppToolbar. */}
      <main id="main" className="relative flex min-w-0 min-h-0 flex-1 flex-col">
        {pathname === "/settings" && <SettingsBackdrop href={lastPage.current} />}
        <Outlet />
      </main>
      <ChatHistorySearchModal open={searchOpen} onOpenChange={setSearchOpen} />
      <ShortcutHelpDialog open={shortcutHelpOpen} onOpenChange={setShortcutHelpOpen} />
      <ConfirmHost />
      {/* 11.1m (T1): pil gelap di tengah bawah, sesuai toast mockup Settings (`--fill-primary` / `--on-primary`, 12 px, radius 10). */}
      <Toaster
        position="bottom-center"
        icons={{ success: <Check className="icon-sm" aria-hidden="true" /> }}
        toastOptions={{
          unstyled: true,
          classNames: {
            toast: "inset-x-0 mx-auto flex w-fit items-center gap-3 rounded-lg bg-foreground px-3 py-2 text-footnote text-background shadow-popover",
            actionButton: "cursor-pointer underline",
          },
        }}
      />
    </div>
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
