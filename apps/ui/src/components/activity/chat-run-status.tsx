import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { ActivityStreamHeader } from "@/components/activity/activity-stream-header";
import { workModeApi } from "@/lib/work-mode";
import { useChatStore } from "@/lib/chat-store";
import { useI18n } from "@/lib/i18n";
import type { ChatMessage } from "@/lib/chat/types";

/**
 * Keadaan giliran di samping judul percakapan (mockup G4b): "Working… 0:23" selama berjalan, "Waiting for you" (kuning) saat menunggu jawaban izin/pertanyaan.
 * Tidak tampil saat "Reconnecting…" (ada di atas composer) atau bila tidak ada giliran berjalan. Tanda "Plan" hanya untuk giliran yang sedang berjalan.
 */
export function ChatRunStatus({ message, waiting }: { message: ChatMessage | undefined; waiting: boolean }) {
  const { t } = useI18n();
  const { conversationId, incognito } = useChatStore();
  const live = Boolean(message?.streaming) && !message?.reconnecting;
  const modeQuery = useQuery({
    queryKey: ["work-mode", conversationId ?? "new"],
    queryFn: async () => (conversationId ? (await workModeApi.get(conversationId)).mode : (await workModeApi.lastMode()).last_mode),
    enabled: live && !incognito,
  });
  // Menunggu jawaban tetap tampil walau aliran jawaban sudah ditutup server (kartu izin masih terbuka).
  if (waiting || (live && message?.streamStatus === "awaiting_input")) {
    return (
      <div data-run-status="waiting" role="status" className="flex shrink-0 items-center gap-2 px-1 text-footnote text-status-warning-text">
        <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
        <span>{t("act.waitingForYou")}</span>
      </div>
    );
  }
  if (!message || !live) return null;
  return <ActivityStreamHeader startedAt={message.createdAt} stage={message.stages?.at(-1)} attempt={message.retryAttempt} plan={modeQuery.data === "plan"} />;
}
