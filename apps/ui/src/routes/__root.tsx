import { Link, Outlet, createRootRoute } from "@tanstack/react-router";
import { Toaster } from "sonner";
import { isRemoteBrowser } from "@/lib/api";

export const Route = createRootRoute({ component: RootLayout });

function RootLayout() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <header className="flex items-center gap-2 border-b px-4">
        <span className="font-display text-lg">Works</span>
        <nav className="flex gap-3 text-sm">
          <Link to="/" className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:underline [&.active]:font-semibold">
            Status
          </Link>
          <Link to="/chat" className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:underline [&.active]:font-semibold">
            Chat
          </Link>
          <Link to="/knowledge" search={{ tab: "memory" }} className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:underline [&.active]:font-semibold">
            Knowledge
          </Link>
          <Link to="/tasks" search={{ tab: "scheduled" }} className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:underline [&.active]:font-semibold">
            Tasks
          </Link>
          {isRemoteBrowser() ? null : (
            <Link to="/settings" search={{ section: "models" }} className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:underline [&.active]:font-semibold">
              Settings
            </Link>
          )}
        </nav>
      </header>
      <main className="relative flex min-h-0 flex-1 flex-col">
        <Outlet />
      </main>
      <Toaster position="bottom-right" richColors closeButton />
    </div>
  );
}
