import { useEffect } from "react";
import { activateSideChatTab, setSideChatPanelOpen } from "./store";

/**
 * Jendela utama: tab side chat yang dibuka di jendela OS kembali ke panel, baik saat jendelanya ditutup maupun saat pengguna memilih
 * "kembali ke chat utama". Id tab datang dari proses utama (sudah divalidasi); tab yang tidak ada diabaikan oleh `activateSideChatTab`.
 */
export function useSideChatWindowReturn(): void {
  useEffect(() => {
    const desktop = window.works?.desktop;
    if (!desktop) return;
    const back = (tabId: string) => {
      activateSideChatTab(tabId);
      setSideChatPanelOpen(true);
    };
    const offs = [desktop.onSideChatWindowClosed?.(back), desktop.onSideChatSentToMain?.(back)];
    return () => offs.forEach((off) => off?.());
  }, []);
}
