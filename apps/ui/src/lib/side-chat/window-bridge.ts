import { useEffect } from "react";
import { closeWorkspaceTab, getWorkspaceLayout, openOrFocusWorkspaceTab, type WorkspaceTab } from "@/lib/workspace";
import { activateSideChatTab, attachSideChatTab, detachSideChatTab, getSideChat, setSideChatPanelOpen } from "./store";
import { newTab, type SideChatTab } from "./model";

/** Serah-terima tab antar jendela lewat localStorage (satu origin): id tab saja yang melewati IPC (L1.6), isinya tidak. */
const key = (tabId: string) => `works.sideChatWindow.${tabId}`;
const VALID_SIDE_CHAT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const poppedOutWorkspaceTabs = new Map<string, { groupId: string; tab: WorkspaceTab }>();
const recentlyRestoredWorkspaceIds = new Set<string>();

export type WindowHandoff = { conversationId: string; tab: SideChatTab };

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
    return data && typeof data.conversationId === "string" && data.tab && data.tab.id === tabId && Array.isArray(data.tab.messages) ? (data as WindowHandoff) : null;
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
  recentlyRestoredWorkspaceIds.clear();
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

  const hasLegacyTab = Boolean(getSideChat()?.tabs.some((candidate) => candidate.id === handoffId));
  const moved = hasLegacyTab ? detachSideChatTab(handoffId) : null;
  const handoff: WindowHandoff = moved ?? {
    conversationId: tab.conversationId || getSideChat()?.conversationId || "workspace",
    tab: {
      ...newTab(handoffId, null),
      title: tab.customTitle || tab.title || null,
    },
  };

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
  if (moved) attachSideChatTab(moved.tab);
  clearWindowHandoff(handoffId);
  return false;
}

/** Pulihkan tab `side-chat` yang dilepas dari workspace saat jendela OS ditutup atau dikembalikan. */
export function restorePoppedOutWorkspaceSideChat(handoffId: string): boolean {
  const saved = poppedOutWorkspaceTabs.get(handoffId);
  if (!saved) return false;

  poppedOutWorkspaceTabs.delete(handoffId);
  recentlyRestoredWorkspaceIds.add(handoffId);
  queueMicrotask(() => recentlyRestoredWorkspaceIds.delete(handoffId));

  const handoff = readWindowHandoff(handoffId);
  clearWindowHandoff(handoffId);

  const layout = getWorkspaceLayout();
  const targetGroupId = layout.groups[saved.groupId] ? saved.groupId : layout.activeGroupId;
  const restoredTitle =
    !saved.tab.customTitle && handoff?.tab.title?.trim()
      ? handoff.tab.title.trim()
      : saved.tab.title;

  openOrFocusWorkspaceTab(
    {
      ...saved.tab,
      id: saved.tab.id,
      title: restoredTitle,
      status: saved.tab.status === "unread" ? "idle" : saved.tab.status,
    },
    { groupId: targetGroupId, activate: true },
  );
  return true;
}

/** Jendela utama: buka tab aktif di jendela OS. Tab keluar dari panel hanya bila jendela benar-benar terbuka. */
export async function openActiveSideChatInWindow(): Promise<boolean> {
  const open = window.works?.desktop?.openSideChatWindow;
  const tabId = getSideChat()?.activeTabId;
  if (!open || !tabId) return false;
  const moved = detachSideChatTab(tabId);
  if (!moved) return false;
  writeWindowHandoff(tabId, moved);
  try {
    if (await open(tabId)) return true;
  } catch {
    /* jatuh ke pemulihan di bawah */
  }
  attachSideChatTab(moved.tab);
  clearWindowHandoff(tabId);
  return false;
}

/**
 * Jendela utama: tab side chat yang dibuka di jendela OS kembali ke panel, baik saat jendelanya ditutup maupun saat pengguna memilih
 * "kembali ke chat utama". Id tab datang dari proses utama (sudah divalidasi); isinya diambil dari serah-terima yang ditulis jendela OS.
 */
export function useSideChatWindowReturn(onForwardText?: (text: string) => void): void {
  useEffect(() => {
    const desktop = window.works?.desktop;
    if (!desktop) return;
    const back = (tabId: string) => {
      if (poppedOutWorkspaceTabs.has(tabId) || recentlyRestoredWorkspaceIds.has(tabId)) return;
      const handoff = readWindowHandoff(tabId);
      clearWindowHandoff(tabId);
      if (handoff && getSideChat()?.conversationId === handoff.conversationId) {
        attachSideChatTab({ ...handoff.tab, pending: false });
        return;
      }
      activateSideChatTab(tabId);
      setSideChatPanelOpen(true);
    };
    // "Send to main chat" membawa teks pesan: tab kembali ke panel, lalu teks masuk ke composer (tidak dikirim otomatis).
    const sentToMain = (tabId: string, text?: string) => {
      back(tabId);
      if (text) onForwardText?.(text);
    };
    const offs = [desktop.onSideChatWindowClosed?.((tabId) => back(tabId)), desktop.onSideChatSentToMain?.(sentToMain)];
    return () => offs.forEach((off) => off?.());
  }, [onForwardText]);
}
