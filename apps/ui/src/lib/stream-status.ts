/**
 * Status siklus jawaban bot (Phase 11). Hanya event final tervalidasi yang boleh menampilkan "selesai";
 * putus/batal/gagal harus dapat dibedakan secara visual dan semantik dari final.
 */
import { isValidSegment, type ResponseSegment } from "@/lib/chat-segments";

export type StreamStatus =
  | "generating" // permintaan berjalan, belum ada isi
  | "partial" // isi sebagian sedang/telah diterima
  | "awaiting_input" // jeda menunggu jawaban pengguna (ask_user_question)
  | "interrupted" // stream berakhir tanpa event final (koneksi putus)
  | "cancelled" // dibatalkan pengguna
  | "failed" // error dari server/klien
  | "final"; // event final tervalidasi

/** Status yang membutuhkan tindakan/penjelasan (bukan selesai dan bukan sedang berjalan). */
export const TERMINAL_NON_FINAL: ReadonlySet<StreamStatus> = new Set(["interrupted", "cancelled", "failed"]);

export type ResponseVersion = {
  version: number;
  status: StreamStatus;
  text: string;
  segments?: ResponseSegment[];
  artifacts?: Record<string, unknown>[] | null;
  errorMessage?: string;
  createdAt: number;
};

export const MAX_KEPT_VERSIONS = 5;

/**
 * Validasi frame final: harus berisi jawaban (teks atau artifact). Untuk protokol v2 semua segmen wajib valid dan
 * berstatus complete/fallback; selain itu frame dianggap tidak final (jangan tampilkan selesai).
 */
export function isValidFinalFrame(frame: {
  message?: unknown;
  segments?: unknown;
  artifacts?: unknown;
  protocol_version?: number;
}): boolean {
  const hasText = typeof frame.message === "string" && frame.message.trim().length > 0;
  const hasArtifacts = Array.isArray(frame.artifacts) && frame.artifacts.length > 0;
  if ((frame.protocol_version ?? 1) >= 2) {
    const segments = frame.segments;
    if (!Array.isArray(segments) || segments.length === 0) return false;
    return segments.every((s) => isValidSegment(s) && (s.status === "complete" || s.status === "fallback"));
  }
  return hasText || hasArtifacts || typeof frame.message === "string";
}

/** Pesan lama (sebelum Phase 11) tidak punya status: dianggap final bila tidak sedang streaming. */
export function isFinalMessage(message: { streaming?: boolean; streamStatus?: StreamStatus }): boolean {
  if (message.streaming) return false;
  return message.streamStatus === undefined || message.streamStatus === "final";
}

/** Status yang memerlukan perhatian pengguna (tidak berjalan dan bukan final). */
export function statusNeedsAttention(status: StreamStatus | undefined): boolean {
  return status === "interrupted" || status === "cancelled" || status === "failed" || status === "awaiting_input";
}

export function snapshotVersion(
  message: {
    text: string;
    segments?: ResponseSegment[];
    artifacts?: Record<string, unknown>[] | null;
    streamStatus?: StreamStatus;
    errorMessage?: string;
    createdAt: number;
    versionNumber?: number;
  },
): ResponseVersion {
  return {
    version: message.versionNumber ?? 1,
    status: message.streamStatus ?? "final",
    text: message.text,
    segments: message.segments,
    artifacts: message.artifacts,
    errorMessage: message.errorMessage,
    createdAt: message.createdAt,
  };
}
