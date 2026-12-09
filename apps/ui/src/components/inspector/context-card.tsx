import { Gauge } from "lucide-react";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { InspectorCard } from "@/components/inspector/session-rail";
import { Button } from "@/components/ui/button";
import { contextApi, contextLevel, formatTokens } from "@/lib/context-usage";
import { cn } from "@/lib/utils";

/** Selama giliran berjalan kartu ikut hidup (14b.9d), bukan hanya segar saat selesai. */
const LIVE_REFRESH_MS = 5000;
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
  const percent = ratio === null ? null : Math.min(100, Math.round(ratio * 100));
  // bar 56×4 di header (mockup `.bar`), warna menurut ambang; teks persen di sebelah kirinya
  const summary =
    ratio === null || percent === null ? undefined : (
      <span className="inline-flex items-center gap-2">
        {`${percent}%`}
        <span role="meter" aria-label="Context used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} data-level={contextLevel(ratio)} className="block h-1 w-14 overflow-hidden rounded-xs bg-surface-2">
          <span className={cn("block h-full", FILL[contextLevel(ratio)])} style={{ width: `${percent}%` }} />
        </span>
      </span>
    );
  return (
    <InspectorCard title="Context" icon={Gauge} summary={summary}>
      {ratio !== null && usage.limit_tokens ? (
        <p className="text-footnote text-muted-foreground">
          {formatTokens(usage.used_tokens)} / {formatTokens(usage.limit_tokens)} tokens
        </p>
      ) : (
        <p className="text-footnote text-muted-foreground">About {formatTokens(usage.used_tokens)} tokens</p>
      )}
      <p className="mt-1 text-footnote text-muted-foreground">Works can only read so much at once. Shorten history to free up room.</p>
      <Button variant="secondary" size={24} className="mt-2" onClick={onCompact} disabled={pending}>
        Shorten history
      </Button>
    </InspectorCard>
  );
}
