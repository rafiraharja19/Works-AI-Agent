import { apiJson } from "@/lib/api";

/** `GET /api/conversations/{id}/context` (14b.B3a): perkiraan token konteks jalur aktif, batas model (`null` bila tidak dikenal), dan modelnya. */
export type ContextSource = "messages" | "system_prompt" | "mcp_tools" | "skills" | "memory" | "system_tools" | "attachments";
export type LimitSource = "capability" | "registry" | "provider" | "estimate" | "unknown";
export type ContextBreakdownRow = { source: ContextSource; tokens: number; count: number | null };
/** Rincian (31.1, PR #921) opsional: respons lama tanpa `breakdown` tetap dibaca (kartu jatuh ke ringkasan lama). */
export type ContextUsage = {
  used_tokens: number;
  limit_tokens: number | null;
  /** Asal `limit_tokens` (31.9i): kapabilitas model, tabel registry, Ollama lokal (`num_ctx`), perkiraan (maksimum arsitektur), atau tidak diketahui. */
  limit_source?: LimitSource | null;
  model: string | null;
  breakdown?: ContextBreakdownRow[] | null;
  breakdown_basis?: "baseline" | "messages_only" | null;
  autocompact_buffer_tokens?: number | null;
  free_tokens?: number | null;
  tokens_until_autocompact?: number | null;
};

/** Urutan tetap kontrak data; nama Inggris (keputusan 1 mockup 31.2a). */
export const CONTEXT_CATEGORIES: ReadonlyArray<{ source: ContextSource; name: string }> = [
  { source: "messages", name: "Messages" },
  { source: "system_prompt", name: "System prompt" },
  { source: "mcp_tools", name: "MCP tools" },
  { source: "skills", name: "Skills" },
  { source: "memory", name: "Memory files" },
  { source: "system_tools", name: "System tools" },
  { source: "attachments", name: "Attachments" },
];

export type ContextRow = { source: ContextSource; name: string; tokens: number; count: number };

/** Baris yang tampil: tokens 0 disembunyikan; Messages selalu tampil. Attachments hanya bila tokens > 0 (sama dengan aturan umum). */
export function visibleRows(breakdown: ContextBreakdownRow[]): ContextRow[] {
  return CONTEXT_CATEGORIES.flatMap(({ source, name }) => {
    const row = breakdown.find((item) => item.source === source);
    const tokens = row?.tokens ?? 0;
    return tokens > 0 || source === "messages" ? [{ source, name, tokens, count: row?.count ?? 0 }] : [];
  });
}

/** Ambang peringatan Context, satu sumber (31.9i, S2): header kartu, status kartu, dan strip chat memakai angka yang sama. */
export const CONTEXT_WARN_RATIO = 0.6;
export const CONTEXT_HIGH_RATIO = 0.85;

export type ContextView = {
  rows: ContextRow[];
  /** Lebar total bar = max(limit, used) agar segmen tidak meluap. */
  total: number;
  buffer: number;
  free: number;
  /** Sisa sebelum batas konteks model; negatif bila sudah lewat. */
  room: number;
  /** Pemakaian melewati batas konteks model. */
  over: boolean;
  /** Pemakaian di ambang `CONTEXT_HIGH_RATIO` atau lebih, belum melewati batas. */
  low: boolean;
};

/** Turunan tampilan dari respons; `null` bila tanpa limit atau tanpa rincian (respons lama). */
export function contextView(usage: ContextUsage): ContextView | null {
  if (!usage.breakdown || !usage.limit_tokens) return null;
  const limit = usage.limit_tokens;
  const used = usage.used_tokens;
  const bufferRaw = usage.autocompact_buffer_tokens ?? 0;
  const over = used > limit;
  return {
    rows: visibleRows(usage.breakdown),
    total: Math.max(limit, used),
    buffer: Math.min(bufferRaw, Math.max(0, limit - used)),
    free: Math.max(0, limit - bufferRaw - used),
    room: limit - used,
    over,
    low: !over && used / limit >= CONTEXT_HIGH_RATIO,
  };
}

/** Gaya mockup 31.2a: 79600 -> "79,600", 21600 -> "21.6K", 1.2e6 -> "1.2M". */
export function formatK(count: number): string {
  if (count >= 1e6) return `${(count / 1e6).toFixed(1)}M`;
  if (count >= 1e4) return `${(count / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
  return count.toLocaleString("en-US");
}

/** Satu-satunya pemformat persen kartu: 1 desimal untuk baris, `digits` 0 untuk judul; judul dibatasi 999%. */
export const percentOf = (tokens: number, limit: number, digits = 1): string => `${Math.min(999, (tokens / limit) * 100).toFixed(digits)}%`;

/** Label ringkas asal batas (31.9i); `null` untuk sumber yang tidak perlu label (angka resmi model). */
export function limitSourceLabel(source: LimitSource | null | undefined): string | null {
  if (source === "provider") return "Set by Ollama";
  if (source === "estimate") return "Estimated limit";
  return null;
}

export const contextApi = {
  get: (conversationId: string) => apiJson<ContextUsage>(`/api/conversations/${encodeURIComponent(conversationId)}/context`),
};

export type ContextLevel = "ok" | "warn" | "high";

/** Ambang warna bar Context (R-A5): di bawah `CONTEXT_WARN_RATIO` aman, sampai `CONTEXT_HIGH_RATIO` waspada, lalu hampir penuh. */
export function contextLevel(ratio: number): ContextLevel {
  if (ratio >= CONTEXT_HIGH_RATIO) return "high";
  if (ratio >= CONTEXT_WARN_RATIO) return "warn";
  return "ok";
}

/** 950 -> "950", 12340 -> "12.3k", 128000 -> "128k", 1048576 -> "1.0M". */
export function formatTokens(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_048_576).toFixed(1)}M`;
  if (count >= 100_000) return `${Math.round(count / 1000)}k`;
  if (count >= 1000) return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(count);
}
