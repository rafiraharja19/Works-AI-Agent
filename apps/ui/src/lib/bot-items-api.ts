import { apiJson } from "@/lib/api";

export type BotItemStatus = "needs_you" | "working" | "stale" | "done";
export type BotItem = {
  id: string;
  bot_id: string;
  bot_name: string;
  conversation_id: string;
  title: string;
  status: BotItemStatus;
  question: { id: string; text: string; options: string[]; asked_at: string } | null;
  links: string[];
  queued: number;
  created_at: string;
  active_at: string;
  updated_at: string;
};
export type QueueEntry = { id: string; content: string; status: "queued" | "sending" | "held" };

export const botItemsKey = (teamId: string) => ["bot-items", teamId] as const;

const team = (teamId: string) => `/api/bot-teams/${encodeURIComponent(teamId)}/items`;
const queue = (conversationId: string) => `/api/conversations/${encodeURIComponent(conversationId)}/bot-queue`;
const post = <T>(path: string, json?: unknown) => apiJson<T>(path, { method: "POST", json });

export const botItemsApi = {
  list: (teamId: string, botId?: string) =>
    apiJson<{ items: BotItem[] }>(`${team(teamId)}${botId ? `?bot_id=${encodeURIComponent(botId)}` : ""}`),
  answer: (teamId: string, itemId: string, body: { question_id: string; option?: number; text?: string }) =>
    post(`${team(teamId)}/${encodeURIComponent(itemId)}/answer`, body),
  resume: (teamId: string, itemId: string) => post(`${team(teamId)}/${encodeURIComponent(itemId)}/resume`),
  done: (teamId: string, itemId: string) => post(`${team(teamId)}/${encodeURIComponent(itemId)}/done`),
};

export const botQueueApi = {
  ready: () => apiJson<{ conversation_ids: string[] }>("/api/bot-queue"),
  list: (conversationId: string) => apiJson<{ queue: QueueEntry[] }>(queue(conversationId)),
  add: (conversationId: string, content: string) => post(queue(conversationId), { content }),
  edit: (conversationId: string, id: string, content: string) =>
    apiJson(`${queue(conversationId)}/${encodeURIComponent(id)}`, { method: "PATCH", json: { content } }),
  remove: (conversationId: string, id: string) =>
    apiJson(`${queue(conversationId)}/${encodeURIComponent(id)}`, { method: "DELETE" }),
  claim: (conversationId: string) => post<{ entry: { id: string; content: string } | null }>(`${queue(conversationId)}/claim`),
  sent: (conversationId: string, id: string) => post(`${queue(conversationId)}/${encodeURIComponent(id)}/sent`),
  hold: (conversationId: string) => post(`${queue(conversationId)}/hold`),
  release: (conversationId: string) => post(`${queue(conversationId)}/release`),
};
