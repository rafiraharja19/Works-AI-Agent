import { GitFork } from "lucide-react";
import { loadConversation } from "@/lib/chat-store";
import { useI18n } from "@/lib/i18n";
import type { ConversationRow } from "@/lib/conversations";
import { UnstyledButton } from "@/components/ui/unstyled";

/** Penanda di atas percakapan hasil fork: asalnya dan tautan kembali (judul asal disalin saat fork, jadi tetap terbaca). */
export function ChatForkOrigin({ conversation }: { conversation: ConversationRow }) {
  const { t } = useI18n();
  if (!conversation.forked_from_id) return null;
  const title = conversation.forked_from_title || t("bot.newChatTitle");
  return (
    <div role="note" className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-2/40 px-3 py-2 text-footnote text-muted-foreground">
      <GitFork className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{t("bot.treeBranchedFrom", { title })}</span>
      <UnstyledButton
        type="button"
        className="rounded px-1 font-semibold text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        onClick={() => void loadConversation(conversation.forked_from_id as string)}
      >
        {t("bot.treeOpenOriginal")}
      </UnstyledButton>
    </div>
  );
}
