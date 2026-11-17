import { useId, useState } from "react";
import { AppWindow, Brain, Check, ChevronRight, FilePlus, FileText, Globe, Loader2, Pencil, Plug, Search, SlidersHorizontal, Square, Terminal, Wrench, X, type LucideIcon } from "lucide-react";
import { ActivityCardBody, hasCardBody } from "@/components/activity/activity-cards";
import { UnstyledButton } from "@/components/ui/unstyled";
import { listedCount, mcpTitle, runningLabel } from "@/lib/activity/label";
import type { ToolActivityItem, ToolKind } from "@/lib/activity/model";

const ICONS: Record<ToolKind, LucideIcon> = { shell: Terminal, read: FileText, edit: Pencil, write: FilePlus, search: Search, fetch: Globe, mcp: Plug, browser: AppWindow, memory: Brain, preference: SlidersHorizontal, other: Wrench };

function Title({ item }: { item: ToolActivityItem }) {
  const target = item.target ?? item.summary;
  const code = "font-mono text-accent-link";
  if (item.status === "running") return <>{runningLabel(item.kind)}</>;
  if (item.kind === "shell") return <span className="font-mono">$ {target}</span>;
  if (item.name === "list_dir") {
    const n = listedCount(item);
    return <>Listed <span className={code}>{target}</span>{n ? ` · ${n === 1 ? `${n} item` : `${n} items`}` : ""}</>;
  }
  if (item.kind === "read") return <>Read <span className={code}>{target}</span></>;
  if (item.kind === "edit" || item.kind === "write") return <span className={code}>{target}</span>;
  if (item.kind === "mcp") return <>{mcpTitle(item)}</>;
  return <>{item.kind === "search" || item.kind === "fetch" ? target : item.summary}</>;
}

function CompactRow({ item }: { item: ToolActivityItem }) {
  const failed = item.status === "error";
  const hasBody = hasCardBody(item);
  const [manual, setManual] = useState<boolean | null>(failed ? true : null);
  const open = manual ?? (item.status === "running" && Boolean(item.live_output)); // 14c-2: keluaran yang mengalir terbuka sendiri; pengguna bisa melipatnya
  const bodyId = useId();
  const Icon = item.status === "ok" && item.kind === "shell" ? Check : failed ? X : item.status === "cancelled" ? Square : ICONS[item.kind];
  const head = (
    <>
      {item.status === "running" ? <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : <Icon className={`icon-sm shrink-0 ${failed ? "text-destructive-text" : ""}`} aria-hidden />}
      <span data-activity-summary="" className="min-w-0 truncate"><Title item={item} /></span>
      {failed ? <span className="shrink-0 font-mono text-destructive-text">{typeof item.exit_code === "number" && item.exit_code !== 0 ? `exit ${item.exit_code}` : `Failed (${item.error_code ?? "error"})`}</span> : null}
      {item.status === "cancelled" ? <span className="shrink-0">Stopped</span> : null}
      {hasBody ? <ChevronRight className={`icon-sm shrink-0 opacity-70 transition-transform duration-(--duration-fast) motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden /> : null}
    </>
  );
  const headClass = "flex min-w-0 items-center gap-1.5 rounded-md py-0.5 text-left activity-detail-text text-muted-foreground";
  return (
    <li data-compact-row={item.kind} data-status={item.status}>
      {hasBody ? (
        <UnstyledButton type="button" onClick={() => setManual(!open)} aria-expanded={open} aria-controls={bodyId} className={`${headClass} max-w-full cursor-pointer hover:text-foreground`}>
          {head}
        </UnstyledButton>
      ) : (
        <div className={headClass}>{head}</div>
      )}
      {hasBody && open ? (
        <div id={bodyId} className="my-0.5 ml-5 border-l border-border pl-2.5">
          <ActivityCardBody item={item} />
        </div>
      ) : null}
    </li>
  );
}

/** Saat giliran berjalan (mockup chat-stream, keputusan pemilik 2026-11-13): satu baris ringkas per tool, tanpa kartu; sesudah selesai diganti grup + kartu 7.1. */
export function CompactActivity({ items }: { items: readonly ToolActivityItem[] }) {
  return (
    <ul aria-label="Agent activity" aria-live="polite" data-activity-compact="" className="py-0.5">
      {items.map((item) => (
        <CompactRow key={item.id} item={item} />
      ))}
    </ul>
  );
}
