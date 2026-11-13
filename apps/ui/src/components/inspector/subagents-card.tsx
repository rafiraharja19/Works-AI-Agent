import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Calculator, ChevronRight, Code, Eye, FileText, Globe, ListChecks, PenLine, Search, Sparkles, Users, type LucideIcon } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { notify } from "@/lib/notify";
import { subagentsApi, type SubagentProfile } from "@/lib/settings-api";
import { setHighlightedSubagent, useHighlightedSubagent } from "@/lib/subagent-highlight";
import { historyApi, type SubagentEvent, type SubagentRun } from "@/lib/tasks-api";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// Mockup `.nm` = 500 (keputusan main chat 2026-11-09: mockup menang); inline karena kelas berat 500 dilarang `design-tokens.test.ts`.
const NAME_STYLE = { fontWeight: 500 } as const;
const ICONS: Record<string, LucideIcon> = { bot: Bot, search: Search, "file-text": FileText, code: Code, "pen-line": PenLine, eye: Eye, "list-checks": ListChecks, globe: Globe, calculator: Calculator, sparkles: Sparkles };
// Mockup `.av.res/.cod/.rev/.wri`; violet (cod) memakai token `--status-pro-*` (keputusan pemilik, PR 366).
const TINTS: Record<string, string> = {
  blue: "bg-accent/10 text-accent",
  green: "bg-status-success-bg text-status-success-text",
  amber: "bg-status-warning-bg text-status-warning-text",
  violet: "bg-status-pro-bg text-status-pro-text",
  neutral: "bg-surface text-muted-foreground",
};

/** Langkah per panggilan tool: frame dengan id sama (mulai, lalu hasil) digabung, yang terbaru menang. */
export function stepsOf(events: readonly SubagentEvent[]): SubagentEvent[] {
  const byId = new Map<string, SubagentEvent>();
  for (const event of events) byId.set(event.id ?? `seq-${event.seq}`, event);
  return [...byId.values()];
}

export function formatElapsed(run: Pick<SubagentRun, "created_at" | "finished_at">, now: number): string {
  const end = run.finished_at ? Date.parse(run.finished_at) : now;
  const seconds = Math.max(0, Math.floor((end - Date.parse(run.created_at)) / 1000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function Avatar({ profile }: { profile?: SubagentProfile }) {
  const Icon = ICONS[profile?.icon ?? "bot"] ?? Bot;
  return (
    <span aria-hidden="true" className={cn("flex size-[22px] shrink-0 items-center justify-center rounded-md", TINTS[profile?.tint ?? "neutral"] ?? TINTS.neutral)}>
      <Icon className="size-[13px]" />
    </span>
  );
}

/** Run aktif = masih punya tombol Stop: berjalan, atau menunggu hasil subagen lain (11.1l). */
export const isActiveRun = (run: Pick<SubagentRun, "status">): boolean => run.status === "running" || run.status === "waiting";

function statusLabel(run: Pick<SubagentRun, "status" | "waiting_for_profile">, t: ReturnType<typeof useI18n>["t"]): string {
  switch (run.status) {
    case "running":
      return t("subagent.running");
    case "waiting":
      return run.waiting_for_profile ? t("subagent.waitingFor", { name: run.waiting_for_profile.toLowerCase() }) : t("subagent.waiting");
    case "completed":
      return t("subagent.done");
    case "cancelled":
      return t("subagent.stopped");
    case "budget_exceeded":
      return t("subagent.overBudget");
    case "needs_approval":
      return t("subagent.needsApproval");
    default:
      return t("subagent.failed");
  }
}

const LINK_BUTTON = "cursor-pointer rounded-md border-hairline-strong px-2 py-0.5 text-caption text-foreground hover:bg-surface";

/** Tugas, langkah/progres, dan log satu run. Log hanya diambil dari backend selama kartu terbuka. */
function RunBody({ run, profile }: { run: SubagentRun; profile?: SubagentProfile }) {
  const { t } = useI18n();
  const running = isActiveRun(run);
  const query = useQuery({ queryKey: ["subagent-events", run.id], queryFn: () => historyApi.subagentEvents(run.id), refetchInterval: running ? 1500 : false });
  const steps = stepsOf(query.data ?? []);
  const max = Math.max(profile?.max_steps ?? steps.length, steps.length, 1);
  const logRef = useRef<HTMLDivElement>(null);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [steps.length]);
  // Baris yang sudah ada saat log pertama dimuat tidak beranimasi; hanya baris yang masuk sesudahnya (`fi` .25s).
  const lines = steps.map((step) => ({ step, key: step.id ?? String(step.seq) }));
  const fresh = new Set(seen.current ? lines.filter((line) => !seen.current!.has(line.key)).map((line) => line.key) : []);
  useEffect(() => {
    if (query.data) seen.current = new Set(lines.map((line) => line.key));
  });
  const copy = () => {
    const text = steps.map((step, index) => `${String(index + 1).padStart(2, "0")} ${step.summary ?? step.name ?? ""}`).join("\n");
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  };
  return (
    <div className="pb-1 text-footnote">
      <p className="mb-2 ml-[30px] line-clamp-3 text-footnote leading-snug text-muted-foreground">{run.instruction}</p>
      <div className="mb-1.5 ml-[30px] flex items-center gap-2.5 text-caption text-muted-foreground">
        <span data-subagent-steps="" className="tabular-nums">
          {t("subagent.step", { n: steps.length, max })}
        </span>
        <span className="h-[3px] flex-1 overflow-hidden rounded-xs bg-surface" aria-hidden="true">
          <span className="block h-full bg-accent transition-[width] duration-(--duration-base) motion-reduce:transition-none" style={{ width: `${Math.min(100, Math.round((steps.length / max) * 100))}%` }} />
        </span>
      </div>
      <div ref={logRef} data-subagent-log="" role="log" tabIndex={0} aria-label={t("subagent.title")} className="ml-[30px] max-h-[150px] overflow-y-auto border-l-[1.5px] border-border py-0.5 pl-2.5 font-mono text-caption leading-[1.6] text-muted-foreground">
        {lines.length === 0 ? <div className="truncate">{t("subagent.noSteps")}</div> : null}
        {lines.map(({ step, key }, index) => (
          <div
            key={key}
            data-step-status={step.status}
            className={cn("truncate", step.status === "error" && "text-destructive-text", step.status === "ok" && "text-status-success-text", fresh.has(key) && "animate-subagent-line motion-reduce:animate-none")}
          >
            <span className="mr-1.5 text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
            {step.summary ?? step.name}
          </div>
        ))}
      </div>
      {run.error && run.status !== "completed" ? <p className="ml-[30px] mt-1 text-caption text-destructive-text">{run.error === "dependency_failed" ? t("subagent.dependencyFailed") : run.error}</p> : null}
      <div className="ml-[30px] mt-2 flex gap-1.5">
        <UnstyledButton type="button" onClick={() => (window.location.hash = "#/tasks")} className={LINK_BUTTON}>
          {t("subagent.openInTasks")}
        </UnstyledButton>
        <UnstyledButton type="button" onClick={copy} className={LINK_BUTTON}>
          {t("subagent.copyLog")}
        </UnstyledButton>
      </div>
    </div>
  );
}

/** Satu kartu per subagen (mockup `.card[data-p]`): avatar per profil, nama, ringkasan status + durasi, stop, log. */
function RunCard({ run, profile, now, onStop }: { run: SubagentRun; profile?: SubagentProfile; now: number; onStop: (id: string) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(true);
  const highlighted = useHighlightedSubagent() === run.id;
  const ref = useRef<HTMLElement>(null);
  const name = run.profile_name ?? profile?.name ?? "Subagent";
  const running = isActiveRun(run);
  useEffect(() => {
    if (!highlighted) return;
    setOpen(true);
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [highlighted]);
  return (
    <section
      ref={ref}
      aria-label={name}
      data-subagent-card={run.id}
      data-status={run.status}
      data-active={highlighted ? "" : undefined}
      data-state={open ? "open" : "closed"}
      className={cn("overflow-hidden rounded-xl border-hairline bg-background transition-colors duration-(--duration-fast) motion-reduce:transition-none", highlighted && "border-accent")}
    >
      <div className="relative">
        <UnstyledButton type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={cn("flex min-h-10 w-full cursor-pointer items-center gap-2 px-3 text-left text-callout text-foreground hover:bg-surface", running && "pr-11")}>
          <Avatar profile={profile} />
          <span className="max-w-[45%] shrink-0 truncate" style={NAME_STYLE}>{name}</span>
          <ChevronRight className={cn("icon-sm shrink-0 text-muted-foreground transition-transform duration-(--duration-fast) motion-reduce:transition-none", open && "rotate-90")} aria-hidden="true" />
          <span title={statusLabel(run, t)} className="ml-auto min-w-0 truncate whitespace-nowrap text-footnote tabular-nums text-muted-foreground">
            {statusLabel(run, t)} · {formatElapsed(run, now)}
          </span>
        </UnstyledButton>
        {running ? (
          <span className="absolute right-3 top-1/2 -translate-y-1/2">
            <IconButton label={t("subagent.stop", { name })} size="sm" className="size-[22px] rounded-md border-hairline-strong" onClick={() => onStop(run.id)}>
              <span aria-hidden="true" className="size-[7px] rounded-xs bg-muted-foreground" />
            </IconButton>
          </span>
        ) : null}
      </div>
      {open ? (
        <div className="px-3 pb-1.5">
          <RunBody run={run} profile={profile} />
        </div>
      ) : null}
    </section>
  );
}

/**
 * Kartu Subagents (R-A15, 14b 6.6). Delegasi memblokir giliran induk, jadi tidak ada frame SSE selama subagen berjalan:
 * runs percakapan ini diambil lewat polling `GET /api/subagents/runs` (2 dtk selama giliran berjalan atau ada run aktif).
 * Run yang berjalan menjadi kartu sendiri; yang selesai digabung di grup "Subagents · N finished".
 */
export function SubagentsCard({ conversationId, pending }: { conversationId: string | null; pending: boolean }) {
  const { t } = useI18n();
  const client = useQueryClient();
  const runsQuery = useQuery({
    queryKey: ["subagent-runs", conversationId],
    queryFn: () => historyApi.subagentRuns(),
    enabled: Boolean(conversationId),
    refetchInterval: (state) => (pending || state.state.data?.some((run) => run.conversation_id === conversationId && isActiveRun(run)) ? 2000 : false),
  });
  const profilesQuery = useQuery({ queryKey: ["subagent-profiles"], queryFn: () => subagentsApi.profiles(), enabled: Boolean(conversationId), staleTime: 60_000 });
  const { refetch } = runsQuery;
  useEffect(() => {
    if (conversationId && !pending) void refetch();
  }, [conversationId, pending, refetch]);
  const stop = useMutation({
    mutationFn: (id: string) => historyApi.stopSubagentRun(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["subagent-runs"] }),
    onError: () => notify.error(t("subagent.stopFailed")),
  });
  const runs = (runsQuery.data ?? []).filter((run) => run.conversation_id === conversationId).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const runningCount = runs.filter(isActiveRun).length;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (runningCount === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [runningCount]);
  const [reopened, setReopened] = useState<ReadonlySet<string>>(new Set());
  const [groupOpen, setGroupOpen] = useState(false);
  const highlighted = useHighlightedSubagent();
  // Klik baris Agent di chat untuk run yang sudah selesai membuka grup dan menampilkan kartunya lagi (mockup: baris Finished membuka kartu).
  const finishedHighlight = highlighted && runs.some((run) => run.id === highlighted && !isActiveRun(run)) ? highlighted : null;
  useEffect(() => {
    if (!finishedHighlight) return;
    setReopened((prev) => new Set(prev).add(finishedHighlight));
    setGroupOpen(true);
  }, [finishedHighlight]);
  if (!conversationId || runs.length === 0) return null;
  const profileOf = (run: SubagentRun) => profilesQuery.data?.find((profile) => profile.id === run.profile_id);
  const finished = runs.filter((run) => !isActiveRun(run));
  const cards = runs.filter((run) => isActiveRun(run) || reopened.has(run.id));
  return (
    <div className="flex flex-col gap-2" data-subagents="">
      {cards.map((run) => (
        <RunCard key={run.id} run={run} profile={profileOf(run)} now={now} onStop={(id) => stop.mutate(id)} />
      ))}
      {finished.length > 0 ? (
        <section aria-label={t("subagent.title")} data-subagent-group="" data-state={groupOpen ? "open" : "closed"} className="overflow-hidden rounded-xl border-hairline bg-background">
          <UnstyledButton type="button" aria-expanded={groupOpen} onClick={() => setGroupOpen((v) => !v)} className="flex min-h-10 w-full cursor-pointer items-center gap-2 px-3 text-left text-callout text-foreground hover:bg-surface">
            <span aria-hidden="true" className="flex size-[22px] shrink-0 items-center justify-center rounded-md bg-surface text-muted-foreground">
              <Users className="size-[13px]" />
            </span>
            <span>{t("subagent.title")}</span>
            <ChevronRight className={cn("icon-sm shrink-0 text-muted-foreground transition-transform duration-(--duration-fast) motion-reduce:transition-none", groupOpen && "rotate-90")} aria-hidden="true" />
            <span className="ml-auto shrink-0 text-footnote tabular-nums text-muted-foreground">{t("subagent.finished", { n: finished.length })}</span>
          </UnstyledButton>
          {groupOpen ? (
            <ul className="px-3 pb-2.5">
              {finished.map((run) => {
                const profile = profileOf(run);
                const name = run.profile_name ?? profile?.name ?? "Subagent";
                return (
                  <li key={run.id}>
                    <UnstyledButton
                      type="button"
                      aria-label={t("subagent.show", { name })}
                      data-subagent-finished={run.id}
                      onClick={() => setHighlightedSubagent(run.id)}
                      className="-mx-1 flex h-7 w-[calc(100%+8px)] cursor-pointer items-center gap-2.5 rounded-md px-1 text-footnote text-muted-foreground hover:bg-surface"
                    >
                      <Avatar profile={profile} />
                      <span className="min-w-0 truncate text-foreground" style={NAME_STYLE}>{name}</span>
                      <span>{statusLabel(run, t)}</span>
                      <span className="ml-auto tabular-nums">{formatElapsed(run, now)}</span>
                    </UnstyledButton>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
