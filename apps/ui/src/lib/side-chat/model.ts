/**
 * Pure model for the side chat workspace tab (Fase 34.3): tab shape, draft frames and server row mapping.
 * No React or network here; `store.ts` runs the streams and API calls. The server is the single writer of
 * `side_chats.messages` for tool turns, so the client never sends messages back to it.
 */

import { parseToolActivityList, type ToolActivityItem } from "../activity/model.ts";
import { applySegmentEvent, emptyAccumulator, type SegmentAccumulator } from "../chat-segments.ts";
import type { AskUserQuestionItem, SseFrame } from "../chat-sse.ts";

export type SideChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  streaming?: boolean;
  error?: boolean;
  /** Stage labels from `status` frames (memory only). */
  stages?: string[];
  durationMs?: number;
  /** Compacted tool activity written by the server (`tool_activity`). */
  toolActivity?: ToolActivityItem[];
  /** Artifacts the server stored on the message; `type: "action"` is the D-2 ActionArtifact. */
  artifacts?: Record<string, unknown>[];
};

/** A card the side chat Run is waiting on (permission, question or plan). */
export type SideChatQuestion = { pendingId: string; questions: AskUserQuestionItem[]; sendFailed?: boolean };

/** One side chat tab. `id` is the server row id (the workspace tab keeps the same value as `sideChatId`). */
export type SideChatTab = {
  id: string;
  conversationId: string;
  /** Assistant answer of the main chat this tab was opened on; frozen so the context does not move. */
  anchorMessageId: string | null;
  title: string | null;
  messages: SideChatMessage[];
  pending: boolean;
  /** Server row was read at least once; false while the first load is running. */
  loaded: boolean;
  /** True when the server no longer has this tab (deleted elsewhere). */
  missing?: boolean;
  /** Set when a send fails with 409 `side_chat_busy` (e.g. streaming in another window). */
  busyError?: string | null;
  question: SideChatQuestion | null;
};

export const MAX_SIDE_CHAT_TABS = 8;
export const DEFAULT_TAB_TITLE = "New side chat";
const TITLE_WORDS = 6;

/** Error code the server writes into `tool_activity` when the main chat holds the same folder (KS-4, V-3). */
export const MAIN_CHAT_BUSY_FOLDER = "main_chat_busy_folder";

export function emptyTab(id: string, conversationId: string, anchorMessageId: string | null = null): SideChatTab {
  return { id, conversationId, anchorMessageId, title: null, messages: [], pending: false, loaded: false, question: null };
}

/** Display title: stored title, else the first six words of the first question, else "New side chat". */
export function tabTitle(tab: SideChatTab): string {
  if (tab.title) return tab.title;
  const first = tab.messages.find((message) => message.role === "user")?.text ?? "";
  const words = first.split(/\s+/).filter(Boolean);
  if (words.length === 0) return DEFAULT_TAB_TITLE;
  return words.length > TITLE_WORDS ? `${words.slice(0, TITLE_WORDS).join(" ")}…` : words.join(" ");
}

export function appendTurn(tab: SideChatTab, user: { id: string; text: string }, assistantId: string, now: string): SideChatTab {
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

export type AssistantDraft = { acc: SegmentAccumulator; legacyText: string; stages: string[] };

export function emptyDraft(): AssistantDraft {
  return { acc: emptyAccumulator(), legacyText: "", stages: [] };
}

function draftText(draft: AssistantDraft): string {
  const fromSegments = draft.acc.segments.flatMap((segment) => (segment.type === "markdown" ? [segment.text] : [])).join("");
  return fromSegments || draft.legacyText;
}

export type AppliedFrame = {
  draft: AssistantDraft;
  text: string;
  /** The stream ended (done or error). */
  final: boolean;
  error?: string;
  /** The Run stopped on a card and waits for an answer. */
  question?: SideChatQuestion;
};

/** Apply one SSE frame to the assistant draft. `done.message` (clean text) is the final source. */
export function applyDraftFrame(draft: AssistantDraft, frame: SseFrame): AppliedFrame {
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
  if (frame.type === "ask_user_question") {
    return { draft, text: draftText(draft), final: true, question: { pendingId: frame.pending_id, questions: frame.questions } };
  }
  if (frame.type === "done") return { draft, text: frame.message || draftText(draft), final: true };
  if (frame.type === "error") return { draft, text: draftText(draft), final: true, error: frame.message };
  return { draft, text: draftText(draft), final: false };
}

export function patchAssistant(tab: SideChatTab, assistantId: string, patch: Partial<SideChatMessage>): SideChatTab {
  return { ...tab, messages: tab.messages.map((message) => (message.id === assistantId ? { ...message, ...patch } : message)) };
}

/** Server row (`GET /side-chats`) to a tab. Broken rows are skipped; message ids come from the server. */
export function fromServerTab(raw: unknown, conversationId: string): SideChatTab | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (typeof row.id !== "string") return null;
  const messages: SideChatMessage[] = [];
  if (Array.isArray(row.messages)) {
    for (const [index, item] of row.messages.entries()) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Record<string, unknown>;
      const { role, content } = entry;
      const toolActivity = parseToolActivityList(entry.tool_activity);
      if ((role !== "user" && role !== "assistant") || typeof content !== "string" || (!content.trim() && !toolActivity)) continue;
      const artifacts = Array.isArray(entry.artifacts)
        ? entry.artifacts.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
        : [];
      messages.push({
        id: typeof entry.id === "string" && entry.id ? entry.id : `${row.id}-${index}`,
        role,
        text: content,
        createdAt: typeof entry.created_at === "string" ? entry.created_at : "",
        ...(toolActivity ? { toolActivity } : {}),
        ...(artifacts.length > 0 ? { artifacts } : {}),
      });
    }
  }
  return {
    id: row.id,
    conversationId,
    anchorMessageId: typeof row.anchor_message_id === "string" ? row.anchor_message_id : null,
    title: typeof row.title === "string" && row.title ? row.title : null,
    messages,
    pending: false,
    loaded: true,
    question: null,
  };
}
