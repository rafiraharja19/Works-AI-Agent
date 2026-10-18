import type { ConversationLamp } from "@/lib/conversation-status";

/** Lampu status percakapan: cincin kosong = idle, hijau berkedip = menyusun jawaban, biru berkedip = butuh jawaban, hijau tetap = belum dibaca. */
export function ConversationStatusDot({ lamp, label }: { lamp: ConversationLamp; label: string }) {
  return <span role="img" aria-label={label} title={label} className={`conv-lamp conv-lamp--${lamp}`} />;
}
