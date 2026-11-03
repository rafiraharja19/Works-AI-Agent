import { Loader2 } from "lucide-react";
import type { ConversationLamp } from "@/lib/conversation-status";

/**
 * Lampu status percakapan (14b.9d): spinner = sedang bekerja, titik biru berkedip = menunggu jawaban Anda,
 * titik hijau tetap = belum dibaca. Idle tidak punya penanda.
 */
export function ConversationStatusDot({ lamp, label }: { lamp: ConversationLamp; label: string }) {
  if (lamp === "idle") return null; // hanya generating, awaiting, dan unread yang punya penanda (14b.2b)
  if (lamp === "generating") {
    return (
      <span role="img" aria-label={label} title={label} data-conv-spinner="" className="flex icon-sm flex-none items-center justify-center text-accent">
        <Loader2 className="icon-sm animate-spin motion-reduce:animate-none" aria-hidden />
      </span>
    );
  }
  return <span role="img" aria-label={label} title={label} className={`conv-lamp conv-lamp--${lamp}`} />;
}
