import { Link, Outlet, createRootRoute } from "@tanstack/react-router";
import { Toaster } from "sonner";
import { isRemoteBrowser } from "@/lib/api";
import { ConfirmHost } from "@/lib/confirm";
import { useInboxCount } from "@/lib/inbox-api";

export const Route = createRootRoute({ component: RootLayout });

const linkClass = "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-2 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [&.active]:font-semibold";

function RootLayout() {
  const pending = useInboxCount();
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-accent">
        Skip to content
      </a>
      <header className="flex min-w-0 items-center gap-1 border-b px-2 sm:gap-2 sm:px-4">
        <span className="shrink-0 font-display text-lg">Works</span>
        {/* Di layar sempit navigasi menggulir mendatar (tidak terpotong); halaman tidak ikut meluap. */}
        <nav aria-label="Main" className="flex min-w-0 flex-1 gap-1 overflow-x-auto text-sm sm:gap-3">
          <Link to="/chat" className={linkClass}>
            Chat
          </Link>
          <Link to="/inbox" className={linkClass}>
            Inbox
            {pending > 0 ? (
              <span aria-label={`${pending} waiting`} className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-foreground">
                {pending > 99 ? "99+" : pending}
              </span>
            ) : null}
          </Link>
          <Link to="/knowledge" search={{ tab: "memory" }} className={linkClass}>
            Knowledge
          </Link>
          <Link to="/tasks" search={{ tab: "scheduled" }} className={linkClass}>
            Tasks
          </Link>
          {isRemoteBrowser() ? null : (
            <Link to="/settings" search={{ section: "models" }} className={linkClass}>
              Settings
            </Link>
          )}
        </nav>
      </header>
      <main id="main" className="relative flex min-h-0 flex-1 flex-col">
        <Outlet />
      </main>
      <ConfirmHost />
      <Toaster position="bottom-right" richColors closeButton />
    </div>
  );
}
