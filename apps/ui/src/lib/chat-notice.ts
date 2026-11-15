import { useEffect, useState } from "react";

export type ChatNoticeKind = "offline" | "reconnecting" | "context";

/**
 * Prioritas strip dock (N14b-33, L6.2): hanya satu yang tampil. Saat giliran berjalan, putusnya stream hanya menjadi
 * "Reconnecting…" (baris aktivitas giliran); banner offline hanya untuk backend tak terjangkau di luar giliran.
 */
export function pickNotice({ offline, reconnecting, turnActive = false, contextRatio }: { offline: boolean; reconnecting: boolean; turnActive?: boolean; contextRatio: number | null }): ChatNoticeKind | null {
  if (reconnecting) return "reconnecting";
  if (offline && !turnActive) return "offline";
  if (contextRatio !== null && contextRatio >= 0.85) return "context";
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
