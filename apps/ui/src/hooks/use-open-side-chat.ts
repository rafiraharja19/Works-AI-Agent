import { useCallback } from "react";
import { requestOpenSideChat } from "@/lib/side-chat/store";

/** Dipakai action bar dan menu slash: false bila tidak ada percakapan tersimpan (baru/incognito) untuk dibahas. */
export function useOpenSideChat(conversationId: string | null, incognito: boolean) {
  return useCallback(
    (anchorMessageId: string) => {
      if (!conversationId || incognito) return false;
      requestOpenSideChat(conversationId, anchorMessageId);
      return true;
    },
    [conversationId, incognito],
  );
}
