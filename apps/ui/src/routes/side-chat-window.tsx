import { createFileRoute } from "@tanstack/react-router";
import { SideChatWindow } from "@/components/side-chat-window";

// Id tab sama dengan yang divalidasi proses utama (`validateTabId` di apps/desktop/src/side-chat-window.mjs).
const TAB_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const Route = createFileRoute("/side-chat-window")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({ tab: typeof search.tab === "string" && TAB_ID.test(search.tab) ? search.tab : undefined }),
  component: SideChatWindowRoute,
});

function SideChatWindowRoute() {
  const { tab } = Route.useSearch();
  return <SideChatWindow tabId={tab} />;
}
