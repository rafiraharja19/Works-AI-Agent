import { createFileRoute } from "@tanstack/react-router";

// Id tab sama dengan yang divalidasi proses utama (`validateTabId` di apps/desktop/src/side-chat-window.mjs). */
const TAB_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const Route = createFileRoute("/side-chat-window")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({ tab: typeof search.tab === "string" && TAB_ID.test(search.tab) ? search.tab : undefined }),
  component: SideChatWindowPage,
});

/** Isi jendela OS side chat. Kerangka L1.6: hanya menampung id tab; isi (composer varian side) datang di L5.5. */
function SideChatWindowPage() {
  const { tab } = Route.useSearch();
  return <div className="flex h-dvh items-center justify-center bg-background p-6 text-footnote text-muted-foreground" data-side-chat-window={tab ?? ""}>Side chat</div>;
}
