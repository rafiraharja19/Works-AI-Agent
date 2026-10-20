import { Link, Outlet, createRootRoute } from "@tanstack/react-router";

export const Route = createRootRoute({ component: RootLayout });

function RootLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex items-center gap-4 border-b px-4 py-3">
        <span className="font-display text-lg">Works</span>
        <nav className="flex gap-3 text-sm">
          <Link to="/" className="underline-offset-4 hover:underline [&.active]:font-semibold">
            Status
          </Link>
          <Link to="/chat" className="underline-offset-4 hover:underline [&.active]:font-semibold">
            Chat
          </Link>
        </nav>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
