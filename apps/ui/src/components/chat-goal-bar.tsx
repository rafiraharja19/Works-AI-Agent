import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronUp, Target, X } from "lucide-react";
import { notify } from "@/lib/notify";
import { UnstyledButton } from "@/components/ui/unstyled";
import { IconButton } from "@/components/icon-button";
import { describeError } from "@/lib/describe-error";
import { ACTIVE_PHASES, CONTINUE_TEXT, START_TEXT, goalApi } from "@/lib/goal-command";
import { syncGoalPhase } from "@/lib/chat-store";

/**
 * Status `/goal` (15.5-b) di atas composer. Juga penggerak lintas giliran: saat hakim memutuskan `continue` dan tidak ada giliran berjalan,
 * kirim satu giliran lanjutan lewat jalur kirim biasa (kartu persetujuan tetap berlaku). Pengguna dapat menghentikannya kapan saja.
 */
const GOAL_PHASE_LABEL: Record<string, string> = {
  working: "Working",
  judging: "Checking progress",
  continue: "Continuing",
  waiting: "Waiting for your answer",
  done: "Done",
  stopped: "Stopped",
  paused: "Paused",
};

export function ChatGoalBar({ conversationId, streaming, onContinue }: { conversationId: string | null; streaming: boolean; onContinue: (text: string) => Promise<boolean> }) {
  const queryClient = useQueryClient();
  const handled = useRef<string>("");
  const [open, setOpen] = useState(false);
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
      notify.error(describeError(error).title);
    }
  };

  const pct = goal.max_steps > 0 ? Math.min(100, Math.round((goal.steps / goal.max_steps) * 100)) : 0;
  const goalText = `Goal: ${goal.text}`;

  // Mockup chat-changes (.goal, .prog): satu baris 12px; chevron membuka kartu detail (status, alasan, hentikan) di atasnya.
  return (
    <section aria-label="Goal" data-goal-bar className="mx-auto mb-1.5 w-full max-w-(--chat-column-width)">
      {open ? (
        <div id="goal-detail" data-goal-detail className="mb-1.5 flex items-start gap-2 rounded-xl border-hairline bg-surface p-3 text-body">
          <div className="min-w-0 flex-1">
            <p className="break-words font-semibold">{goal.text}</p>
            <p className="mt-0.5 text-footnote text-muted-foreground">
              {GOAL_PHASE_LABEL[goal.phase] ?? goal.phase} · {`step ${goal.steps} of ${goal.max_steps}`}
              {goal.reason ? ` · ${goal.reason}` : ""}
            </p>
          </div>
          <IconButton label={active ? "Stop goal" : "Dismiss goal"} onClick={() => void stop()}>
            <X className="size-4" aria-hidden />
          </IconButton>
        </div>
      ) : null}
      <div className="flex items-center gap-2 px-2.5 text-footnote text-muted-foreground">
        <Target className="icon-sm shrink-0" aria-hidden />
        <span className="min-w-0 truncate" title={goal.text}>{goalText}</span>
        <span data-goal-prog role="progressbar" aria-valuemin={0} aria-valuemax={goal.max_steps} aria-valuenow={goal.steps} aria-label="Goal" className="h-[3px] w-[60px] shrink-0 overflow-hidden rounded-xs bg-surface-2">
          <span className="block h-full bg-success" style={{ width: `${pct}%` }} />
        </span>
        <span className="shrink-0">{`${goal.steps} of ${goal.max_steps} steps`}</span>
        <UnstyledButton type="button" aria-expanded={open} aria-controls="goal-detail" aria-label="Goal details" onClick={() => setOpen((v) => !v)} className="ml-auto inline-flex shrink-0 items-center rounded text-muted-foreground hover:text-foreground">
          <ChevronUp className={`icon-sm transition-transform duration-(--duration-base) motion-reduce:transition-none ${open ? "" : "rotate-180"}`} aria-hidden />
        </UnstyledButton>
      </div>
    </section>
  );
}
