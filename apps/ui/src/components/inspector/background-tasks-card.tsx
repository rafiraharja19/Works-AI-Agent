import { Check, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/notify";
import { InspectorCard } from "@/components/inspector/session-rail";
import { UnstyledButton } from "@/components/ui/unstyled";
import { backgroundApi, type BackgroundRun } from "@/lib/bg-command";

/** Durasi sejak dibuat; berhenti di `finished_at` bila sudah selesai. 9m, 45s, 1h 5m. */
export function formatDuration(run: BackgroundRun, now: number): string {
  const end = run.finished_at ? Date.parse(run.finished_at) : now;
  const seconds = Math.max(0, Math.floor((end - Date.parse(run.created_at)) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

const STATUS_LABEL: Record<BackgroundRun["status"], string> = {
  running: "Running",
  completed: "Finished",
  failed: "Failed",
  needs_approval: "Needs approval",
  cancelled: "Stopped",
};

/** Kartu Background tasks: tugas `/bg` dan delegasi latar yang dimulai dari percakapan ini; tugas yang berjalan bisa dihentikan. Disembunyikan bila tidak ada. */
export function BackgroundTasksCard({ conversationId }: { conversationId: string | null }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["background", conversationId],
    queryFn: () => backgroundApi.list(),
    enabled: Boolean(conversationId),
    refetchInterval: (state) => (state.state.data?.some((run) => run.status === "running") ? 4000 : false),
  });
  const stop = useMutation({
    mutationFn: (id: string) => backgroundApi.cancel(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["background"] }),
    onError: () => notify.error("Could not stop the task."),
  });
  const all = (query.data ?? []).filter((run) => run.source_conversation_id === conversationId);
  const running = all.filter((run) => run.status === "running").length;
  // waktu berjalan diperbarui tiap detik hanya selama ada tugas yang berjalan
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (running === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const finished = all.filter((run) => run.status === "completed").length;
  const rows = all.filter((run) => run.status !== "completed").slice(0, 5);
  if (!conversationId || all.length === 0) return null;
  return (
    <InspectorCard title="Background tasks" icon={Play} summary={running > 0 ? `${running} running` : undefined}>
      <ul className="space-y-2">
        {rows.map((run) => (
          <li key={run.id} className="flex items-center gap-2 text-footnote">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-foreground">{run.title}</span>
              <span className="block text-muted-foreground">{run.conversation_id !== null && run.conversation_id === run.source_conversation_id ? "Moved turn · " : ""}{STATUS_LABEL[run.status]}</span>
            </span>
            {run.status === "running" ? (
              <>
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatDuration(run, now)}</span>
                <UnstyledButton
                  type="button"
                  aria-label={`Stop ${run.title}`}
                  onClick={() => stop.mutate(run.id)}
                  disabled={stop.isPending}
                  className="inline-flex size-4 shrink-0 items-center justify-center rounded-sm border-hairline-strong disabled:opacity-40"
                >
                  <span aria-hidden="true" className="size-1.5 rounded-xs bg-muted-foreground" />
                </UnstyledButton>
              </>
            ) : null}
          </li>
        ))}
        {finished > 0 ? (
          <li className="flex items-center gap-2 text-muted-foreground">
            <Check className="icon-sm shrink-0" aria-hidden="true" />
            {finished} finished
          </li>
        ) : null}
      </ul>
    </InspectorCard>
  );
}
