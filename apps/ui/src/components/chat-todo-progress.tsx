import { useQuery } from "@tanstack/react-query";
import { Check, Circle, Loader2 } from "lucide-react";
import { fetchTodo, type TodoItem } from "@/lib/todo-api";
import { useI18n } from "@/lib/i18n";

/**
 * Kartu progres dari tool `todo` (15.5-a). Daftar terbaru datang dari frame `todo_update` (`live`, N14b-30); tanpa frame (riwayat yang
 * dimuat ulang) daftar diambil sekali dari backend. Tidak ada polling.
 */
export function ChatTodoProgress({ conversationId, live }: { conversationId: string | null; live?: TodoItem[] }) {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ["todo", conversationId],
    queryFn: () => fetchTodo(conversationId as string),
    enabled: Boolean(conversationId),
  });
  const items = live ?? query.data?.items ?? [];
  if (items.length === 0) return null;
  const done = items.filter((item) => item.status === "completed").length;

  return (
    <section aria-label={t("bot.todoTitle")} className="mx-auto w-full max-w-(--chat-column-width) px-4 pb-2">
      <details open={done < items.length} className="rounded-xl border border-border bg-surface p-3">
        <summary className="flex min-h-8 cursor-pointer items-center gap-2 text-body font-semibold ">
          <span>{t("bot.todoTitle")}</span>
          <span className="text-footnote font-normal text-muted-foreground">{t("bot.todoCount", { done, total: items.length })}</span>
        </summary>
        <ul className="mt-2 space-y-1.5 text-body">
          {items.map((item, index) => (
            <li key={index} className="flex items-start gap-2" aria-current={item.status === "in_progress" ? "step" : undefined}>
              {item.status === "completed" ? <Check className="mt-0.5 size-4 shrink-0 text-success-text" aria-hidden /> : null}
              {item.status === "in_progress" ? <Loader2 className="mt-0.5 size-4 shrink-0 text-accent-link motion-safe:animate-spin" aria-hidden /> : null}
              {item.status === "pending" ? <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
              <span className={item.status === "completed" ? "text-muted-foreground line-through" : undefined}>{item.content}</span>
              <span className="sr-only">{t(`bot.todo_${item.status}`)}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
