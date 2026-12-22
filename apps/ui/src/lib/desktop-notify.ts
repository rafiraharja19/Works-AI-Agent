import { apiJson } from "@/lib/api";
import { botTeamsApi } from "@/lib/bot-teams-api";
import { truncateAnswerSnippet } from "@/lib/chat-notifications";
import type { AskUserQuestionItem } from "@/lib/chat-sse";

/** Kategori chat yang boleh diminta renderer (daftar sama dengan `RENDERER_NOTIFY_CATEGORIES` di apps/desktop/src/notifications.mjs). */
export type ChatNotifyCategory = "response_done" | "needs_answer" | "needs_approval" | "background_done";

/** Setelan Bot pemilik percakapan (35.7b). Bila tidak bisa dibaca, notifikasi tetap dikirim (bawaan menyala). */
async function botSilences(conversationId: string, category: ChatNotifyCategory): Promise<boolean> {
  try {
    // shortcut: memuat seluruh percakapan hanya untuk bot_id; pakai endpoint ringan bila notifikasi terasa lambat.
    const { conversation } = await apiJson<{ conversation: { bot_id?: string | null } }>(`/api/conversations/${encodeURIComponent(conversationId)}`);
    if (!conversation.bot_id) return false;
    const { bot, team_silenced } = await botTeamsApi.getBot(conversation.bot_id);
    const kind = category === "needs_answer" || category === "needs_approval" ? "needs_attention" : "done";
    // Bisu dan jam tenang Team hanya menahan "selesai"; permintaan izin atau jawaban tetap lewat, sama seperti di backend.
    return bot.notify_prefs?.muted === true || bot.notify_prefs?.[kind] === false || (kind === "done" && team_silenced === true);
  } catch {
    return false;
  }
}

/**
 * Minta notifikasi OS lewat `desktop:notify` (satu-satunya jalur; Web Notification sudah dibuang). Tidak melakukan apa-apa di browser biasa.
 * Kategori yang dimatikan tidak memanggil IPC; proses utama memeriksa ulang (pengaturan global, jendela fokus) dan memvalidasi argumen.
 */
export async function notifyDesktop(params: { category: ChatNotifyCategory; body: string; conversationId?: string | null; title?: string }): Promise<boolean> {
  const bridge = typeof window === "undefined" ? undefined : window.works?.desktop;
  if (!bridge?.notify) return false;
  try {
    const { settings } = await bridge.getSettings();
    const events = settings.notifyEvents as Partial<Record<string, boolean>>;
    if (!settings.notifications || events[params.category] === false) return false;
    if (params.conversationId && (await botSilences(params.conversationId, params.category))) return false;
    const route = params.conversationId && /^[A-Za-z0-9_-]{1,64}$/.test(params.conversationId) ? `#/chat?c=${params.conversationId}` : "#/chat";
    return await bridge.notify({ title: params.title ?? "Works", body: truncateAnswerSnippet(params.body, 200), category: params.category, route });
  } catch {
    return false; // notifikasi tidak boleh mengganggu giliran chat
  }
}

/** Kartu yang menjeda giliran: izin (kind "approval") atau pertanyaan/rencana (menunggu jawaban). */
export function notifyAwaitingInput(questions: AskUserQuestionItem[], conversationId: string | null): void {
  const approval = questions.some((q) => q.kind === "approval");
  void notifyDesktop({
    category: approval ? "needs_approval" : "needs_answer",
    title: approval ? "Works needs your approval" : "Works has a question",
    body: questions[0]?.summary || questions[0]?.question || "",
    conversationId,
  });
}
