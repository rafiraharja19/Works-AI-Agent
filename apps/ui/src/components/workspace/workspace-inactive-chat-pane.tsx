import { useQuery } from "@tanstack/react-query";
import { MessageSquare, Sparkles } from "lucide-react";
import { listMessages } from "@/lib/conversations";
import type { WorkspaceTab } from "@/lib/workspace";
import { cn } from "@/lib/utils";

const MAX_PREVIEW_MESSAGES = 4;

/**
 * Pratinjau baca-saja untuk tab `chat` pada pane yang tidak aktif agar `SideChatLayout` dan `ChatComposer` tetap tunggal.
 */
export function WorkspaceInactiveChatPane({
  groupId,
  tab,
}: {
  groupId: string;
  tab: WorkspaceTab;
}) {
  const title = tab.customTitle || tab.title;
  const conversationId = tab.conversationId;

  const { data: messages, isLoading } = useQuery({
    queryKey: ["workspace-pane-preview", conversationId],
    queryFn: () => listMessages(conversationId!),
    enabled: Boolean(conversationId),
    staleTime: 15_000,
    retry: false,
  });

  const previewRows = (messages ?? []).slice(-MAX_PREVIEW_MESSAGES);

  return (
    <div
      data-inactive-chat-pane={groupId}
      className="flex min-h-0 flex-1 flex-col justify-between bg-background p-4 text-callout"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        <div className="flex items-center justify-between gap-2 border-b-[0.5px] border-border pb-2">
          <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            <Sparkles className="icon-sm shrink-0" aria-hidden="true" />
            <span className="truncate font-medium text-foreground">{title}</span>
          </div>
          {tab.status !== "idle" ? (
            <span className="shrink-0 rounded-md border-[0.5px] border-border bg-surface px-1.5 py-0.5 text-caption text-muted-foreground">
              {tab.status}
            </span>
          ) : null}
        </div>

        {!conversationId ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <MessageSquare className="icon-lg opacity-65" aria-hidden="true" />
            <p className="text-footnote">Empty chat · Click to focus</p>
          </div>
        ) : isLoading ? (
          <div className="flex flex-1 items-center justify-center text-footnote text-muted-foreground">
            Loading conversation preview…
          </div>
        ) : previewRows.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <MessageSquare className="icon-lg opacity-65" aria-hidden="true" />
            <p className="text-footnote">No messages yet · Click to focus</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {previewRows.map((msg) => {
              const isUser = msg.role === "user";
              const text = msg.content.trim() || "(Attachment)";
              return (
                <div
                  key={msg.id}
                  className={cn(
                    "rounded-lg px-3 py-2 text-footnote leading-relaxed",
                    isUser
                      ? "ml-auto max-w-[85%] border-[0.5px] border-border bg-card text-foreground"
                      : "border-[0.5px] border-border bg-surface text-foreground",
                  )}
                >
                  <div className="mb-0.5 text-caption text-muted-foreground">
                    {isUser ? "You" : "Works"}
                  </div>
                  <p className="line-clamp-4 whitespace-pre-wrap break-words">{text}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between border-t-[0.5px] border-border pt-2 text-caption text-muted-foreground">
        <span>Read-only preview</span>
        <span>Click pane to focus</span>
      </div>
    </div>
  );
}
