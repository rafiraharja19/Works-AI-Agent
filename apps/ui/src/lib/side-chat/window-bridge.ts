import { useEffect } from "react";
import { activateSideChatTab, attachSideChatTab, detachSideChatTab, getSideChat, setSideChatPanelOpen } from "./store";
import type { SideChatTab } from "./model";

/** Serah-terima tab antar jendela lewat localStorage (satu origin): id tab saja yang melewati IPC (L1.6), isinya tidak. */
const key = (tabId: string) => `works.sideChatWindow.${tabId}`;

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

function clearWindowHandoff(tabId: string): void {
  try {
    localStorage.removeItem(key(tabId));
  } catch {
    /* abaikan */
  }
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
