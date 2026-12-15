import { Eye } from "lucide-react";
import { SideChatContent } from "@/components/side-chat-content";
import type { WorkspaceTab } from "@/lib/workspace";

/** Workspace pane for a `side-chat` tab: the shared content, bound to the parent conversation (work mode and folder follow it on the server). */
export function SideChatTabPane({ tab }: { tab: WorkspaceTab }) {
  if (!tab.sideChatId || !tab.conversationId) {
    return <p data-side-chat-missing="" className="m-auto px-6 text-footnote text-muted-foreground">This side chat has no parent conversation.</p>;
  }
  return (
    <div data-side-chat-tab-pane={tab.sideChatId} data-tab-id={tab.id} className="flex min-h-0 flex-1 flex-col bg-background">
      <p className="mx-4 mb-1 mt-2.5 flex shrink-0 items-center gap-1.5 text-caption text-muted-foreground">
        <Eye className="icon-sm shrink-0" aria-hidden="true" />
        <span className="truncate">Reads this conversation. Uses its work mode and folder.</span>
      </p>
      <SideChatContent key={tab.sideChatId} conversationId={tab.conversationId} sideChatId={tab.sideChatId} userName="User" />
    </div>
  );
}
