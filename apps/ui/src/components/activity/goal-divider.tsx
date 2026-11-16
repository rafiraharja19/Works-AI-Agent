import type { GoalState } from "@/lib/activity/run-state";

const ACTIVE_PHASES = new Set(["working", "judging", "continue", "waiting"]);

/** Pembatas tipis di akhir giliran (sebelum composer) yang dijalankan otomatis oleh tujuan (14b.9f): "Goal · step 3/30 · continue: alasan". */
export function GoalDivider({ goal }: { goal?: GoalState }) {
  if (!goal || goal.step <= 0 || !ACTIVE_PHASES.has(goal.phase)) return null;
  const step = `Goal · step ${goal.step}/${goal.maxSteps}`;
  return (
    <div data-goal-divider="" role="separator" className="flex items-center gap-2 text-footnote text-muted-foreground">
      <span className="h-px flex-1 bg-border" aria-hidden />
      <span className="shrink-0">{goal.reason ? `${step} · continue: ${goal.reason}` : step}</span>
      <span className="h-px flex-1 bg-border" aria-hidden />
    </div>
  );
}
