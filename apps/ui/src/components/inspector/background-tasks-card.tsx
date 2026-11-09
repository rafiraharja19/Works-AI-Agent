import { Play } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/notify";
import { InspectorCard } from "@/components/inspector/session-rail";
import { Button } from "@/components/ui/button";
import { backgroundApi, type BackgroundRun } from "@/lib/bg-command";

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
  const runs = (query.data ?? []).filter((run) => run.source_conversation_id === conversationId).slice(0, 5);
  if (!conversationId || runs.length === 0) return null;
  const running = runs.filter((run) => run.status === "running").length;
  return (
    <InspectorCard title="Background tasks" icon={Play} summary={running > 0 ? `${running} running` : undefined}>
      <ul className="space-y-2">
        {runs.map((run) => (
          <li key={run.id} className="flex items-center gap-2 text-footnote">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-foreground">{run.title}</span>
              <span className="block text-muted-foreground">{run.conversation_id !== null && run.conversation_id === run.source_conversation_id ? "Moved turn · " : ""}{STATUS_LABEL[run.status]}</span>
            </span>
            {run.status === "running" ? (
              <Button variant="secondary" size="sm" aria-label={`Stop ${run.title}`} onClick={() => stop.mutate(run.id)} disabled={stop.isPending}>
                Stop
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </InspectorCard>
  );
}
