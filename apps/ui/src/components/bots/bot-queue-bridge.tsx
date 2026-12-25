import { useEffect } from "react";
import { botQueueApi } from "@/lib/bot-items-api";
import { ensureConversationRuntimeLoaded, getConversationRuntime, sendChatMessage } from "@/lib/chat-store";

const POLL_MS = 1500;
const draining = new Set<string>();

/** Kirim satu kepala antrean bila percakapannya senggang. Klaim di server mencegah dua jendela mengirim ganda. */
export async function drainBotQueue(conversationId: string): Promise<void> {
  if (draining.has(conversationId)) return;
  draining.add(conversationId);
  try {
    await ensureConversationRuntimeLoaded(conversationId);
    const runtime = getConversationRuntime(conversationId);
    // Lampiran yang menunggu di composer milik pesan pengguna, bukan pesan antrean.
    if (!runtime.loaded || runtime.pending || runtime.activeQuestion || runtime.attachments.length > 0) return;
    const { entry } = await botQueueApi.claim(conversationId);
    if (!entry) return;
    let ok = false;
    try {
      ok = await sendChatMessage({
        runtimeKey: conversationId,
        text: entry.content,
        userName: "User",
        errorText: "Sorry, the local AI server is offline.",
      });
    } finally {
      // Pesan yang sudah tampil di chat dianggap terkirim walau balasannya gagal, supaya tidak terkirim dua kali.
      const lastUser = getConversationRuntime(conversationId).messages.findLast((message) => message.role === "user");
      if (ok || lastUser?.text === entry.content.trim()) await botQueueApi.sent(conversationId, entry.id);
      else await botQueueApi.hold(conversationId);
    }
  } finally {
    draining.delete(conversationId);
  }
}

/** Penguras antrean lanjutan Bot (35.5b): jalan di halaman mana pun selama jendela terbuka. */
export function BotQueueBridge() {
  useEffect(() => {
    const tick = () =>
      void botQueueApi.ready().then(
        (data) => data.conversation_ids.forEach((id) => void drainBotQueue(id).catch(() => undefined)),
        () => undefined,
      );
    const timer = window.setInterval(tick, POLL_MS);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
