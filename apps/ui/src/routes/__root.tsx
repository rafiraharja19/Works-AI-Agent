import { Outlet, createRootRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { Toaster } from "sonner";
import { AppSidebar } from "@/components/app-sidebar";
import { ChatHistorySearchModal } from "@/components/chat-history-search-modal";
import { ShortcutHelpDialog } from "@/components/shortcut-help-dialog";
import { useShortcut } from "@/hooks/use-shortcut";
import { isRemoteBrowser } from "@/lib/api";
import { AppShellProvider, useAppShell } from "@/lib/app-shell";
import { ConfirmHost } from "@/lib/confirm";
import { useDesktopCommands, useGlobalShortcuts } from "@/lib/desktop-commands";
import { useI18n } from "@/lib/i18n";
import { useInboxCount } from "@/lib/inbox-api";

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

function Shell() {
  const pending = useInboxCount();
  const { collapsed, mode, overlayOpen, closeOverlay, cycleMode, searchOpen, setSearchOpen } = useAppShell();
  const openSearch = useCallback(() => setSearchOpen(true), [setSearchOpen]);
  useDesktopCommands(cycleMode, openSearch);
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
  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring">
        Skip to content
      </a>
      <AppSidebar pending={pending} showSettings={!isRemoteBrowser()} collapsed={collapsed} mode={mode} overlayOpen={overlayOpen} onOverlayClose={closeOverlay} />
      {/* Toolbar (toggle sidebar, judul, aksi) dirender oleh setiap halaman: lihat AppToolbar. */}
      <main id="main" className="relative flex min-w-0 min-h-0 flex-1 flex-col">
        <Outlet />
      </main>
      <ChatHistorySearchModal open={searchOpen} onOpenChange={setSearchOpen} />
      <ShortcutHelpDialog open={shortcutHelpOpen} onOpenChange={setShortcutHelpOpen} />
      <ConfirmHost />
      <Toaster position="bottom-right" richColors closeButton />
    </div>
  );
}

function RootLayout() {
  return (
    <AppShellProvider>
      <Shell />
    </AppShellProvider>
  );
}
