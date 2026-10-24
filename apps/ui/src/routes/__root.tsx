import { Outlet, createRootRoute } from "@tanstack/react-router";
import { Toaster } from "sonner";
import { AppSidebar } from "@/components/app-sidebar";
import { isRemoteBrowser } from "@/lib/api";
import { AppShellProvider, useAppShell } from "@/lib/app-shell";
import { ConfirmHost } from "@/lib/confirm";
import { useDesktopCommands } from "@/lib/desktop-commands";
import { useInboxCount } from "@/lib/inbox-api";

export const Route = createRootRoute({ component: RootLayout });

function Shell() {
  const pending = useInboxCount();
  const { collapsed, overlayOpen, closeOverlay, toggleSidebar } = useAppShell();
  useDesktopCommands(toggleSidebar);
  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring">
        Skip to content
      </a>
      <AppSidebar pending={pending} showSettings={!isRemoteBrowser()} collapsed={collapsed} overlayOpen={overlayOpen} onOverlayClose={closeOverlay} />
      {/* Toolbar (toggle sidebar, judul, aksi) dirender oleh setiap halaman: lihat AppToolbar. */}
      <main id="main" className="relative flex min-w-0 min-h-0 flex-1 flex-col">
        <Outlet />
      </main>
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
