import { useId, useState } from "react";
import { AppWindow, Brain, Check, ChevronDown, ChevronRight, FilePlus, FileText, Globe, Loader2, Pencil, Plug, Search, SlidersHorizontal, Square, Terminal, Wrench, X, type LucideIcon } from "lucide-react";
import { ActivityCardBody, hasCardBody } from "@/components/activity/activity-cards";
import { UnstyledButton } from "@/components/ui/unstyled";
import { failureText, listedCount, mcpTitle, refusalText, runningLabel, withoutRepeatedRefusal } from "@/lib/activity/label";
import type { ToolActivityItem, ToolKind } from "@/lib/activity/model";

const ICONS: Record<ToolKind, LucideIcon> = { shell: Terminal, read: FileText, edit: Pencil, write: FilePlus, search: Search, fetch: Globe, mcp: Plug, browser: AppWindow, memory: Brain, preference: SlidersHorizontal, other: Wrench, steer: Wrench };

function Title({ item }: { item: ToolActivityItem }) {
  const target = item.target ?? item.summary;
  const code = "font-mono text-footnote text-foreground";
  if (item.status === "running") return <>{runningLabel(item.kind)}</>;
  if (item.kind === "shell") return <span className="font-mono text-footnote text-foreground">$ {target}</span>;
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
  const refusal = refusalText(item);
  const detail = withoutRepeatedRefusal(item, refusal);
  const hasBody = hasCardBody(detail);
  const [manual, setManual] = useState<boolean | null>(failed && !refusal ? true : null); // penolakan sudah dijelaskan: rincian tertutup
  const open = manual ?? (item.status === "running" && Boolean(item.live_output)); // 14c-2: keluaran yang mengalir terbuka sendiri; pengguna bisa melipatnya
  const bodyId = useId();
  const Icon = item.status === "ok" && item.kind === "shell" ? Check : failed ? X : item.status === "cancelled" ? Square : ICONS[item.kind];
  const head = (
    <>
      {item.status === "running" ? <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : <Icon className={`icon-sm shrink-0 ${failed ? "text-destructive-text" : ""}`} aria-hidden />}
      <span data-activity-summary="" className="min-w-0 truncate"><Title item={item} /></span>
      {failed && !refusal ? <span className="shrink-0 font-mono text-destructive-text">{failureText(item)}</span> : null}
      {item.status === "cancelled" ? <span className="shrink-0">Stopped</span> : null}
      {hasBody ? (open ? <ChevronDown className="icon-sm shrink-0" aria-hidden /> : <ChevronRight className="icon-sm shrink-0" aria-hidden />) : null}
    </>
  );
  const headClass = "flex min-h-[26px] min-w-0 items-center gap-2 rounded-md py-0.5 text-left activity-text text-muted-foreground";
  return (
    <li data-compact-row={item.kind} data-status={item.status}>
      {hasBody ? (
        <UnstyledButton type="button" onClick={() => setManual(!open)} aria-expanded={open} aria-controls={bodyId} className={`${headClass} max-w-full cursor-pointer hover:text-foreground`}>
          {head}
        </UnstyledButton>
      ) : (
        <div className={headClass}>{head}</div>
      )}
      {refusal ? <p data-refusal="" className="pl-6 activity-detail-text text-destructive-text">{refusal}</p> : null}
      {hasBody && open ? (
        <div id={bodyId} className="my-0.5 ml-[7px] border-l-[0.5px] border-border pl-3 font-mono text-footnote">
          <ActivityCardBody item={detail} />
        </div>
      ) : null}
    </li>
  );
}

/** Saat giliran berjalan (mockup chat-stream, keputusan pemilik 2026-11-13): satu baris ringkas per tool, tanpa kartu; sesudah selesai diganti grup + kartu 7.1. */
export function CompactActivity({ items }: { items: readonly ToolActivityItem[] }) {
  return (
    <ul aria-label="Works activity" aria-live="polite" data-activity-compact="" className="py-0.5">
      {items.map((item) => (
        <CompactRow key={item.id} item={item} />
      ))}
    </ul>
  );
}
