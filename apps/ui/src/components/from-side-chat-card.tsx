import { useEffect } from "react";
import { MessageSquare } from "lucide-react";
import { Badge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { SideCard } from "@/lib/side-chat/card";
import { ensureSideChat, useSideChatTab } from "@/lib/side-chat/store";
import { openOrFocusWorkspaceTab } from "@/lib/workspace";

/** "From side chat" card in the main transcript (KS-2, D-6, D-12, V-4). It is data, not a prompt: nothing here triggers an answer. */
export function FromSideChatCard({ card, conversationId }: { card: SideCard; conversationId: string | null }) {
  const tab = useSideChatTab(card.sideChatId);
  useEffect(() => {
    if (conversationId) void ensureSideChat(conversationId, card.sideChatId).catch(() => undefined);
  }, [conversationId, card.sideChatId]);
  const deleted = !conversationId || Boolean(tab?.missing);
  const name = card.tabTitle || card.title || "Side chat";
  return (
    <section
      aria-label={`From side chat: ${name}`}
      data-from-side-chat=""
      data-untrusted={card.untrusted ? "" : undefined}
      className="rounded-card border-[0.5px] border-border bg-surface px-(--card-pad-x) py-3 text-callout"
    >
      <header className="flex items-center gap-2">
        <MessageSquare aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-footnote text-muted-foreground">
          From side chat: <span className="text-foreground">{name}</span>
        </span>
        {card.untrusted ? <Badge tone="bad">Untrusted source</Badge> : null}
      </header>
      <p className="mt-2 whitespace-pre-wrap break-words text-foreground [overflow-wrap:anywhere]">{card.content}</p>
      {card.files.length > 0 ? (
        <ul aria-label="Files changed" className="mt-2 space-y-0.5 text-footnote text-muted-foreground">
          {card.files.map((file) => (
            <li key={file} className="truncate font-mono">{file}</li>
          ))}
          {card.filesMore > 0 ? <li>+{card.filesMore} more</li> : null}
        </ul>
      ) : null}
      <div className="mt-2 flex items-center gap-2">
        <Button
          variant="plain"
         
          disabled={deleted}
          onClick={() => conversationId && openOrFocusWorkspaceTab({ kind: "side-chat", title: name, conversationId, sideChatId: card.sideChatId }, { activate: true })}
        >
          Open tab
        </Button>
        {deleted ? <span data-side-chat-deleted="" className="text-footnote text-muted-foreground">This side chat tab was deleted.</span> : null}
      </div>
    </section>
  );
}
