/**
 * Side chat tab store (Fase 34.3). One entry per server tab id, shared by every view of that tab (workspace pane, pop-out window).
 * The server is the single writer of `side_chats.messages`: this store only streams a turn (`side_chat_id`), shows the live draft
 * and then re-reads the tab from the server, so ids, `tool_activity` and waiting cards always come from the source of truth.
 */

import { useSyncExternalStore } from "react";
import { AnswerRequestError, ChatBusyError, streamAskUserResponse, streamChat, type AskUserQuestionAnswerInput, type SseFrame } from "@/lib/chat-sse";
import type { CardRule } from "@/lib/settings-api";
import { createSideChatTab, deleteSideChatTab, getSideChatPendingQuestion, listSideChatTabs, SideChatApiError } from "./api";
import { appendTurn, applyDraftFrame, emptyDraft, emptyTab, fromServerTab, patchAssistant, tabTitle, type SideChatTab } from "./model";

const tabs = new Map<string, SideChatTab>();
const listeners = new Set<() => void>();
const controllers = new Map<string, AbortController>();
const loading = new Map<string, Promise<void>>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function put(tab: SideChatTab) {
  tabs.set(tab.id, tab);
  emit();
}

function patch(id: string, change: (tab: SideChatTab) => SideChatTab) {
  const tab = tabs.get(id);
  if (tab) put(change(tab));
}

export function getSideChatTab(id: string | null | undefined): SideChatTab | undefined {
  return id ? tabs.get(id) : undefined;
}

export function useSideChatTab(id: string | null | undefined): SideChatTab | undefined {
  return useSyncExternalStore(subscribe, () => getSideChatTab(id), () => undefined);
}

/** Read this conversation's tabs from the server into the store; a tab that is streaming right now keeps its live draft. */
export function loadSideChats(conversationId: string): Promise<void> {
  const running = loading.get(conversationId);
  if (running) return running;
  const run = (async () => {
    const rows = await listSideChatTabs(conversationId);
    const seen = new Set<string>();
    for (const row of rows) {
      const tab = fromServerTab(row, conversationId);
      if (!tab) continue;
      seen.add(tab.id);
      const current = tabs.get(tab.id);
      if (current?.pending) continue;
      tabs.set(tab.id, { ...tab, question: current?.question ?? null });
    }
    for (const [id, tab] of tabs) if (tab.conversationId === conversationId && !seen.has(id) && !tab.pending) tabs.set(id, { ...tab, missing: true });
    emit();
  })().finally(() => loading.delete(conversationId));
  loading.set(conversationId, run);
  return run;
}

/** Make sure a tab is loaded with its waiting card; marks it `missing` when the server no longer has it. */
export async function ensureSideChat(conversationId: string, sideChatId: string): Promise<void> {
  const current = tabs.get(sideChatId);
  if (current?.loaded && !current.missing) return;
  if (!current) put(emptyTab(sideChatId, conversationId));
  await loadSideChats(conversationId);
  const tab = tabs.get(sideChatId);
  if (!tab || tab.missing) {
    put({ ...(tab ?? emptyTab(sideChatId, conversationId)), loaded: true, missing: true });
    return;
  }
  const question = await getSideChatPendingQuestion(conversationId, sideChatId);
  patch(sideChatId, (latest) => ({ ...latest, question: latest.pending ? latest.question : question }));
}

/** Ids of this conversation's tabs the server still has, to prune restored workspace tabs. */
export async function serverSideChatIds(conversationId: string): Promise<string[]> {
  await loadSideChats(conversationId);
  return [...tabs.values()].filter((tab) => tab.conversationId === conversationId && !tab.missing).map((tab) => tab.id);
}

/** Create a tab for the main chat answer `anchorMessageId`. Resolves to the server id, or null with a reason. */
export async function createSideChat(
  conversationId: string,
  anchorMessageId: string,
): Promise<{ id: string } | { error: "too_many" | "failed" }> {
  try {
    const tab = fromServerTab(await createSideChatTab(conversationId, anchorMessageId), conversationId);
    if (!tab) return { error: "failed" };
    put(tab);
    return { id: tab.id };
  } catch (error) {
    return { error: error instanceof SideChatApiError && error.code === "too_many_side_chats" ? "too_many" : "failed" };
  }
}

/** Delete the tab: the server stops its Run and counts a waiting card as denied (D-8). */
export async function deleteSideChat(id: string): Promise<void> {
  const tab = tabs.get(id);
  controllers.get(id)?.abort();
  controllers.delete(id);
  tabs.delete(id);
  emit();
  if (tab) await deleteSideChatTab(tab.conversationId, id);
}

/** Re-read one tab (and its waiting card) from the server after a turn. */
export async function refreshSideChat(id: string): Promise<void> {
  const tab = tabs.get(id);
  if (!tab) return;
  const rows = await listSideChatTabs(tab.conversationId);
  const fresh = rows.map((row) => fromServerTab(row, tab.conversationId)).find((candidate) => candidate?.id === id);
  const question = await getSideChatPendingQuestion(tab.conversationId, id);
  patch(id, (current) => (fresh ? { ...fresh, question, pending: current.pending, busyError: current.busyError } : { ...current, missing: true }));
}

async function consume(id: string, source: AsyncIterable<SseFrame>, assistantId: string, abort: AbortController): Promise<{ failed?: string; sendFailed?: boolean }> {
  const startedAt = Date.now();
  let draft = emptyDraft();
  let failed: string | undefined;
  let waiting = false;
  try {
    for await (const frame of source) {
      const applied = applyDraftFrame(draft, frame);
      draft = applied.draft;
      patch(id, (tab) => patchAssistant(tab, assistantId, { text: applied.text, stages: draft.stages }));
      if (applied.question) {
        waiting = true;
        patch(id, (tab) => ({ ...tab, question: applied.question ?? null }));
      }
      if (applied.final) {
        failed = applied.error;
        break;
      }
    }
  } catch (error) {
    if (abort.signal.aborted) return {};
    if (error instanceof AnswerRequestError) return { failed: error.code, sendFailed: true };
    if (error instanceof ChatBusyError) {
      patch(id, (tab) => ({ ...tab, busyError: error.message }));
      failed = error.message;
    } else {
      failed = error instanceof SideChatApiError ? error.code : error instanceof Error ? error.message : "Failed";
    }
  }
  patch(id, (tab) => ({
    ...patchAssistant(tab, assistantId, { streaming: false, durationMs: Date.now() - startedAt, ...(failed ? { error: true } : {}) }),
    pending: false,
    ...(waiting ? {} : { question: null }),
  }));
  return failed ? { failed } : {};
}

async function run(id: string, assistantId: string, open: (signal: AbortSignal) => AsyncIterable<SseFrame>): Promise<{ failed?: string; sendFailed?: boolean }> {
  const abort = new AbortController();
  controllers.set(id, abort);
  try {
    return await consume(id, open(abort.signal), assistantId, abort);
  } finally {
    if (controllers.get(id) === abort) controllers.delete(id);
    if (!abort.signal.aborted) await refreshSideChat(id);
  }
}

/** Send one question in the tab. Does nothing while the tab is answering or waiting on a card. */
export async function sendSideChat(id: string, text: string, options: { userName: string; files?: File[]; webOrigin?: string | null }): Promise<void> {
  const trimmed = text.trim();
  const tab = tabs.get(id);
  if (!tab || tab.pending || tab.question || (!trimmed && !options.files?.length)) return;
  const assistantId = uid();
  put(appendTurn({ ...tab, busyError: null }, { id: uid(), text: trimmed }, assistantId, new Date().toISOString()));
  await run(id, assistantId, (signal) =>
    streamChat({
      message: trimmed,
      conversationId: null,
      incognito: false,
      userName: options.userName,
      files: options.files ?? null,
      webOrigin: options.webOrigin ?? null,
      sideChat: { conversationId: tab.conversationId, anchorMessageId: tab.anchorMessageId, history: [], serverId: id },
      signal,
    }),
  );
}

/** Answer the waiting card; the Run resumes into a new answer bubble. A rejected answer keeps the card with Retry. */
export async function answerSideChatQuestion(id: string, answers: AskUserQuestionAnswerInput[], rule?: CardRule): Promise<boolean> {
  const tab = tabs.get(id);
  const question = tab?.question;
  if (!tab || !question || tab.pending) return false;
  const assistantId = uid();
  put({
    ...tab,
    pending: true,
    question: null,
    messages: [...tab.messages, { id: assistantId, role: "assistant", text: "", createdAt: new Date().toISOString(), streaming: true }],
  });
  const result = await run(id, assistantId, (signal) => streamAskUserResponse({ pendingId: question.pendingId, answers, rule, signal }));
  if (result.sendFailed) {
    patch(id, (current) => ({
      ...current,
      pending: false,
      question: { ...question, sendFailed: true },
      messages: current.messages.filter((message) => message.id !== assistantId),
    }));
    return false;
  }
  return !result.failed;
}

export function titleOf(tab: SideChatTab): string {
  return tabTitle(tab);
}

/** Test and dev fixtures only: replace the store content without the network. */
export function __devSeedSideChats(seed: SideChatTab[]): void {
  for (const controller of controllers.values()) controller.abort();
  controllers.clear();
  loading.clear();
  tabs.clear();
  for (const tab of seed) tabs.set(tab.id, tab);
  emit();
}
