import { refreshActiveConversationMessages } from "@/lib/chat-store";
import { closeWorkspaceTab, getWorkspaceLayout, openOrFocusWorkspaceTab, setWorkspaceTabDormant, wakeDormantWorkspaceTab, type WorkspaceTab } from "@/lib/workspace";

/** Serah-terima tab antar jendela lewat localStorage (satu origin): id tab saja yang melewati IPC (L1.6), isinya tidak. */
const key = (tabId: string) => `works.sideChatWindow.${tabId}`;
const VALID_SIDE_CHAT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const poppedOutWorkspaceTabs = new Map<string, { groupId: string; tab: WorkspaceTab }>();

/** The window only needs the parent conversation (and optional chat kind/title): messages come from the server. */
export type WindowHandoff = { conversationId: string; kind?: "side-chat" | "chat"; title?: string };

export function chatWindowHandoffId(tab: Pick<WorkspaceTab, "id" | "conversationId">): string | null {
  if (tab.conversationId) {
    const prefixed = `chat-${tab.conversationId}`;
    if (VALID_SIDE_CHAT_ID.test(prefixed)) return prefixed;
    if (VALID_SIDE_CHAT_ID.test(tab.conversationId)) return tab.conversationId;
  }
  return VALID_SIDE_CHAT_ID.test(tab.id) ? tab.id : null;
}

export function writeWindowHandoff(tabId: string, handoff: WindowHandoff): void {
  try {
    localStorage.setItem(key(tabId), JSON.stringify(handoff));
  } catch {
    /* penyimpanan penuh/dimatikan: tab kembali apa adanya dari server */
  }
}

export function readWindowHandoff(tabId: string): WindowHandoff | null {
  try {
    const raw = localStorage.getItem(key(tabId));
    const data = raw ? (JSON.parse(raw) as Partial<WindowHandoff>) : null;
    if (!data || typeof data.conversationId !== "string") return null;
    return {
      conversationId: data.conversationId,
      ...(data.kind === "chat" || data.kind === "side-chat" ? { kind: data.kind } : {}),
      ...(typeof data.title === "string" && data.title.trim() ? { title: data.title.trim() } : {}),
    };
  } catch {
    return null;
  }
}

export function clearWindowHandoff(tabId: string): void {
  try {
    localStorage.removeItem(key(tabId));
  } catch {
    /* abaikan */
  }
}

export function resetPoppedOutWorkspaceSideChats(): void {
  poppedOutWorkspaceTabs.clear();
}

/**
 * Pop out a `chat` tab to its own OS window; the origin tab stays in the pane as dormant with "Open in window".
 */
export async function popOutWorkspaceChat(tab: WorkspaceTab, groupId: string): Promise<boolean> {
  if (tab.kind !== "chat" || !tab.conversationId || typeof window === "undefined") return false;
  const open = window.works?.desktop?.openSideChatWindow;
  if (!open) return false;

  const handoffId = chatWindowHandoffId(tab);
  if (!handoffId) return false;

  const handoff: WindowHandoff = {
    conversationId: tab.conversationId,
    kind: "chat",
    title: tab.customTitle || tab.title,
  };
  writeWindowHandoff(handoffId, handoff);
  try {
    if (await open(handoffId)) {
      poppedOutWorkspaceTabs.set(handoffId, { groupId, tab });
      setWorkspaceTabDormant(groupId, tab.id, true);
      return true;
    }
  } catch {
    /* jatuh ke pemulihan di bawah */
  }
  clearWindowHandoff(handoffId);
  return false;
}

/** Focus an already popped-out chat window (or reopen it if the window was closed outside the listener). */
export async function focusPoppedOutChatWindow(tab: WorkspaceTab): Promise<boolean> {
  if (tab.kind !== "chat" || !tab.conversationId || typeof window === "undefined") return false;
  const open = window.works?.desktop?.openSideChatWindow;
  if (!open) return false;
  const handoffId = chatWindowHandoffId(tab);
  if (!handoffId) return false;
  if (!readWindowHandoff(handoffId)) {
    writeWindowHandoff(handoffId, {
      conversationId: tab.conversationId,
      kind: "chat",
      title: tab.customTitle || tab.title,
    });
  }
  try {
    return await open(handoffId);
  } catch {
    return false;
  }
}

/**
 * Lepas tab `side-chat` atau `chat` dari workspace ke jendela OS memakai IPC desktop `openSideChatWindow` (KP-4, 34.17e).
 * Tab `side-chat` ditutup dari strip hanya bila jendela OS berhasil dibuka; tab `chat` menjadi dormant.
 */
export async function popOutWorkspaceSideChat(tab: WorkspaceTab, groupId: string): Promise<boolean> {
  if (tab.kind === "chat") return popOutWorkspaceChat(tab, groupId);
  if (tab.kind !== "side-chat" || typeof window === "undefined") return false;
  const open = window.works?.desktop?.openSideChatWindow;
  if (!open) return false;

  const handoffId =
    tab.sideChatId && VALID_SIDE_CHAT_ID.test(tab.sideChatId)
      ? tab.sideChatId
      : VALID_SIDE_CHAT_ID.test(tab.id)
        ? tab.id
        : null;
  if (!handoffId) return false;

  if (!tab.conversationId) return false;
  const handoff: WindowHandoff = { conversationId: tab.conversationId };

  writeWindowHandoff(handoffId, handoff);
  try {
    if (await open(handoffId)) {
      poppedOutWorkspaceTabs.set(handoffId, { groupId, tab });
      closeWorkspaceTab(groupId, tab.id, { force: true });
      return true;
    }
  } catch {
    /* jatuh ke pemulihan di bawah */
  }
  clearWindowHandoff(handoffId);
  return false;
}

/** Pulihkan tab `side-chat` atau bangunkan tab `chat` dormant saat jendela OS ditutup atau dikembalikan. */
export function restorePoppedOutWorkspaceSideChat(handoffId: string): boolean {
  const saved = poppedOutWorkspaceTabs.get(handoffId);
  const handoff = readWindowHandoff(handoffId);
  if (!saved) {
    if (handoff?.kind !== "chat") return false;
    clearWindowHandoff(handoffId);
    const layout = getWorkspaceLayout();
    let woke = false;
    for (const [groupId, group] of Object.entries(layout.groups)) {
      for (const tab of group.tabs) {
        if (tab.kind === "chat" && tab.dormant && tab.conversationId === handoff.conversationId) {
          wakeDormantWorkspaceTab(groupId, tab.id);
          woke = true;
        }
      }
    }
    if (woke) void refreshActiveConversationMessages(handoff.conversationId);
    return woke;
  }

  poppedOutWorkspaceTabs.delete(handoffId);
  clearWindowHandoff(handoffId);

  const layout = getWorkspaceLayout();
  const targetGroupId = layout.groups[saved.groupId] ? saved.groupId : layout.activeGroupId;
  if (saved.tab.kind === "chat") {
    wakeDormantWorkspaceTab(targetGroupId, saved.tab.id);
    if (saved.tab.conversationId) void refreshActiveConversationMessages(saved.tab.conversationId);
    return true;
  }
  openOrFocusWorkspaceTab(
    {
      ...saved.tab,
      id: saved.tab.id,
      title: saved.tab.title,
      status: saved.tab.status === "unread" ? "idle" : saved.tab.status,
    },
    { groupId: targetGroupId, activate: true },
  );
  return true;
}
