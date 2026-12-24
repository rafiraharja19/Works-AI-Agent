import { useEffect, useMemo, useState } from "react";
import { Eye, Pin } from "lucide-react";
import { FileLinkScope } from "@/components/chat-file-link";
import { ChatPaneContent } from "@/components/chat-pane-content";
import { SideChatContent } from "@/components/side-chat-content";
import { IconButton } from "@/components/icon-button";
import { applyAppearance, subscribeAppearanceStorage } from "@/lib/appearance";
import { useConversationRuntime } from "@/lib/chat-store";
import { tabTitle } from "@/lib/side-chat/model";
import { useSideChatTab } from "@/lib/side-chat/store";
import { readWindowHandoff } from "@/lib/side-chat/window-bridge";
import { applyTheme, getThemeChoice } from "@/lib/theme";
import { applyUiSize } from "@/lib/ui-size";
import type { WorkspaceTab } from "@/lib/workspace";

/**
 * Pop-out OS window (KP-4, 34.17e): hosts either a side chat or a popped-out main chat conversation.
 * The window only gets the conversation id (and optional kind/title) from the handoff; everything else is read from the server.
 */
export function SideChatWindow({ tabId }: { tabId: string | undefined }) {
  const [onTop, setOnTop] = useState(false);
  const handoff = tabId ? readWindowHandoff(tabId) : null;
  const conversationId = handoff?.conversationId;
  const isChatWindow = handoff?.kind === "chat";
  const tab = useSideChatTab(isChatWindow ? undefined : tabId);
  const chatRuntime = useConversationRuntime(isChatWindow && conversationId ? conversationId : null);

  useEffect(() => {
    applyTheme(getThemeChoice());
    applyAppearance();
    applyUiSize();
    return subscribeAppearanceStorage();
  }, []);

  const chatTitle = chatRuntime.conversation?.title?.trim() || handoff?.title || "Chat";
  useEffect(() => {
    if (isChatWindow && conversationId) {
      document.title = `Works · ${chatTitle}`;
    } else if (tab) {
      document.title = `Side chat · ${tabTitle(tab)}`;
    }
  }, [chatTitle, conversationId, isChatWindow, tab]);

  const chatTab = useMemo<WorkspaceTab | null>(
    () =>
      isChatWindow && conversationId && tabId
        ? {
            id: tabId,
            kind: "chat",
            title: chatTitle,
            isPinned: false,
            color: null,
            status: chatRuntime.pending ? "working" : "idle",
            dormant: false,
            conversationId,
          }
        : null,
    [chatRuntime.pending, chatTitle, conversationId, isChatWindow, tabId],
  );

  const toggleOnTop = () => {
    const next = !onTop;
    void window.works?.desktop?.setSideChatOnTop?.(next).then(() => setOnTop(next));
  };

  return (
    <div
      className="flex h-dvh min-h-0 flex-col bg-background text-card-foreground"
      data-side-chat-window={tabId ?? ""}
      data-chat-popout-window={isChatWindow && conversationId ? conversationId : undefined}
      aria-label={isChatWindow ? "Chat window" : "Side chat"}
      role="region"
    >
      {tabId && conversationId ? (
        <>
          <div className="flex h-11.5 shrink-0 items-center gap-1 pl-3 pr-1.5">
            <span className="min-w-0 flex-1 truncate text-footnote font-semibold" role="tab" aria-selected="true">
              {isChatWindow ? chatTitle : tab ? tabTitle(tab) : "Side chat"}
            </span>
            <IconButton label="Keep on top" size={28} showTooltip aria-pressed={onTop} onClick={toggleOnTop} className={onTop ? "bg-accent text-accent-foreground" : undefined}>
              <Pin aria-hidden="true" />
            </IconButton>
          </div>
          <p className="mx-4 mb-2.5 mt-1 flex shrink-0 items-center gap-1.5 text-caption text-muted-foreground">
            <Eye className="icon-sm shrink-0" aria-hidden="true" />
            <span className="truncate">
              {isChatWindow
                ? "Pop-out window. Closing it returns this chat to the workspace."
                : "Pop-out window. Closing it returns this tab to the workspace."}
            </span>
          </p>
          {/* Jendela ini tidak punya tab berkas dan jembatan berkasnya ditolak proses utama. */}
          <FileLinkScope conversationId={false}>
            {isChatWindow && chatTab ? (
              <ChatPaneContent
                groupId={`popout:${tabId}`}
                tab={chatTab}
                isActive
                visiblePanes={1}
                isFilled={false}
                railOpen={false}
                onToggleRail={() => undefined}
                onOpenRail={() => undefined}
              />
            ) : (
              <SideChatContent conversationId={conversationId} sideChatId={tabId} userName="User" />
            )}
          </FileLinkScope>
        </>
      ) : (
        <p className="m-auto px-6 text-footnote text-muted-foreground">
          {isChatWindow ? "This chat is not available." : "This side chat is not available."}
        </p>
      )}
    </div>
  );
}
