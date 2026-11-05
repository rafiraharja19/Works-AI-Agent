import { useEffect, useState } from "react";
import type { ChatNoticeKind } from "@/lib/chat-notice";
import { Gauge, RefreshCw, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/icon-button";
import { cn } from "@/lib/utils";

/** Strip pemberitahuan tepat di atas composer. `role="status"`; offline tidak bisa ditutup, yang lain bisa. */
export function ChatNotice({ kind, contextPercent, onCompact }: { kind: ChatNoticeKind | null; contextPercent?: number | null; onCompact?: () => void }) {
  const [dismissed, setDismissed] = useState<ChatNoticeKind | null>(null);
  // Keadaan pulih lalu muncul lagi: tampilkan lagi.
  useEffect(() => {
    if (kind === null) setDismissed(null);
  }, [kind]);
  if (!kind || kind === dismissed) return null;
  const danger = kind === "offline";
  const Icon = kind === "offline" ? WifiOff : kind === "reconnecting" ? RefreshCw : Gauge;
  const text =
    kind === "offline"
      ? "Works can't reach its local service. Messages will send when it's back."
      : kind === "reconnecting"
        ? "Reconnecting to the stream…"
        : `Context is ${contextPercent ?? 85}% full. Older messages may be left out.`;
  return (
    <div className="mx-auto w-full max-w-(--chat-column-width) px-4 pb-2">
      <div role="status" data-notice={kind} className={cn("flex items-center gap-2.5 rounded-xl px-3 py-2 text-body", danger ? "bg-destructive/10 text-destructive-text" : "bg-surface-2 text-muted-foreground")}>
        <Icon className="icon-md shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">{text}</span>
        {kind === "context" && onCompact ? (
          <Button variant="secondary" size="sm" data-hit onClick={onCompact}>
            Compact
          </Button>
        ) : null}
        {!danger ? (
          <IconButton size="sm" label="Dismiss" onClick={() => setDismissed(kind)}>
            <X aria-hidden />
          </IconButton>
        ) : null}
      </div>
    </div>
  );
}
