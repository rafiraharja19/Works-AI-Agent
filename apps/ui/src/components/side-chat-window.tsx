import { useEffect, useState } from "react";
import { Eye, Pin } from "lucide-react";
import { SideChatContent } from "@/components/side-chat-content";
import { IconButton } from "@/components/icon-button";
import { applyAppearance, subscribeAppearanceStorage } from "@/lib/appearance";
import { tabTitle } from "@/lib/side-chat/model";
import { useSideChatTab } from "@/lib/side-chat/store";
import { readWindowHandoff } from "@/lib/side-chat/window-bridge";
import { applyTheme, getThemeChoice } from "@/lib/theme";
import { applyUiSize } from "@/lib/ui-size";

/**
 * Pop-out OS window (KP-4): one side chat with the same content component as the workspace tab.
 * The window only gets the parent conversation id from the handoff; everything else is read from the server.
 * TODO(34.3-bagian-3): new header text, "Back to main" and close handling.
 */
export function SideChatWindow({ tabId }: { tabId: string | undefined }) {
  const [onTop, setOnTop] = useState(false);
  const conversationId = tabId ? readWindowHandoff(tabId)?.conversationId : undefined;
  const tab = useSideChatTab(tabId);

  useEffect(() => {
    applyTheme(getThemeChoice());
    applyAppearance();
    applyUiSize();
    return subscribeAppearanceStorage();
  }, []);

  useEffect(() => {
    if (tab) document.title = `Side chat · ${tabTitle(tab)}`;
  }, [tab]);

  const toggleOnTop = () => {
    const next = !onTop;
    void window.works?.desktop?.setSideChatOnTop?.(next).then(() => setOnTop(next));
  };

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-background text-card-foreground" data-side-chat-window={tabId ?? ""} aria-label="Side chat" role="region">
      {tabId && conversationId ? (
        <>
          <div className="flex h-11.5 shrink-0 items-center gap-1 pl-3 pr-1.5">
            <span className="min-w-0 flex-1 truncate text-footnote font-semibold" role="tab" aria-selected="true">
              {tab ? tabTitle(tab) : "Side chat"}
            </span>
            <IconButton label="Keep on top" size={28} showTooltip aria-pressed={onTop} onClick={toggleOnTop} className={onTop ? "bg-accent text-accent-foreground" : undefined}>
              <Pin aria-hidden="true" />
            </IconButton>
          </div>
          <p className="mx-4 mb-2.5 mt-1 flex shrink-0 items-center gap-1.5 text-caption text-muted-foreground">
            <Eye className="icon-sm shrink-0" aria-hidden="true" />
            <span className="truncate">Reads this conversation. Uses its work mode and folder.</span>
          </p>
          <SideChatContent conversationId={conversationId} sideChatId={tabId} userName="User" />
        </>
      ) : (
        <p className="m-auto px-6 text-footnote text-muted-foreground">This side chat is not available.</p>
      )}
    </div>
  );
}
