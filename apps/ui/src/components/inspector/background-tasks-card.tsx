import { Check, Loader2, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/notify";
import { AgentStatusChip } from "@/components/agent-status-chip";
import { WorkspaceTabIcon } from "@/components/workspace/tab-meta";
import { InspectorCard } from "@/components/inspector/session-rail";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { backgroundApi, type BackgroundProcess, type BackgroundRun } from "@/lib/bg-command";
import { useWorkspaceLayout } from "@/lib/workspace";

function formatSeconds(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  if (clamped < 60) return `${clamped}s`;
  const minutes = Math.floor(clamped / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** Durasi sejak dibuat; berhenti di `finished_at` bila sudah selesai. 9m, 45s, 1h 5m. */
export function formatDuration(run: BackgroundRun, now: number): string {
  const end = run.finished_at ? Date.parse(run.finished_at) : now;
  return formatSeconds((end - Date.parse(run.created_at)) / 1000);
}

/** Durasi proses shell latar (`started_at` / `finished_at` dalam detik epoch). */
export function formatProcessDuration(proc: Pick<BackgroundProcess, "started_at" | "finished_at">, now: number): string {
  const endMs = proc.finished_at !== null ? proc.finished_at * 1000 : now;
  return formatSeconds((endMs - proc.started_at * 1000) / 1000);
}

const STATUS_LABEL: Record<BackgroundRun["status"], string> = {
  running: "Running",
  completed: "Finished",
  failed: "Failed",
  needs_approval: "Needs approval",
  cancelled: "Stopped",
};

/** Kartu Background tasks (14b.5e, 25c.6): tugas `/bg`, delegasi latar, dan proses `run_shell` latar (`process_manager`) milik percakapan ini. Disembunyikan bila tidak ada. */
export function BackgroundTasksCard({ conversationId, pending = false }: { conversationId: string | null; pending?: boolean }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["background", conversationId],
    queryFn: () => backgroundApi.list(),
    enabled: Boolean(conversationId),
    refetchInterval: (state) => (state.state.data?.some((run) => run.status === "running") ? 4000 : false),
  });
  const processesQuery = useQuery({
    queryKey: ["background-processes", conversationId],
    queryFn: () => backgroundApi.listProcesses(conversationId as string),
    enabled: Boolean(conversationId),
    refetchInterval: (state) => {
      if (state.state.data?.some((proc) => proc.status === "running")) return 2000;
      return pending ? 3000 : false;
    },
  });
  const { refetch: refetchProcesses } = processesQuery;
  useEffect(() => {
    if (!pending && conversationId) void refetchProcesses();
  }, [pending, conversationId, refetchProcesses]);

  const stop = useMutation({
    mutationFn: (id: string) => backgroundApi.cancel(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["background"] }),
    onError: () => notify.error("Could not stop the task."),
  });
  const stopProcess = useMutation({
    mutationFn: (processId: string) => backgroundApi.stopProcess(processId, conversationId as string),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["background-processes", conversationId] }),
    onError: () => notify.error("Could not stop the process."),
  });

  const all = (query.data ?? []).filter((run) => run.source_conversation_id === conversationId);
  const runningRuns = all.filter((run) => run.status === "running").length;
  const runningProcesses = (processesQuery.data ?? []).filter((proc) => proc.status === "running");
  const running = runningRuns + runningProcesses.length;
  // waktu berjalan diperbarui tiap detik hanya selama ada tugas atau proses yang berjalan
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (running === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const finished = all.filter((run) => run.status === "completed").length;
  const rows = all.filter((run) => run.status !== "completed").slice(0, 5);
  // Tab agent CLI yang sedang hidup (34.5c): status memakai chip yang sama dengan pil tab, tanpa permukaan baru.
  const layout = useWorkspaceLayout();
  const agentTabs = Object.values(layout.groups).flatMap((group) =>
    group.tabs.filter((tab) => tab.kind === "terminal" && tab.shellId === "agent-cli" && tab.agentCliId && tab.dormant !== true),
  );
  if (!conversationId || (all.length === 0 && runningProcesses.length === 0 && agentTabs.length === 0)) return null;
  return (
    <InspectorCard title="Background tasks" icon={Play} defaultOpen={agentTabs.length > 0} summary={running > 0 ? `${running} running` : undefined}>
      <ul className="space-y-2">
        {agentTabs.map((tab) => (
          <li key={`agent-${tab.id}`} data-rail-agent={tab.id} className="flex min-h-8 items-center gap-2 text-footnote">
            <WorkspaceTabIcon kind="terminal" shellId="agent-cli" agentCliId={tab.agentCliId} className="size-4" />
            <span className="min-w-0 flex-1 truncate text-foreground">{tab.title}</span>
            <AgentStatusChip tabId={tab.id} />
          </li>
        ))}
        {runningProcesses.map((proc) => (
          <li key={`proc-${proc.id}`} className="flex items-center gap-2 text-footnote">
            <Loader2 className="icon-sm shrink-0 text-muted-foreground motion-safe:animate-spin" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate font-mono text-foreground" title={proc.command}>
              {proc.command}
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{formatProcessDuration(proc, now)}</span>
            <Button
              variant="secondary"
              size={24}
              aria-label={`Stop ${proc.command}`}
              onClick={() => stopProcess.mutate(proc.id)}
              disabled={stopProcess.isPending}
              className="shrink-0"
            >
              Stop
            </Button>
          </li>
        ))}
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
