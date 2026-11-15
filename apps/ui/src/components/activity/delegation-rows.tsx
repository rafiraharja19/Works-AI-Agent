import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Clock, Loader2, Network, X } from "lucide-react";
import { useState } from "react";
import { SubagentAvatar } from "@/components/ui/subagent-avatar";
import { UnstyledButton } from "@/components/ui/unstyled";
import { backgroundApi } from "@/lib/bg-command";
import { useI18n } from "@/lib/i18n";
import { subagentsApi } from "@/lib/settings-api";
import { setHighlightedSubagent } from "@/lib/subagent-highlight";
import type { BackgroundTask, SubagentRun } from "@/lib/activity/run-state";

const FAILED = new Set(["failed", "cancelled", "error"]);

function StatusIcon({ status }: { status: string }) {
  if (status === "running" || status === "started") return <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />;
  if (FAILED.has(status)) return <X className="icon-sm shrink-0 text-destructive-text" aria-hidden />;
  return <Check className="icon-sm shrink-0" aria-hidden />;
}

/** "Started N subagents": satu baris dengan anak baris per subagen (garis pohon). Terbuka selama ada yang berjalan. */
function SubagentRows({ runs }: { runs: readonly SubagentRun[] }) {
  const { t } = useI18n();
  const [manual, setManual] = useState<boolean | null>(null);
  const live = runs.some((run) => run.status === "running" || run.status === "started");
  const open = manual ?? live;
  const profiles = useQuery({ queryKey: ["subagent-profiles"], queryFn: () => subagentsApi.profiles(), staleTime: 60_000 });
  return (
    <section aria-label={t("act.subagents.label")} data-activity-subagents="" className="space-y-1">
      <UnstyledButton
        type="button"
        onClick={() => setManual(!open)}
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-2 rounded-md py-1 text-left activity-text text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className={`icon-sm shrink-0 transition-transform duration-(--duration-fast) motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden />
        <Network className="icon-sm shrink-0" aria-hidden />
        <span>{runs.length === 1 ? t("act.subagents.one") : t("act.subagents.many", { n: runs.length })}</span>
      </UnstyledButton>
      {open ? (
        <ul className="ml-5">
          {runs.map((run) => {
            const running = run.status === "running" || run.status === "started";
            const profile = profiles.data?.find((p) => p.name === run.profile);
            const label = run.task ? `${run.profile} · ${run.task}` : run.profile;
            return (
            <li key={run.runId} data-subagent-row="" data-status={run.status}>
              <UnstyledButton type="button" onClick={() => setHighlightedSubagent(run.runId)} className="flex w-full cursor-pointer items-center gap-2 rounded-md py-1 text-left activity-text text-muted-foreground hover:bg-surface hover:text-foreground">
                <SubagentAvatar name={run.profile} icon={profile?.icon} tint={profile?.tint} running={running} className="size-4" />
                <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
                {run.tokens ? <span className="shrink-0 tabular-nums">{t("act.subagents.tokens", { n: run.tokens.toLocaleString("en-US") })}</span> : null}
                {FAILED.has(run.status) ? <span className="shrink-0 text-destructive-text">{t("act.subagents.failed")}</span> : null}
              </UnstyledButton>
            </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

/** "Running in background · judul" → "Finished in background · Open result" (ke Inbox). Status hidup dari `GET /api/background` (kunci sama dengan kartu Background tasks). */
function BackgroundRows({ tasks, conversationId }: { tasks: readonly BackgroundTask[]; conversationId: string | null }) {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ["background", conversationId],
    queryFn: () => backgroundApi.list(),
    enabled: Boolean(conversationId),
    refetchInterval: (state) => (state.state.data?.some((run) => run.status === "running") ? 4000 : false),
  });
  return (
    <ul data-activity-background="">
      {tasks.map((task) => {
        const live = query.data?.find((run) => run.id === task.id);
        const status = live?.status ?? task.status;
        const title = live?.title || task.title;
        const label =
          status === "running"
            ? t("act.bg.running", { title })
            : status === "completed"
              ? t("act.bg.finished", { title })
              : status === "cancelled"
                ? t("act.bg.stopped", { title })
                : status === "needs_approval"
                  ? t("act.bg.needsApproval", { title })
                  : t("act.bg.failed", { title });
        return (
          <li key={task.id} data-background-row="" data-status={status} className="activity-enter flex items-center gap-2 py-1 activity-text text-muted-foreground">
            {status === "completed" || status === "needs_approval" ? <Clock className="icon-sm shrink-0" aria-hidden /> : <StatusIcon status={status} />}
            <span className="min-w-0 truncate">{label}</span>
            {status === "completed" || status === "needs_approval" ? (
              <UnstyledButton type="button" onClick={() => (window.location.hash = "#/inbox")} className="shrink-0 cursor-pointer rounded-md px-1 text-accent-link hover:underline">
                {t("act.bg.open")}
              </UnstyledButton>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Baris delegasi dan tugas latar di bawah aktivitas tool (14b.9c). Tidak tampil bila tidak ada keduanya. */
export function DelegationRows({ subagents, background, conversationId }: { subagents?: readonly SubagentRun[]; background?: readonly BackgroundTask[]; conversationId: string | null }) {
  const hasSub = Boolean(subagents && subagents.length > 0);
  const hasBg = Boolean(background && background.length > 0);
  if (!hasSub && !hasBg) return null;
  return (
    <div className="space-y-1" data-activity-delegation="">
      {hasSub ? <SubagentRows runs={subagents!} /> : null}
      {hasBg ? <BackgroundRows tasks={background!} conversationId={conversationId} /> : null}
    </div>
  );
}
