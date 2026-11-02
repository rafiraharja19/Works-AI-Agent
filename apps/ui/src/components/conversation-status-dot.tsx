import type { ConversationLamp } from "@/lib/conversation-status";

/** Lampu status percakapan: cincin kosong = idle, hijau berkedip = menyusun jawaban, biru berkedip = butuh jawaban, hijau tetap = belum dibaca. */
export function ConversationStatusDot({ lamp, label }: { lamp: ConversationLamp; label: string }) {
  if (lamp === "idle") return null; // hanya generating, awaiting, dan unread yang punya titik (14b.2b)
  return <span role="img" aria-label={label} title={label} className={`conv-lamp conv-lamp--${lamp}`} />;
}
