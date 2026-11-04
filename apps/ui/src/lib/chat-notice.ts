import { useEffect, useState } from "react";

export type ChatNoticeKind = "offline" | "reconnecting" | "context";

/** Prioritas strip dock (N14b-33): hanya satu yang tampil. Offline > menyambung ulang > konteks hampir penuh. */
export function pickNotice({ offline, reconnecting, contextRatio }: { offline: boolean; reconnecting: boolean; contextRatio: number | null }): ChatNoticeKind | null {
  if (offline) return "offline";
  if (reconnecting) return "reconnecting";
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
