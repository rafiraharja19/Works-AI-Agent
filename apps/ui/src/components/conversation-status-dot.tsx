import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import type { ConversationLamp } from "@/lib/conversation-status";

/** Slot penanda selebar spinner: semua baris riwayat memberi ruang yang sama supaya judul rata, ada penanda atau tidak. */
function Slot({ children }: { children?: ReactNode }) {
  return (
    <span data-conv-slot="" className="flex icon-sm flex-none items-center justify-center" aria-hidden={children ? undefined : true}>
      {children}
    </span>
  );
}

/**
 * Lampu status percakapan (14b.9d): spinner = sedang bekerja, titik biru berkedip = menunggu jawaban Anda,
 * titik hijau tetap = belum dibaca. Idle tidak punya penanda. `reserveSlot` (sidebar) menyisakan ruang tetap
 * untuk penanda di setiap baris.
 */
export function ConversationStatusDot({ lamp, label, reserveSlot = false }: { lamp: ConversationLamp; label: string; reserveSlot?: boolean }) {
  const wrap = (node: ReactNode) => (reserveSlot ? <Slot>{node}</Slot> : node);
  if (lamp === "idle") return reserveSlot ? <Slot /> : null; // hanya generating, awaiting, dan unread yang punya penanda (14b.2b)
  if (lamp === "generating") {
    return wrap(
      <span role="img" aria-label={label} title={label} data-conv-spinner="" className="flex icon-sm flex-none items-center justify-center text-accent">
        <Loader2 className="icon-sm animate-spin motion-reduce:animate-none" aria-hidden />
      </span>,
    );
  }
  return wrap(<span role="img" aria-label={label} title={label} className={`conv-lamp conv-lamp--${lamp}`} />);
}
