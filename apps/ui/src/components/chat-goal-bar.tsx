import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Target, X } from "lucide-react";
import { notify } from "@/lib/notify";
import { IconButton } from "@/components/icon-button";
import { describeError } from "@/components/kit";
import { ACTIVE_PHASES, CONTINUE_TEXT, START_TEXT, goalApi } from "@/lib/goal-command";
import { syncGoalPhase } from "@/lib/chat-store";
import { useI18n } from "@/lib/i18n";

/**
 * Status `/goal` (15.5-b) di atas composer. Juga penggerak lintas giliran: saat hakim memutuskan `continue` dan tidak ada giliran berjalan,
 * kirim satu giliran lanjutan lewat jalur kirim biasa (kartu persetujuan tetap berlaku). Pengguna dapat menghentikannya kapan saja.
 */
export function ChatGoalBar({ conversationId, streaming, onContinue }: { conversationId: string | null; streaming: boolean; onContinue: (text: string) => Promise<boolean> }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const handled = useRef<string>("");
  const query = useQuery({
    queryKey: ["goal", conversationId],
    queryFn: () => goalApi.get(conversationId as string),
    enabled: Boolean(conversationId),
    refetchInterval: (state) => {
      const phase = state.state.data?.phase;
      return streaming || phase === "working" || phase === "judging" ? 1500 : false;
    },
  });
  const goal = query.data ?? null;

  useEffect(() => {
    if (!conversationId || !goal) return;
    syncGoalPhase(conversationId, { phase: goal.phase, step: goal.steps, maxSteps: goal.max_steps, reason: goal.reason ?? "" });
  }, [conversationId, goal]);

  useEffect(() => {
    if (!conversationId || !goal || streaming || goal.phase !== "continue") return;
    const key = `${conversationId}:${goal.updated_at}`;
    if (handled.current === key) return;
    handled.current = key;
    void onContinue(goal.steps === 0 ? START_TEXT : CONTINUE_TEXT).then(() => queryClient.invalidateQueries({ queryKey: ["goal", conversationId] }));
  }, [conversationId, goal, streaming, onContinue, queryClient]);

  if (!conversationId || !goal) return null;
  const active = ACTIVE_PHASES.includes(goal.phase);
  const stop = async () => {
    try {
      await goalApi.clear(conversationId);
      await queryClient.invalidateQueries({ queryKey: ["goal", conversationId] });
    } catch (error) {
      notify.error(describeError(error));
    }
  };

  return (
    <section aria-label={t("bot.goalTitle")} className="mx-auto w-full max-w-(--chat-column-width) px-4 pb-2">
      <div className="flex items-start gap-2 rounded-xl border border-border bg-surface p-3 text-body">
        <Target className="mt-0.5 size-4 shrink-0 text-accent-link" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold">{goal.text}</p>
          <p className="mt-0.5 text-footnote text-muted-foreground">
            {t(`bot.goal_${goal.phase}`)} · {t("bot.goalStep", { steps: goal.steps, max: goal.max_steps })}
            {goal.reason ? ` · ${goal.reason}` : ""}
          </p>
        </div>
        <IconButton label={active ? t("bot.goalStop") : t("bot.goalDismiss")} onClick={() => void stop()}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
    </section>
  );
}
