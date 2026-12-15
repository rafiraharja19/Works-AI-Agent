/** Side chat API: tabs (`/api/conversations/{id}/side-chats`), proposals, the main chat queue and action decisions (Fase 34). */

import { CHAT_API_BASE, getAuthHeaders, sanitizeAskUserQuestions, type ActionDecisionInput } from "@/lib/chat-sse";
import type { SideChatQuestion } from "./model";

/** Send-to-main proposal (D-6). `files` is already capped by the server; `files_more` counts the hidden rest. */
export type SideProposal = {
  id: string;
  side_chat_id: string;
  conversation_id: string;
  title: string;
  content: string;
  files: string[];
  files_more: number;
  origin: "tool" | "manual";
  status: "proposed" | "queued" | "sent" | "declined";
};

export class SideChatApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`Side chat request failed: ${status} ${code}`);
  }
}

/** D-7 limits; the server still has the last word. */
export const PROPOSAL_LIMITS = { title: 120, content: 8000, files: 50 } as const;

/** Query key of the main chat side queue (shared by the bubbles and the confirmation card). */
export const sideQueueKey = (conversationId: string) => ["side-queue", conversationId] as const;

const enc = encodeURIComponent;

function tabsBase(conversationId: string): string {
  return `${CHAT_API_BASE}/api/conversations/${enc(conversationId)}/side-chats`;
}

async function request(url: string, method: string, body?: unknown): Promise<Response> {
  const response = await fetch(url, {
    method,
    headers: { ...(await getAuthHeaders()), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { detail?: { code?: unknown } } | null;
    const code = data?.detail?.code;
    throw new SideChatApiError(response.status, typeof code === "string" ? code : `http_${response.status}`);
  }
  return response;
}

/** Raw rows of this conversation's tabs. Old/failed server -> empty list (not a UI error). */
export async function listSideChatTabs(conversationId: string): Promise<unknown[]> {
  try {
    const data = (await (await request(tabsBase(conversationId), "GET")).json()) as { side_chats?: unknown };
    return Array.isArray(data.side_chats) ? data.side_chats : [];
  } catch {
    return [];
  }
}

/** Create an empty tab on the server and return its raw row; the server is the only writer of its messages. */
export async function createSideChatTab(conversationId: string, anchorMessageId: string, title?: string | null): Promise<unknown> {
  const response = await request(tabsBase(conversationId), "POST", { anchor_message_id: anchorMessageId, messages: [], ...(title ? { title } : {}) });
  return ((await response.json()) as { side_chat?: unknown }).side_chat;
}

/** Delete the tab; the server stops its Run and removes cards that are still waiting. */
export async function deleteSideChatTab(conversationId: string, sideChatId: string): Promise<boolean> {
  try {
    await request(`${tabsBase(conversationId)}/${enc(sideChatId)}`, "DELETE");
    return true;
  } catch {
    return false;
  }
}

/** The card this tab's Run is waiting on, or null. */
export async function getSideChatPendingQuestion(conversationId: string, sideChatId: string): Promise<SideChatQuestion | null> {
  try {
    const response = await request(`${CHAT_API_BASE}/api/conversations/${enc(conversationId)}/pending-question?side_chat_id=${enc(sideChatId)}`, "GET");
    const data = (await response.json()) as { pending_question?: { id?: unknown; questions?: unknown } | null };
    const pending = data.pending_question;
    if (!pending || typeof pending.id !== "string") return null;
    const questions = sanitizeAskUserQuestions(pending.questions);
    return questions.length > 0 ? { pendingId: pending.id, questions } : null;
  } catch {
    return null;
  }
}

export async function listProposals(conversationId: string, sideChatId: string): Promise<SideProposal[]> {
  try {
    const data = (await (await request(`${tabsBase(conversationId)}/${enc(sideChatId)}/proposals`, "GET")).json()) as { proposals?: SideProposal[] };
    return Array.isArray(data.proposals) ? data.proposals : [];
  } catch {
    return [];
  }
}

/** Manual "Send to main chat": opens the same confirmation card as a tool proposal. */
export async function createProposal(conversationId: string, sideChatId: string, title: string, content: string): Promise<SideProposal> {
  const response = await request(`${tabsBase(conversationId)}/${enc(sideChatId)}/proposals`, "POST", { title, content });
  return ((await response.json()) as { proposal: SideProposal }).proposal;
}

export async function sendProposal(
  conversationId: string,
  sideChatId: string,
  proposalId: string,
  edits: { title?: string; content?: string; files?: string[] },
): Promise<{ proposal: SideProposal; delivered: boolean }> {
  const response = await request(`${tabsBase(conversationId)}/${enc(sideChatId)}/proposals/${enc(proposalId)}/send`, "POST", edits);
  return (await response.json()) as { proposal: SideProposal; delivered: boolean };
}

export async function declineProposal(conversationId: string, sideChatId: string, proposalId: string): Promise<void> {
  await request(`${tabsBase(conversationId)}/${enc(sideChatId)}/proposals/${enc(proposalId)}/decline`, "POST", {});
}

/** Queued proposals waiting for the main chat (D-6). */
export async function listSideQueue(conversationId: string): Promise<SideProposal[]> {
  try {
    const data = (await (await request(`${CHAT_API_BASE}/api/conversations/${enc(conversationId)}/side-queue`, "GET")).json()) as { queue?: SideProposal[]; proposals?: SideProposal[] };
    const rows = data.queue ?? data.proposals;
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export async function updateQueued(conversationId: string, proposalId: string, edits: { title?: string; content?: string }): Promise<SideProposal> {
  const response = await request(`${CHAT_API_BASE}/api/conversations/${enc(conversationId)}/side-queue/${enc(proposalId)}`, "PATCH", edits);
  const data = (await response.json()) as { proposal: SideProposal };
  return data.proposal;
}

export async function removeQueued(conversationId: string, proposalId: string): Promise<void> {
  await request(`${CHAT_API_BASE}/api/conversations/${enc(conversationId)}/side-queue/${enc(proposalId)}`, "DELETE");
}

/** D-2: answer the side chat ActionArtifact decisions of one assistant message. */
export async function submitSideActionResponse(
  conversationId: string,
  sideChatId: string,
  messageId: string,
  decisions: ActionDecisionInput[],
): Promise<{ ok: boolean; results?: Array<{ id: string; status: string; detail?: string }> }> {
  const response = await request(`${tabsBase(conversationId)}/${enc(sideChatId)}/action-response`, "POST", { message_id: messageId, decisions });
  const data = (await response.json().catch(() => null)) as { results?: Array<{ id: string; status: string; detail?: string }> } | null;
  return { ok: true, ...(data?.results ? { results: data.results } : {}) };
}
