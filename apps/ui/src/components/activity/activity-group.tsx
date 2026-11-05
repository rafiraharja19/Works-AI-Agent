import { useEffect, useId, useRef, useState } from "react";
import { AppWindow, Brain, ChevronRight, FilePlus, FileText, Globe, Loader2, Pencil, Plug, Search, SlidersHorizontal, Terminal, Wrench, type LucideIcon } from "lucide-react";
import { ActivityCard } from "@/components/activity/activity-cards";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useI18n } from "@/lib/i18n";
import { currentActivityCommand, subscribeActivityCommand } from "@/lib/activity-collapse";
import { groupLabel } from "@/lib/activity/label";
import { AUTO_CLOSE_MS, collapseRepeats, formatToolDuration, keepsOpen, recalledCount, summarizeGroup, type ToolActivityItem, type ToolKind } from "@/lib/activity/model";

const ICONS: Record<ToolKind, LucideIcon> = {
  shell: Terminal,
  read: FileText,
  edit: Pencil,
  write: FilePlus,
  search: Search,
  fetch: Globe,
  mcp: Plug,
  browser: AppWindow,
  memory: Brain,
  preference: SlidersHorizontal,
  other: Wrench,
};

/** Milidetik berjalan sejak komponen melihat item pertama kali (frame tidak membawa waktu mulai). */
function useElapsed(active: boolean): number {
  const startedAt = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setElapsed(Date.now() - startedAt.current), 500);
    return () => window.clearInterval(id);
  }, [active]);
  return elapsed;
}

/** Collapse all / Expand all dari menu ⋯ (N14b-28): menyetel pilihan manual; komponen yang dipasang sesudah perintah tidak terpengaruh. */
export function useActivityCommand(apply: (open: boolean) => void): void {
  const latest = useRef(apply);
  latest.current = apply;
  useEffect(() => subscribeActivityCommand(() => latest.current(currentActivityCommand() === "expand")), []);
}

/** Buka/tutup satu baris: terbuka selama berjalan atau error; selesai OK menutup ±600 ms kemudian; pilihan pengguna menang. */
function useRowOpen(item: ToolActivityItem): [boolean, () => void] {
  const keeps = keepsOpen(item);
  const [held, setHeld] = useState(keeps);
  const [manual, setManual] = useState<boolean | null>(null);
  useActivityCommand(setManual);
  useEffect(() => {
    if (keeps) {
      setHeld(true);
      return;
    }
    const id = window.setTimeout(() => setHeld(false), AUTO_CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [keeps]);
  const open = manual ?? held;
  return [open, () => setManual(!open)];
}

function ActivityRow({ item, repeat }: { item: ToolActivityItem; repeat: number }) {
  const { t } = useI18n();
  const [open, toggle] = useRowOpen(item);
  const bodyId = useId();
  const Icon = ICONS[item.kind];
  const running = item.status === "running";
  const elapsed = useElapsed(running);
  const duration = formatToolDuration(running ? elapsed : (item.duration_ms ?? 0));
  const recalled = recalledCount(item);
  const summary = recalled > 0 ? (recalled === 1 ? t("act.recalled.one") : t("act.recalled.many", { n: recalled })) : item.summary;
  return (
    <li data-activity-row={item.kind} data-status={item.status}>
      <div className="flex items-center gap-1">
      <UnstyledButton
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex min-h-7 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1 text-left activity-text text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className={`icon-sm shrink-0 transition-transform duration-(--duration-fast) motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden />
        {running ? <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : <Icon className={`icon-sm shrink-0 ${item.status === "error" ? "text-destructive-text" : ""}`} aria-hidden />}
        <span data-activity-summary="" className="min-w-0 flex-1 truncate">{summary}</span>
        {repeat > 1 ? <span className="shrink-0 tabular-nums">{t("act.repeat", { n: repeat })}</span> : null}
        {item.status === "error" ? <span className="shrink-0 text-destructive-text">{t("act.failedWith", { code: item.error_code ?? "error" })}</span> : null}
        {duration ? <span className="shrink-0 tabular-nums">{duration}</span> : null}
      </UnstyledButton>
      {recalled > 0 ? (
        <UnstyledButton type="button" onClick={() => (window.location.hash = "#/knowledge")} className="shrink-0 cursor-pointer rounded-md px-1 activity-detail-text text-accent-link hover:underline">
          {t("act.recalled.open")}
        </UnstyledButton>
      ) : null}
      </div>
      {open ? (
        <div id={bodyId} className="ml-6 mt-1">
          <ActivityCard item={item} />
        </div>
      ) : null}
    </li>
  );
}

/** Satu grup tool call berurutan (K12): header chevron + label kerja + durasi; terbuka selama berjalan, menutup sendiri bila selesai tanpa galat. */
export function ActivityGroup({ items, streaming }: { items: readonly ToolActivityItem[]; streaming: boolean }) {
  const { t } = useI18n();
  const summary = summarizeGroup(items);
  const live = summary.status !== "done";
  const [manual, setManual] = useState<boolean | null>(null);
  useActivityCommand(setManual);
  const sticky = live || summary.failed > 0 || summary.cancelled > 0;
  const [held, setHeld] = useState(sticky);
  useEffect(() => {
    if (sticky) {
      setHeld(true);
      return;
    }
    const id = window.setTimeout(() => setHeld(false), AUTO_CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [sticky]);
  const open = manual ?? held;
  const bodyId = useId();
  const elapsed = useElapsed(live && streaming);
  const duration = formatToolDuration(live ? elapsed : summary.durationMs);
  if (items.length === 0) return null;
  const rows = collapseRepeats(items);
  return (
    <section aria-label={t("act.groupLabel")} data-activity-group={summary.status} className="space-y-1">
      <UnstyledButton
        type="button"
        onClick={() => setManual(!open)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-1 text-left activity-text text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className={`icon-sm shrink-0 transition-transform duration-(--duration-fast) motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden />
        <span aria-live="polite">{groupLabel(items, summary, t)}</span>
        {items.some((entry) => entry.auto) ? <span data-auto-badge="" className="rounded-full border border-border px-1.5 activity-detail-text">{t("act.auto")}</span> : null}
        {duration ? <span className="font-normal tabular-nums">{duration}</span> : null}
      </UnstyledButton>
      {open ? (
        <ul id={bodyId} className="ml-2 space-y-0.5 border-l border-border pl-3">
          {rows.map(({ item, repeat }) => (
            <ActivityRow key={item.id} item={item} repeat={repeat} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
