import { useEffect, useState } from "react";
import type { ChatNoticeKind } from "@/lib/chat-notice";
import { Gauge, Loader2, Wallet, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/icon-button";
import { cn } from "@/lib/utils";

/** Strip pemberitahuan tepat di atas composer. `role="status"`; offline tidak bisa ditutup, yang lain bisa. */
export function ChatNotice({ kind, contextPercent, onCompact, onRaiseLimit }: { kind: ChatNoticeKind | null; contextPercent?: number | null; onCompact?: () => void; onRaiseLimit?: () => void }) {
  const [dismissed, setDismissed] = useState<ChatNoticeKind | null>(null);
  // Keadaan pulih lalu muncul lagi: tampilkan lagi.
  useEffect(() => {
    if (kind === null) setDismissed(null);
  }, [kind]);
  if (!kind || kind === dismissed) return null;
  if (kind === "reconnecting") {
    // Mockup G4b: satu baris kecil di tengah, tepat di atas composer, tanpa kotak dan tanpa tombol tutup.
    return (
      <div className="mx-auto flex w-full max-w-(--chat-column-width) justify-center px-4 pb-1">
        <div role="status" data-reconnecting="" className="flex min-h-6 items-center gap-1.5 text-footnote text-muted-foreground">
          <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <span>Reconnecting…</span>
        </div>
      </div>
    );
  }
  const danger = kind === "offline";
  const Icon = kind === "offline" ? WifiOff : kind === "budget" ? Wallet : Gauge;
  const text =
    kind === "offline"
      ? "Works can't reach its local service. Messages will send when it's back."
      : kind === "budget"
        ? "Monthly budget reached. Automatic tasks are waiting; chat still works."
        : `Context is ${contextPercent ?? 85}% full. Older messages may be left out.`;
  return (
    <div className="mx-auto w-full max-w-(--chat-column-width) px-4 pb-2">
      <div role="status" data-notice={kind} className={cn("flex items-center gap-2.5 rounded-xl px-3 py-2 text-body", danger ? "bg-status-danger-bg text-destructive-text" : "bg-surface-2 text-muted-foreground")}>
        <Icon className="icon-md shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">{text}</span>
        {kind === "budget" && onRaiseLimit ? (
          <Button variant="secondary" size={24} data-hit onClick={onRaiseLimit}>
            Raise limit…
          </Button>
        ) : null}
        {kind === "context" && onCompact ? (
          <Button variant="secondary" size={24} data-hit onClick={onCompact}>
            Shorten history
          </Button>
        ) : null}
        {!danger ? (
          <IconButton size={28} label="Dismiss" onClick={() => setDismissed(kind)}>
            <X aria-hidden />
          </IconButton>
        ) : null}
      </div>
    </div>
  );
}
