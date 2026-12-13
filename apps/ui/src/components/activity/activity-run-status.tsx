import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { ActivityStreamHeader } from "@/components/activity/activity-stream-header";
import { useChatStore } from "@/lib/chat-store";
import type { ChatMessage } from "@/lib/chat/types";
import { workModeApi } from "@/lib/work-mode";

/**
 * Status proses inline di aliran giliran bot `[data-chat-column]` (Poin 1 / 1A):
 * - Berjalan: `[data-activity-header]` ("Working…" / server lambat / retry, badge Plan opsional, jam berjalan).
 * - Menunggu input pengguna: `[data-run-status="waiting"]` ("Waiting for you", badge Plan opsional).
 * - Selesai (`!live && !waiting`): menghilang otomatis dan digantikan oleh `TurnSummary` pada giliran bot.
 */
export function ActivityRunStatus({
  message,
  waiting,
}: {
  message: ChatMessage | undefined;
  waiting: boolean;
}) {
  const { conversationId, incognito } = useChatStore();
  const live = Boolean(message?.streaming) && !message?.reconnecting;
  const active = live || waiting;

  const modeQuery = useQuery({
    queryKey: ["work-mode", conversationId ?? "new"],
    queryFn: async () =>
      conversationId
        ? (await workModeApi.get(conversationId)).mode
        : (await workModeApi.lastMode()).last_mode,
    enabled: active && !incognito,
    retry: false,
  });

  const isPlan = modeQuery.data === "plan";

  if (waiting || (live && message?.streamStatus === "awaiting_input")) {
    return (
      <div
        data-run-status="waiting"
        role="status"
        className="activity-enter flex items-center gap-2 px-1 py-1 text-footnote text-status-warning-text"
      >
        <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <span>Waiting for you</span>
        {isPlan ? (
          <span
            data-plan-badge=""
            className="shrink-0 rounded-full border-hairline px-1.5 text-caption text-muted-foreground"
          >
            Plan
          </span>
        ) : null}
      </div>
    );
  }

  if (!message || !live) return null;

  return (
    <ActivityStreamHeader
      startedAt={message.createdAt}
      stage={message.stages?.at(-1)}
      attempt={message.retryAttempt}
      plan={isPlan}
    />
  );
}
