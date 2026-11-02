import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Gauge } from "lucide-react";
import { InspectorCard } from "@/components/inspector/session-rail";
import { Button } from "@/components/ui/button";
import { contextApi, contextLevel, formatTokens } from "@/lib/context-usage";
import { cn } from "@/lib/utils";

const FILL = { ok: "bg-success", warn: "bg-warning", high: "bg-destructive" } as const;

/** Kartu Context (R-A5): bar pemakaian konteks percakapan dengan warna menurut ambang dan tombol Compact. Diperbarui setiap giliran selesai. */
export function ContextCard({ conversationId, pending, onCompact }: { conversationId: string | null; pending: boolean; onCompact: () => void }) {
  const query = useQuery({ queryKey: ["context", conversationId], queryFn: () => contextApi.get(conversationId as string), enabled: Boolean(conversationId), staleTime: 0 });
  const { refetch } = query;
  useEffect(() => {
    if (!pending && conversationId) void refetch();
  }, [pending, conversationId, refetch]);

  const usage = query.data;
  if (!conversationId || !usage) return null;
  const ratio = usage.limit_tokens ? usage.used_tokens / usage.limit_tokens : null;
  const percent = ratio === null ? null : Math.min(100, Math.round(ratio * 100));
  return (
    <InspectorCard
      title="Context"
      icon={Gauge}
      summary={
        ratio !== null && percent !== null ? (
          <>
            <span>{percent}%</span>
            <div role="meter" aria-label="Context used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} data-level={contextLevel(ratio)} className="h-1 w-12 overflow-hidden rounded-full bg-surface-2">
              <div className={cn("h-full rounded-full transition-[width] duration-(--duration-base) ease-(--ease-standard)", FILL[contextLevel(ratio)])} style={{ width: `${percent}%` }} />
            </div>
          </>
        ) : undefined
      }
    >
      <p className="text-footnote text-muted-foreground">
        {usage.limit_tokens ? `${formatTokens(usage.used_tokens)} of ${formatTokens(usage.limit_tokens)} tokens` : `About ${formatTokens(usage.used_tokens)} tokens`}
      </p>
      <Button variant="secondary" size="sm" className="mt-2" onClick={onCompact} disabled={pending}>
        Compact
      </Button>
    </InspectorCard>
  );
}
