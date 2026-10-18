import { useCallback, useEffect, useRef } from "react";
import { appSupabase as supabase } from "@/lib/db/app-supabase";
import { useOptionalAuth } from "@/lib/auth-context";
import { useChatStore } from "@/lib/chat-store";

/**
 * P2-2 (program gaya): pencatatan penggunaan visual untuk mengukur kegunaan diagram, tabel, widget, dan blok ASCII.
 *
 * Privasi: hanya kode peristiwa dan jenis visual, tanpa isi pesan atau teks bebas. Tidak mencatat saat mode incognito,
 * saat belum masuk, atau di halaman /dev. Semua kegagalan diabaikan: pencatatan tidak boleh mengganggu chat.
 */
export type VisualEvent = "view" | "expand" | "download_png" | "copy" | "render_error" | "repair";

/** `detail` hanya boleh berasal dari daftar kode tetap ini (tidak pernah teks bebas atau pesan galat mentah). */
export const VISUAL_DETAIL_CODES = ["mermaid_syntax", "render", "boundary", "fullscreen"] as const;
export type VisualDetail = (typeof VISUAL_DETAIL_CODES)[number];

const MAX_EVENTS_PER_SESSION = 100;
const TYPE_PATTERN = /^[a-z0-9_-]{1,40}$/;

const seen = new Set<string>();
let sent = 0;

/** Hanya untuk tes dan fixture: kosongkan dedupe dan penghitung sesi. */
export function __resetVisualEventsForTests() {
  seen.clear();
  sent = 0;
}

function cleanType(value: string): string | null {
  const lowered = value.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 40);
  return TYPE_PATTERN.test(lowered) && /[a-z0-9]/.test(lowered) ? lowered : null;
}

function cleanDetail(value: string | undefined): VisualDetail | null {
  return (VISUAL_DETAIL_CODES as readonly string[]).includes(value ?? "") ? (value as VisualDetail) : null;
}

export type VisualEventRow = {
  visual_type: string;
  event: VisualEvent;
  message_id: string | null;
  detail: VisualDetail | null;
};

/** Sanitasi: jenis dan detail dibatasi pola yang sama dengan CHECK di database; id pesan dipotong 64 karakter. */
export function buildVisualEventRow(
  visualType: string,
  event: VisualEvent,
  messageId?: string,
  detail?: string,
): VisualEventRow | null {
  const type = cleanType(visualType);
  if (!type) return null;
  return { visual_type: type, event, message_id: messageId ? messageId.slice(0, 64) : null, detail: cleanDetail(detail) };
}

/** Syarat mencatat: sudah masuk, bukan incognito, bukan halaman /dev, dan belum melewati batas sesi. */
export function shouldRecord(state: {
  userId: string | null;
  incognito: boolean;
  sent: number;
  pathname: string;
}): boolean {
  if (!state.userId || state.incognito || state.sent >= MAX_EVENTS_PER_SESSION) return false;
  return !state.pathname.startsWith("/dev");
}

/**
 * `view` dan `render_error` dicatat sekali per (pesan, jenis, kunci); peristiwa interaksi dicatat setiap kali.
 * `key` membedakan beberapa visual sejenis dalam satu pesan (mis. indeks artifact atau awal kode).
 */
export function useVisualEvents(messageId?: string) {
  const userId = useOptionalAuth()?.user?.id ?? null;
  const { incognito } = useChatStore();
  const identity = useRef({ userId, incognito });
  identity.current = { userId, incognito };

  const track = useCallback(
    (visualType: string, event: VisualEvent, options?: { detail?: VisualDetail; key?: string }) => {
      try {
        const current = identity.current;
        const pathname = typeof window !== "undefined" ? window.location.pathname : "";
        if (!shouldRecord({ userId: current.userId, incognito: current.incognito, sent, pathname })) return;
        const row = buildVisualEventRow(visualType, event, messageId, options?.detail);
        if (!row) return;
        if (event === "view" || event === "render_error") {
          const key = `${messageId ?? "-"}|${row.visual_type}|${event}|${options?.key ?? ""}`;
          if (seen.has(key)) return;
          seen.add(key);
        }
        sent += 1;
        void supabase
          .from("visual_events")
          .insert(row)
          .then(({ error }) => {
            if (error) console.debug("[visual_events]", error.message);
          });
      } catch (error) {
        console.debug("[visual_events]", error);
      }
    },
    [messageId],
  );

  return track;
}

/** Catat `view` satu kali saat komponen visual tampil. */
export function useTrackVisualView(
  track: ReturnType<typeof useVisualEvents>,
  visualType: string,
  key?: string,
  enabled = true,
) {
  useEffect(() => {
    if (enabled) track(visualType, "view", { key });
  }, [track, visualType, key, enabled]);
}
