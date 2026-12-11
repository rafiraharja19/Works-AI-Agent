import { Gauge, Info, TriangleAlert } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { InspectorCard } from "@/components/inspector/session-rail";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { contextApi, contextLevel, contextView, formatK, limitSourceLabel, percentOf, visibleRows, type ContextUsage, type ContextView } from "@/lib/context-usage";
import { cn } from "@/lib/utils";

/** Selama giliran berjalan kartu ikut hidup (14b.9d), bukan hanya segar saat selesai. */
const LIVE_REFRESH_MS = 5000;
/** Warna segmen/swatch (mockup 31.2a): token chart; System tools = muted; Attachments/buffer bergaris; cincin 1px agar >= 3:1 di tema terang. */
const RING = "inset-ring-1 inset-ring-foreground/50";
const TONE: Record<string, string> = {
  messages: "bg-chart-1",
  system_prompt: "bg-chart-3",
  mcp_tools: "bg-chart-2",
  skills: "bg-chart-4",
  memory: "bg-chart-5",
  system_tools: "bg-muted-foreground",
  attachments: "stripe-attachments",
  buffer: "stripe-buffer",
  free: "bg-surface-2",
};
const FILL = { ok: "bg-success", warn: "bg-warning", high: "bg-destructive" } as const;

/** Kartu Context (R-A5): bar pemakaian konteks percakapan dengan warna menurut ambang dan tombol Compact. Diperbarui setiap giliran selesai. */
export function ContextCard({ conversationId, pending, onCompact }: { conversationId: string | null; pending: boolean; onCompact: () => void }) {
  const query = useQuery({ queryKey: ["context", conversationId], queryFn: () => contextApi.get(conversationId as string), enabled: Boolean(conversationId), staleTime: 0, refetchInterval: pending ? LIVE_REFRESH_MS : false });
  const { refetch } = query;
  useEffect(() => {
    if (!pending && conversationId) void refetch();
  }, [pending, conversationId, refetch]);

  const usage = query.data;
  if (!conversationId || !usage) return null;
  const ratio = usage.limit_tokens ? usage.used_tokens / usage.limit_tokens : null;
  const percent = ratio === null ? null : Math.min(100, Math.round(ratio * 100)); // lebar meter dibatasi 100; teks persen lewat percentOf
  // bar 56×4 di header (mockup `.bar`), warna menurut ambang; teks persen di sebelah kirinya
  const summary =
    ratio === null || percent === null ? undefined : (
      <span className="inline-flex items-center gap-2">
        {percentOf(usage.used_tokens, usage.limit_tokens as number, 0)}
        <span role="meter" aria-label="Context used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} data-level={contextLevel(ratio)} className="block h-1 w-14 overflow-hidden rounded-xs bg-surface-2">
          <span className={cn("block h-full", FILL[contextLevel(ratio)])} style={{ width: `${percent}%` }} />
        </span>
      </span>
    );
  const view = contextView(usage);
  const compact = (
    <Button variant={view?.over ? "primary" : "secondary"} size={24} onClick={onCompact} disabled={pending}>
      Shorten history
    </Button>
  );
  return (
    <InspectorCard title="Context" icon={Gauge} summary={summary}>
      {usage.breakdown ? <Breakdown usage={usage} view={view} compact={compact} /> : <Legacy usage={usage} compact={compact} />}
    </InspectorCard>
  );
}

function Legacy({ usage, compact }: { usage: ContextUsage; compact: ReactNode }) {
  return (
    <>
      <p className="text-footnote text-muted-foreground">
        {usage.limit_tokens ? `${formatK(usage.used_tokens)} / ${formatK(usage.limit_tokens)} tokens` : `About ${formatK(usage.used_tokens)} tokens`}
      </p>
      <p className="mt-1 text-footnote text-muted-foreground">Works can only read so much at once. Shorten the history to free up room.</p>
      <div className="mt-2">{compact}</div>
    </>
  );
}

type Seg = { key: string; name: string; tokens: number; count: number };

/** Jalur keyboard (R14): baris daftar yang bisa difokus memunculkan tooltip yang sama dengan segmen bar. Cincin fokus global tetap mati (KC-1/14); penanda fokus = latar baris + segmen menyala. */
function Breakdown({ usage, view, compact }: { usage: ContextUsage; view: ContextView | null; compact: ReactNode }) {
  const limit = usage.limit_tokens;
  const used = usage.used_tokens;
  const rows: Seg[] = (view?.rows ?? visibleRows(usage.breakdown ?? [])).map((row) => ({ key: row.source, name: row.name, tokens: row.tokens, count: row.count }));
  const tail: Seg[] = view ? [{ key: "buffer", name: "Reserved buffer", tokens: view.buffer, count: 0 }, { key: "free", name: "Free space", tokens: view.free, count: 0 }] : [];
  const top3 = [...rows].sort((a, b) => b.tokens - a.tokens).slice(0, 3).map((row) => `${row.name} ${formatK(row.tokens)}`).join(", ");
  const label = limit
    ? `Context usage: ${formatK(used)} of ${formatK(limit)} tokens used (${percentOf(used, limit, 0)}). Largest: ${top3}. Estimated.`
    : `Context usage: about ${formatK(used)} tokens. Largest: ${top3}. Model limit unknown. Estimated.`;
  const tip = (seg: Seg) => `${seg.name} · ${seg.tokens.toLocaleString("en-US")} tokens${limit ? ` · ${percentOf(seg.tokens, limit)} of limit` : ""}${seg.count > 0 ? ` · ${seg.count} items` : ""}`;
  const [hot, setHot] = useState<string | null>(null);
  const sourceLabel = limit ? limitSourceLabel(usage.limit_source) : null;
  const warnText = view?.over ? "text-status-danger-text" : view?.low ? "text-status-warning-text" : "text-muted-foreground";
  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex items-baseline justify-between gap-2">
        {limit ? <b className="text-body font-semibold">{`${percentOf(used, limit, 0)} used`}</b> : <b className="text-body font-semibold">{`About ${formatK(used)} tokens`}</b>}
        <span className="text-footnote tabular-nums text-muted-foreground">{limit ? `${formatK(used)} / ${formatK(limit)}` : "Limit unknown"}</span>
      </div>
      <div className="flex items-baseline justify-between gap-2 text-footnote text-muted-foreground">
        <span className="truncate" title={usage.model ?? undefined}>{usage.model ?? "No model yet"}</span>
        {sourceLabel ? <span className="whitespace-nowrap">{sourceLabel}</span> : null}
      </div>
      {view && limit ? (
        <div role="img" aria-label={label} className="my-2 flex h-2 gap-px overflow-hidden rounded-xs bg-surface-2">
          {[...rows, ...tail].filter((seg) => seg.tokens > 0).map((seg) => (
            <Tooltip key={seg.key}>
              <TooltipTrigger asChild>
                <i aria-hidden="true" onMouseEnter={() => setHot(seg.key)} onMouseLeave={() => setHot(null)} className={cn("block h-full min-w-0.5 flex-none", TONE[seg.key], RING, hot === seg.key && "brightness-110")} style={{ width: `${(seg.tokens / view.total) * 100}%` }} />
              </TooltipTrigger>
              <TooltipContent>{tip(seg)}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      ) : (
        <span role="img" aria-label={label} className="block h-2" />
      )}
      <ul className="m-0 flex list-none flex-col p-0">
        {[...rows, ...tail].map((seg, index) => (
          <Tooltip key={seg.key}>
            <TooltipTrigger asChild>
              <li tabIndex={0} onMouseEnter={() => setHot(seg.key)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(seg.key)} onBlur={() => setHot(null)} className={cn("-mx-1 flex min-h-6.5 items-center gap-2 rounded-md px-1 text-footnote tabular-nums outline-none", hot === seg.key && "bg-surface-2", seg.key === "buffer" && index > 0 && "mt-2.5")}>
            <span aria-hidden="true" className={cn("icon-sm flex-none rounded-xs", TONE[seg.key], RING)} />
            <span className="flex min-w-0 flex-1 gap-1.5">
              <span className="whitespace-nowrap">{seg.name}</span>
              {seg.count > 0 ? <em className="truncate not-italic text-muted-foreground">{`${seg.count} ${seg.count === 1 ? "item" : "items"}`}</em> : null}
            </span>
            <span className="min-w-9 text-right text-muted-foreground">{formatK(seg.tokens)}</span>
            <span className="min-w-10 text-right font-semibold">{limit ? percentOf(seg.tokens, limit) : "—"}</span>
              </li>
            </TooltipTrigger>
            <TooltipContent>{tip(seg)}</TooltipContent>
          </Tooltip>
        ))}
      </ul>
      {view?.low || view?.over ? (
        <div role="status" className={cn("mt-2 flex items-start gap-1.5 rounded-control px-2 py-1.5 text-footnote", view.over ? "bg-status-danger-bg text-status-danger-text" : "bg-status-warning-bg text-status-warning-text")}>
          <TriangleAlert className="icon-sm shrink-0" aria-hidden="true" />
          <span>{view.over ? `Used tokens passed the model limit by ${formatK(-view.room)}. Shorten the history before the next reply.` : "Context is nearly full. Shorten the history before the next long reply."}</span>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className={cn("inline-flex items-center gap-1.5 text-footnote", warnText, (view?.over || view?.low) && "font-semibold")}>
          {view ? (view.over ? "Over the model limit" : `${formatK(view.room)} left before the model limit`) : "Model limit not known"}
        </span>
        {compact}
      </div>
      <p className="mt-2 inline-flex items-center gap-1 text-footnote text-muted-foreground">
        <Info className="icon-sm shrink-0" aria-hidden="true" />
        Estimated. Counts are approximate; sources other than messages are measured without a new message.
      </p>
    </TooltipProvider>
  );
}
