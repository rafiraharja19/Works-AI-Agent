/**
 * Model murni Side Chat /btw (Phase 305): bentuk sesi, transisi, dan konversi ke/dari riwayat stream + pin DB.
 * Tanpa React/jaringan agar bisa diuji langsung; `store.ts` yang menjalankan stream dan API.
 */

import { applySegmentEvent, emptyAccumulator, type SegmentAccumulator } from "../chat-segments.ts";
import type { SseFrame } from "../chat-sse.ts";

export type SideChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  streaming?: boolean;
  error?: boolean;
  /** Jawaban pengalihan: pertanyaan asli yang sebaiknya diajukan di main chat. */
  redirectQuestion?: string;
};

export type SideChatPosition = { x: number; y: number };

export type SideChatSession = {
  conversationId: string;
  /** Jawaban asisten main chat saat /btw dibuka; konteks tetap di sana walau main chat berlanjut. */
  anchorMessageId: string | null;
  messages: SideChatMessage[];
  pending: boolean;
  pinned: boolean;
  folded: boolean;
  position: SideChatPosition | null;
  /** Tinggi jendela (px) yang diatur pengguna; null = otomatis mengikuti isi (dibatasi maksimum jendela). */
  height: number | null;
};

/** Pesan terbaru yang boleh punya tombol /btw: jawaban bot final terakhir di percakapan. */
export function isSideChatEligible(
  messages: ReadonlyArray<{ id: string; role: string; streaming?: boolean; error?: boolean; cancelled?: boolean }>,
  messageId: string,
): boolean {
  const last = messages.at(-1);
  return (
    !!last &&
    last.id === messageId &&
    last.role === "bot" &&
    !last.streaming &&
    !last.error &&
    !last.cancelled
  );
}

export function newSession(conversationId: string, anchorMessageId: string | null): SideChatSession {
  return {
    conversationId,
    anchorMessageId,
    messages: [],
    pending: false,
    pinned: false,
    folded: false,
    position: null,
    height: null,
  };
}

/** Membuka /btw untuk jawaban lain menggantikan sesi lama; UI wajib konfirmasi bila sesi lama punya isi. */
export function needsReplaceConfirm(
  current: SideChatSession | null,
  conversationId: string,
  anchorMessageId: string | null,
): boolean {
  if (!current || current.messages.length === 0) return false;
  return current.conversationId !== conversationId || current.anchorMessageId !== anchorMessageId;
}

/** Peringatan sebelum pindah percakapan/menutup tab: hanya bila ada isi dan belum di-pin. */
export function needsLeaveWarning(session: SideChatSession | null): boolean {
  return !!session && !session.pinned && session.messages.some((message) => message.role === "user");
}

export function appendTurn(
  session: SideChatSession,
  user: { id: string; text: string },
  assistantId: string,
  now: string,
): SideChatSession {
  return {
    ...session,
    pending: true,
    messages: [
      ...session.messages,
      { id: user.id, role: "user", text: user.text, createdAt: now },
      { id: assistantId, role: "assistant", text: "", createdAt: now, streaming: true },
    ],
  };
}

export type AssistantDraft = { acc: SegmentAccumulator; legacyText: string; redirectQuestion?: string };

export function emptyDraft(): AssistantDraft {
  return { acc: emptyAccumulator(), legacyText: "" };
}

function draftText(draft: AssistantDraft): string {
  const fromSegments = draft.acc.segments
    .flatMap((segment) => (segment.type === "markdown" ? [segment.text] : []))
    .join("");
  return fromSegments || draft.legacyText;
}

/** Terapkan satu frame SSE ke draf jawaban. `done.message` (teks bersih) menjadi sumber akhir. */
export function applyDraftFrame(
  draft: AssistantDraft,
  frame: SseFrame,
): { draft: AssistantDraft; text: string; final: boolean; error?: string } {
  if (frame.type === "token") {
    const next = { ...draft, legacyText: draft.legacyText + frame.text };
    return { draft: next, text: draftText(next), final: false };
  }
  if (frame.type === "segment_start" || frame.type === "segment_delta" || frame.type === "segment_complete") {
    const next = { ...draft, acc: applySegmentEvent(draft.acc, frame) };
    return { draft: next, text: draftText(next), final: false };
  }
  if (frame.type === "side_chat_redirect") {
    const next = { ...draft, redirectQuestion: frame.question };
    return { draft: next, text: draftText(next), final: false };
  }
  if (frame.type === "done") {
    return { draft, text: frame.message || draftText(draft), final: true };
  }
  if (frame.type === "error") {
    return { draft, text: draftText(draft), final: true, error: frame.message };
  }
  return { draft, text: draftText(draft), final: false };
}

export function patchAssistant(
  session: SideChatSession,
  assistantId: string,
  patch: Partial<SideChatMessage>,
): SideChatSession {
  return {
    ...session,
    messages: session.messages.map((message) => (message.id === assistantId ? { ...message, ...patch } : message)),
  };
}

/** Riwayat untuk `side_history`: hanya giliran sah (tanpa yang sedang jalan, galat, kosong, atau pengalihan). */
export function toHistory(session: SideChatSession): Array<{ role: "user" | "model"; text: string }> {
  return session.messages.flatMap((message) => {
    if (message.streaming || message.error || message.redirectQuestion || !message.text.trim()) return [];
    return [{ role: message.role === "assistant" ? ("model" as const) : ("user" as const), text: message.text }];
  });
}

export type PinMessage = { role: "user" | "assistant"; content: string; created_at?: string };

export function toPinMessages(session: SideChatSession): PinMessage[] {
  return session.messages.flatMap((message) =>
    message.streaming || message.error || !message.text.trim()
      ? []
      : [{ role: message.role, content: message.text, created_at: message.createdAt }],
  );
}

export function fromPinMessages(
  conversationId: string,
  anchorMessageId: string | null,
  messages: unknown,
): SideChatSession | null {
  if (!Array.isArray(messages)) return null;
  const restored: SideChatMessage[] = [];
  for (const [index, item] of messages.entries()) {
    if (!item || typeof item !== "object") continue;
    const { role, content, created_at: createdAt } = item as Record<string, unknown>;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim()) continue;
    restored.push({
      id: `pin-${index}`,
      role,
      text: content,
      createdAt: typeof createdAt === "string" ? createdAt : "",
    });
  }
  return { ...newSession(conversationId, anchorMessageId), messages: restored, pinned: true };
}
