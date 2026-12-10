import { useEffect, useState } from "react";
import { CONTEXT_HIGH_RATIO } from "@/lib/context-usage";

export type ChatNoticeKind = "offline" | "reconnecting" | "budget" | "context";

/**
 * Prioritas strip dock (N14b-33, L6.2): hanya satu yang tampil. Saat giliran berjalan, putusnya stream hanya menjadi
 * "Reconnecting…" (baris aktivitas giliran); banner offline hanya untuk backend tak terjangkau di luar giliran.
 */
export function pickNotice({ offline, reconnecting, turnActive = false, budgetOver = false, contextRatio }: { offline: boolean; reconnecting: boolean; turnActive?: boolean; budgetOver?: boolean; contextRatio: number | null }): ChatNoticeKind | null {
  if (reconnecting) return "reconnecting";
  if (offline && !turnActive) return "offline";
  if (budgetOver) return "budget"; // 22.6-d: batas belanja bulanan tercapai; tetap satu strip (K1)
  if (contextRatio !== null && contextRatio >= CONTEXT_HIGH_RATIO) return "context";
  return null;
}

/** `true` selama peramban melaporkan tidak ada jaringan. */
export function useOffline(): boolean {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  useEffect(() => {
    const down = () => setOffline(true);
    const up = () => setOffline(false);
    window.addEventListener("offline", down);
    window.addEventListener("online", up);
    return () => {
      window.removeEventListener("offline", down);
      window.removeEventListener("online", up);
    };
  }, []);
  return offline;
}
