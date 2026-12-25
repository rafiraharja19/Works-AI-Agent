import type { ConversationRow } from "@/lib/conversations";

/** Status tampilan lampu di sidebar riwayat. */
export type ConversationLamp = "idle" | "generating" | "awaiting_input" | "unread";

/**
 * `generating` lebih lama dari ini dianggap basi (turn mati tanpa menulis idle; backend menyapu di 15 menit)
 * sehingga lampu tidak hijau berkedip selamanya bila sapuan terlambat.
 */
export const STALE_GENERATING_MS = 20 * 60 * 1000;

/**
 * Prioritas: stream lokal yang sedang jalan / generating segar (spinner) > menunggu jawaban (titik biru berkedip)
 * > belum dibaca (hijau menyala terus) > idle. Stream lokal didahulukan dari `awaiting_input` karena stream hidup
 * berarti jeda sebelumnya sudah dijawab (status server menyusul lewat Realtime).
 */
export function lampFor(
  row: Pick<ConversationRow, "id" | "ai_status" | "ai_status_at" | "unread">,
  context: { viewingId: string | null; liveIds: readonly string[]; now: number },
): ConversationLamp {
  if (context.liveIds.includes(row.id)) return "generating";
  if (row.ai_status === "generating") {
    const changedAt = Date.parse(row.ai_status_at);
    if (!Number.isFinite(changedAt) || context.now - changedAt < STALE_GENERATING_MS) return "generating";
  }
  if (row.ai_status === "awaiting_input") return "awaiting_input";
  if (row.unread && row.id !== context.viewingId) return "unread";
  return "idle";
}

/** Enam keadaan ikon status (rencana-ikon-status-sidebar §3). */
export type StatusState = "approval" | "question" | "failed" | "unread" | "working" | "idle";

/** Makin besar makin didahulukan. */
export const STATUS_PRIORITY: Record<StatusState, number> = {
  idle: 0,
  working: 1,
  unread: 2,
  failed: 3,
  question: 4,
  approval: 5,
};

/** Teks tooltip dan aria-label; `budget` = semua kegagalan yang dihitung berasal dari batas anggaran. */
export function statusLabel(state: Exclude<StatusState, "idle">, count = 1, options: { budget?: boolean } = {}): string {
  const many = count > 1;
  if (state === "approval") return many ? `${count} need your approval` : "Needs your approval";
  if (state === "question") return many ? `${count} have a question for you` : "Has a question for you";
  if (state === "failed") {
    const what = options.budget ? "Budget limit reached" : "Failed";
    return many ? `${count} ${what.toLowerCase()}` : what;
  }
  if (state === "unread") return many ? `${count} unread` : "Unread";
  return many ? `${count} working` : "Working";
}

/** Keadaan satu percakapan untuk ikon status. Data percakapan tidak punya "gagal" (rencana §5). */
export function conversationState(
  row: Parameters<typeof lampFor>[0] & Pick<ConversationRow, "waiting_kind">,
  context: Parameters<typeof lampFor>[1],
): StatusState {
  const lamp = lampFor(row, context);
  if (lamp === "generating") return "working";
  if (lamp === "awaiting_input") return row.waiting_kind ?? "question";
  return lamp;
}

/** Status tab chat: runtime hidup didahulukan; tanpa giliran dan kartu, pakai baris percakapan. */
export function runtimeStatus(
  runtime: { pending: boolean; activeQuestion: { questions: ReadonlyArray<{ kind?: string }> } | null | undefined },
  row: Parameters<typeof conversationState>[0] | undefined,
  context: Parameters<typeof lampFor>[1],
): Exclude<StatusState, "failed"> {
  if (runtime.pending) return "working";
  if (runtime.activeQuestion) return runtime.activeQuestion.questions.some((q) => q.kind === "approval") ? "approval" : "question";
  const state = row ? conversationState(row, context) : "idle";
  return state === "failed" ? "idle" : state;
}
