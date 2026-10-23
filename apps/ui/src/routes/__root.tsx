import { useState } from "react";
import { Outlet, createRootRoute } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { Toaster } from "sonner";
import { AppSidebar } from "@/components/app-sidebar";
import { IconButton } from "@/components/icon-button";
import { isRemoteBrowser } from "@/lib/api";
import { ConfirmHost } from "@/lib/confirm";
import { useInboxCount } from "@/lib/inbox-api";

export const Route = createRootRoute({ component: RootLayout });

function RootLayout() {
  const pending = useInboxCount();
  // Overlay navigasi hanya dipakai di layar sempit (< 768 px); di layar lebar sidebar menempel di kiri.
  const [navOpen, setNavOpen] = useState(false);
  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring">
        Skip to content
      </a>
      <AppSidebar pending={pending} showSettings={!isRemoteBrowser()} overlayOpen={navOpen} onOverlayClose={() => setNavOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 md:hidden">
          <IconButton label="Open navigation" aria-expanded={navOpen} aria-haspopup="dialog" onClick={() => setNavOpen(true)}>
            <Menu aria-hidden="true" />
          </IconButton>
          <span className="text-headline">Works</span>
        </div>
        <main id="main" className="relative flex min-h-0 flex-1 flex-col">
          <Outlet />
        </main>
      </div>
      <ConfirmHost />
      <Toaster position="bottom-right" richColors closeButton />
    </div>
  );
}
