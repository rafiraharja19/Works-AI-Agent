import { useCallback } from "react";
import { openSideChatTab, requestOpenSideChat } from "@/lib/side-chat/store";

/**
 * Dipakai menu ⋯, Ctrl+; dan /btw. `open` membuka panel (atau membuat tab pertama); `openNew` selalu membuat tab baru (tombol +).
 * Keduanya false bila tidak ada percakapan tersimpan (baru/incognito) atau sudah mencapai batas tab.
 */
export function useOpenSideChat(conversationId: string | null, incognito: boolean) {
  const open = useCallback(
    (anchorMessageId: string) => {
      if (!conversationId || incognito) return false;
      return requestOpenSideChat(conversationId, anchorMessageId) !== null;
    },
    [conversationId, incognito],
  );
  const openNew = useCallback(
    (anchorMessageId: string) => {
      if (!conversationId || incognito) return false;
      return openSideChatTab(conversationId, anchorMessageId) !== null;
    },
    [conversationId, incognito],
  );
  return { open, openNew };
}
