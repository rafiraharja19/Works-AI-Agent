import { apiJson } from "@/lib/api";

/** `/model` atau `/model <nama>` yang diketik di composer. Bukan perintah bila nama perintah berbeda (`/modelx`). */
export function parseModelCommand(text: string): { arg?: string } | null {
  const match = /^\/model(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  const arg = match[1]?.trim();
  return arg ? { arg: arg.slice(0, 128) } : {};
}

export type SelectableModel = { id: string; provider_id: string };
export type ConversationModel = { model: string | null; available: SelectableModel[] };

const path = (conversationId: string) => `/api/conversations/${encodeURIComponent(conversationId)}/model`;

export const getConversationModel = (conversationId: string) => apiJson<ConversationModel>(path(conversationId));

export const setConversationModel = (conversationId: string, model: string | null) =>
  apiJson<{ model: string | null; cache_reset: boolean }>(path(conversationId), { method: "PUT", json: { model } });

export type ModelChoice = { kind: "auto" } | { kind: "model"; id: string } | { kind: "unknown" };

/** `auto`/`default` = kembali ke pilihan otomatis; selain itu nama persis, atau potongan nama yang hanya cocok dengan satu model. */
export function resolveModelArg(arg: string, available: SelectableModel[]): ModelChoice {
  const wanted = arg.trim().toLowerCase();
  if (wanted === "auto" || wanted === "default") return { kind: "auto" };
  const exact = available.find((item) => item.id.toLowerCase() === wanted);
  if (exact) return { kind: "model", id: exact.id };
  const partial = available.filter((item) => item.id.toLowerCase().includes(wanted));
  return partial.length === 1 ? { kind: "model", id: partial[0]!.id } : { kind: "unknown" };
}
