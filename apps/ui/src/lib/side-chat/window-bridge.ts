import { useEffect } from "react";
import { closeWorkspaceTab, getWorkspaceLayout, openOrFocusWorkspaceTab, type WorkspaceTab } from "@/lib/workspace";

/** Serah-terima tab antar jendela lewat localStorage (satu origin): id tab saja yang melewati IPC (L1.6), isinya tidak. */
const key = (tabId: string) => `works.sideChatWindow.${tabId}`;
const VALID_SIDE_CHAT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const poppedOutWorkspaceTabs = new Map<string, { groupId: string; tab: WorkspaceTab }>();

/** The window only needs the parent conversation: messages come from the server. */
export type WindowHandoff = { conversationId: string };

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
    return data && typeof data.conversationId === "string" ? { conversationId: data.conversationId } : null;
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
 * Lepas tab `side-chat` dari workspace ke jendela OS memakai IPC desktop `openSideChatWindow` (KP-4).
 * Tab ditutup dari strip workspace hanya bila jendela OS benar-benar berhasil dibuka.
 */
export async function popOutWorkspaceSideChat(tab: WorkspaceTab, groupId: string): Promise<boolean> {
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

/** Pulihkan tab `side-chat` yang dilepas dari workspace saat jendela OS ditutup atau dikembalikan. */
export function restorePoppedOutWorkspaceSideChat(handoffId: string): boolean {
  const saved = poppedOutWorkspaceTabs.get(handoffId);
  if (!saved) return false;

  poppedOutWorkspaceTabs.delete(handoffId);

  clearWindowHandoff(handoffId);

  const layout = getWorkspaceLayout();
  const targetGroupId = layout.groups[saved.groupId] ? saved.groupId : layout.activeGroupId;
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

/**
 * Main window: a pop-out window closing or returning is handled by `restorePoppedOutWorkspaceSideChat` (workspace provider).
 * This hook only forwards the legacy "send to main" text into the composer.
 * TODO(34.3-bagian-3): remove with the `side-chat:send-to-main` IPC.
 */
export function useSideChatWindowReturn(onForwardText?: (text: string) => void): void {
  useEffect(() => {
    const desktop = window.works?.desktop;
    if (!desktop?.onSideChatSentToMain) return;
    return desktop.onSideChatSentToMain((_tabId, text) => {
      if (text) onForwardText?.(text);
    });
  }, [onForwardText]);
}
