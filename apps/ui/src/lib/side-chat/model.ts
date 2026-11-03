/**
 * Model murni Side Chat bertab (14b.10c): bentuk tab, transisi, dan konversi ke/dari riwayat stream + baris server.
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
  /** Tahap aktivitas dari frame `status` (hanya di memori; tidak disimpan ke server). */
  stages?: string[];
  durationMs?: number;
};

/** Satu tab side chat. `id` lokal dan stabil; `serverId` baru ada setelah giliran pertama tersimpan. */
export type SideChatTab = {
  id: string;
  serverId: string | null;
  /** Jawaban asisten main chat saat tab dibuka; dibekukan, jadi konteks tab tidak ikut berubah saat main chat berlanjut. */
  anchorMessageId: string | null;
  title: string | null;
  messages: SideChatMessage[];
  pending: boolean;
  /** false bila simpan terakhir gagal; dicoba lagi pada giliran berikutnya. */
  saved: boolean;
};

export type SideChatState = {
  conversationId: string;
  tabs: SideChatTab[];
  activeTabId: string | null;
  panelOpen: boolean;
};

export const MAX_SIDE_CHAT_TABS = 8;
export const DEFAULT_TAB_TITLE = "New side chat";
const TITLE_WORDS = 6;

/** Pesan terbaru yang boleh membuka side chat: jawaban bot final terakhir di percakapan. */
export function isSideChatEligible(
  messages: ReadonlyArray<{ id: string; role: string; streaming?: boolean; error?: boolean; cancelled?: boolean }>,
  messageId: string,
): boolean {
  const last = messages.at(-1);
  return !!last && last.id === messageId && last.role === "bot" && !last.streaming && !last.error && !last.cancelled;
}

export function newTab(id: string, anchorMessageId: string | null): SideChatTab {
  return { id, serverId: null, anchorMessageId, title: null, messages: [], pending: false, saved: true };
}

export function emptyState(conversationId: string): SideChatState {
  return { conversationId, tabs: [], activeTabId: null, panelOpen: false };
}

/** Judul tampil: judul tersimpan, selain itu 6 kata pertama pertanyaan pertama, selain itu "New side chat". */
export function tabTitle(tab: SideChatTab): string {
  if (tab.title) return tab.title;
  const first = tab.messages.find((message) => message.role === "user")?.text ?? "";
  const words = first.split(/\s+/).filter(Boolean);
  if (words.length === 0) return DEFAULT_TAB_TITLE;
  return words.length > TITLE_WORDS ? `${words.slice(0, TITLE_WORDS).join(" ")}…` : words.join(" ");
}

export function canAddTab(state: SideChatState | null): boolean {
  return !state || state.tabs.length < MAX_SIDE_CHAT_TABS;
}

export function addTab(state: SideChatState, tab: SideChatTab): SideChatState {
  return { ...state, tabs: [...state.tabs, tab], activeTabId: tab.id, panelOpen: true };
}

export function activateTab(state: SideChatState, tabId: string): SideChatState {
  return state.tabs.some((tab) => tab.id === tabId) ? { ...state, activeTabId: tabId } : state;
}

/** Tab terdekat (kanan, selain itu kiri) menjadi aktif bila yang aktif ditutup; panel menutup saat tab habis. */
export function removeTab(state: SideChatState, tabId: string): SideChatState {
  const index = state.tabs.findIndex((tab) => tab.id === tabId);
  if (index === -1) return state;
  const tabs = state.tabs.filter((tab) => tab.id !== tabId);
  const activeTabId =
    state.activeTabId === tabId ? (tabs[Math.min(index, tabs.length - 1)]?.id ?? null) : state.activeTabId;
  return { ...state, tabs, activeTabId, panelOpen: tabs.length === 0 ? false : state.panelOpen };
}

export function patchTab(state: SideChatState, tabId: string, patch: Partial<SideChatTab>): SideChatState {
  return { ...state, tabs: state.tabs.map((tab) => (tab.id === tabId ? { ...tab, ...patch } : tab)) };
}

export function appendTurn(
  tab: SideChatTab,
  user: { id: string; text: string },
  assistantId: string,
  now: string,
): SideChatTab {
  return {
    ...tab,
    pending: true,
    messages: [
      ...tab.messages,
      { id: user.id, role: "user", text: user.text, createdAt: now },
      { id: assistantId, role: "assistant", text: "", createdAt: now, streaming: true },
    ],
  };
}

export type AssistantDraft = { acc: SegmentAccumulator; legacyText: string; redirectQuestion?: string; stages: string[] };

export function emptyDraft(): AssistantDraft {
  return { acc: emptyAccumulator(), legacyText: "", stages: [] };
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
  if (frame.type === "status") {
    const next = { ...draft, stages: [...draft.stages, frame.stage] };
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

export function patchAssistant(tab: SideChatTab, assistantId: string, patch: Partial<SideChatMessage>): SideChatTab {
  return {
    ...tab,
    messages: tab.messages.map((message) => (message.id === assistantId ? { ...message, ...patch } : message)),
  };
}

/** Riwayat untuk `side_history`: hanya giliran sah (tanpa yang sedang jalan, galat, kosong, atau pengalihan). */
export function toHistory(tab: SideChatTab): Array<{ role: "user" | "model"; text: string }> {
  return tab.messages.flatMap((message) => {
    if (message.streaming || message.error || message.redirectQuestion || !message.text.trim()) return [];
    return [{ role: message.role === "assistant" ? ("model" as const) : ("user" as const), text: message.text }];
  });
}

export type StoredMessage = { role: "user" | "assistant"; content: string; created_at?: string };

/**
 * Isi yang disimpan ke server. Pasangan pengalihan (pertanyaan + jawaban "tanyakan di main chat") tidak disimpan: setelah muat
 * ulang ia akan tampil sebagai jawaban biasa, padahal bukan jawaban.
 */
export function toStoredMessages(tab: SideChatTab): StoredMessage[] {
  const skipped = new Set<string>();
  tab.messages.forEach((message, index) => {
    if (message.role === "assistant" && message.redirectQuestion) {
      skipped.add(message.id);
      const before = tab.messages[index - 1];
      if (before?.role === "user") skipped.add(before.id);
    }
  });
  return tab.messages.flatMap((message) =>
    skipped.has(message.id) || message.streaming || message.error || !message.text.trim()
      ? []
      : [{ role: message.role, content: message.text, created_at: message.createdAt }],
  );
}

/** Baris server (`GET /side-chats`) menjadi tab. Baris rusak dilewati. */
export function fromServerTab(raw: unknown): SideChatTab | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (typeof row.id !== "string") return null;
  const messages: SideChatMessage[] = [];
  if (Array.isArray(row.messages)) {
    for (const [index, item] of row.messages.entries()) {
      if (!item || typeof item !== "object") continue;
      const { role, content, created_at: createdAt } = item as Record<string, unknown>;
      if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim()) continue;
      messages.push({ id: `${row.id}-${index}`, role, text: content, createdAt: typeof createdAt === "string" ? createdAt : "" });
    }
  }
  return {
    id: row.id,
    serverId: row.id,
    anchorMessageId: typeof row.anchor_message_id === "string" ? row.anchor_message_id : null,
    title: typeof row.title === "string" && row.title ? row.title : null,
    messages,
    pending: false,
    saved: true,
  };
}
