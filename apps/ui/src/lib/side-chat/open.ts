import { listMessages } from "@/lib/conversations";
import { getTabRegistryEntry, type OpenTabInput, type OpenTabOptions } from "@/lib/workspace";
import { createSideChat } from "./store";

export type OpenSideChatResult = "opened" | "too_many" | "no_answer" | "failed";

export const TOO_MANY_MESSAGE = "Up to 8 side chats per conversation";
export const NO_ANSWER_MESSAGE = "Send a message first so there is an answer to discuss.";

/** Newest finished assistant answer of the parent conversation: the frozen context of a new side chat. */
async function latestAnswerId(conversationId: string): Promise<string | null> {
  const rows = await listMessages(conversationId);
  return [...rows].reverse().find((row) => row.role === "assistant" && row.content.trim())?.id ?? null;
}

/** Create a side chat on the server and open its workspace tab. `anchorMessageId` defaults to the latest answer. */
export async function openSideChatTab(
  conversationId: string,
  open: (input: OpenTabInput, options?: OpenTabOptions) => void,
  options: { anchorMessageId?: string; groupId?: string } = {},
): Promise<OpenSideChatResult> {
  try {
    const anchor = options.anchorMessageId ?? (await latestAnswerId(conversationId));
    if (!anchor) return "no_answer";
    const created = await createSideChat(conversationId, anchor);
    if ("error" in created) return created.error;
    const entry = getTabRegistryEntry("side-chat");
    if (!entry) return "failed";
    open(entry.createDefault({ conversationId, sideChatId: created.id }), options.groupId ? { groupId: options.groupId } : undefined);
    return "opened";
  } catch {
    return "failed";
  }
}

export function openSideChatMessage(result: OpenSideChatResult): string | null {
  if (result === "too_many") return TOO_MANY_MESSAGE;
  if (result === "no_answer") return NO_ANSWER_MESSAGE;
  return result === "failed" ? "Could not open a side chat." : null;
}
