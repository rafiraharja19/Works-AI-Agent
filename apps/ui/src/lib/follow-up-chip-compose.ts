import type { ChatMessage } from "@/lib/chat-store";
import { getActionPromptTranslations } from "@/lib/i18n";
import type { ActionChip } from "@/lib/follow-up-chip-rules";

export type ComposedChip =
  { kind: "topic"; id: string; label: string } | { kind: "action"; id: string; action: ActionChip };

export function normalizeChipIdentity(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function actionIdentities(action: ActionChip): string[] {
  return [
    ...getActionPromptTranslations(action.labelKey),
    ...getActionPromptTranslations(action.promptKey),
  ].map(normalizeChipIdentity);
}

/** Pertahankan dua aksi awal meskipun topik bertabrakan dengan label/prompt aksi. */
export function composeChips({
  topics,
  actions,
  state = "none",
  usedPrompts = new Set<string>(),
}: {
  topics?: unknown;
  actions: ActionChip[];
  state?: ChatMessage["followUpsState"];
  usedPrompts?: Set<string>;
}): ComposedChip[] {
  const actionList = actions.slice(0, 6);
  const initialActions = actionList.slice(0, 2);
  const reserved = new Set(initialActions.flatMap(actionIdentities));
  const used = new Set([...usedPrompts].map(normalizeChipIdentity));
  const validTopics: ComposedChip[] = [];
  const seen = new Set<string>(reserved);
  if (state === "received" && Array.isArray(topics)) {
    for (const item of topics) {
      if (typeof item !== "string") continue;
      const label = item.trim();
      const count = Array.from(label).length;
      const key = normalizeChipIdentity(label);
      if (count < 1 || count > 48 || seen.has(key) || used.has(key)) continue;
      seen.add(key);
      validTopics.push({ kind: "topic", id: `topic:${key}`, label });
      if (validTopics.length === 4) break;
    }
  }
  const selectedActions =
    state === "waiting" || validTopics.length > 0 ? initialActions : actionList;
  return [
    ...validTopics,
    ...selectedActions.map((action): ComposedChip => ({ kind: "action", id: action.id, action })),
  ].slice(0, 6);
}
