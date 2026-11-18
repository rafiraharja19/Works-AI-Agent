/**
 * Model aktivitas tool untuk stream agentic (14b.9a/9b, K12). Frame `tool_activity` dari backend membawa data (bukan teks tampil);
 * di sini data diubah menjadi daftar item stabil, digabung bila identik berurutan, dan diringkas jadi label grup.
 */
export type ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "browser" | "memory" | "preference" | "other" | "steer";
export type ToolStatus = "running" | "waiting_approval" | "ok" | "error" | "cancelled";

export type ToolActivityItem = {
  id: string;
  name: string;
  kind: ToolKind;
  summary: string;
  input_summary?: string;
  target?: string | null;
  server?: string;
  status: ToolStatus;
  duration_ms?: number | null;
  exit_code?: number | null;
  result_preview?: string | null;
  shell_output_id?: string | null;
  stats?: { lines_added: number; lines_removed: number } | null;
  error_code?: string | null;
  auto?: boolean;
  /** G4c: jawaban izin untuk panggilan ini (dicatat backend); tanpa nilai = tidak pernah diminta izin atau belum dijawab. */
  approval?: { decision: "allow_once" | "allow_chat" | "deny"; answered_at: number } | null;
  /** Karakter teks jawaban yang sudah terkirim saat item dimulai (R4a); tanpa nilai = riwayat lama. */
  text_offset?: number | null;
  /** 14c-2: keluaran yang sudah mengalir selama perintah berjalan; sementara, hilang saat hasil akhir (`result_preview`) tiba. */
  live_output?: string;
  /** 14c-5: langkah galat ini punya checkpoint di backend, jadi tombol Retry boleh tampil. */
  retryable?: boolean;
  /** 14c-5: berapa kali langkah ini dijalankan ulang lewat Retry; jawaban model di atasnya ditulis sebelum itu. */
  retried?: number;
  /** 14c-6: catatan pengguna (kind "steer") yang disisipkan di tengah giliran; `message_id` = baris pesan user bertanda steer. */
  text?: string;
  message_id?: string;
};

const KINDS = new Set<string>(["shell", "read", "edit", "write", "search", "fetch", "mcp", "browser", "memory", "preference", "other", "steer"]);
const STATUSES = new Set<string>(["running", "waiting_approval", "ok", "error", "cancelled"]);

/** Frame/baris tersimpan -> item; bentuk rusak ditolak (null) supaya muat ulang tidak pernah merusak pesan. */
export function parseToolActivity(value: unknown): ToolActivityItem | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.name !== "string" || typeof raw.summary !== "string") return null;
  if (typeof raw.kind !== "string" || !KINDS.has(raw.kind) || typeof raw.status !== "string" || !STATUSES.has(raw.status)) return null;
  const { type: _type, ...rest } = raw;
  return rest as unknown as ToolActivityItem;
}

export function parseToolActivityList(value: unknown): ToolActivityItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.map(parseToolActivity).filter((item): item is ToolActivityItem => item !== null);
  return items.length > 0 ? items : undefined;
}

/** Frame yang sama dikirim lagi saat hasil tiba: perbarui di tempat, urutan panggilan dipertahankan. */
export function upsertToolActivity(list: readonly ToolActivityItem[], item: ToolActivityItem, liveOffset?: number): ToolActivityItem[] {
  const index = list.findIndex((existing) => existing.id === item.id);
  if (index === -1) {
    // Live: bila backend tidak membawa posisi, rekam panjang teks yang sudah diterima saat frame tiba.
    const positioned = typeof item.text_offset !== "number" && liveOffset !== undefined ? { ...item, text_offset: liveOffset } : item;
    return [...list, positioned];
  }
  const next = [...list];
  const { live_output: live, ...previous } = list[index]!;
  next[index] = { ...previous, ...(item.status === "running" && live !== undefined ? { live_output: live } : {}), ...item };
  return next;
}

/** Batas keluaran langsung di klien: bagian ujung yang tersisa (sama dengan batas total backend). */
export const MAX_LIVE_OUTPUT_CHARS = 64 * 1024;

/** 14c-2: frame `tool_output` menambah teks ke `live_output` panggilan yang masih berjalan; id tak dikenal atau sudah selesai diabaikan. */
export function appendToolOutput(list: readonly ToolActivityItem[], id: string, text: string): ToolActivityItem[] {
  const index = list.findIndex((existing) => existing.id === id);
  const target = list[index];
  if (!target || target.status !== "running" || !text) return list as ToolActivityItem[];
  const next = [...list];
  next[index] = { ...target, live_output: `${target.live_output ?? ""}${text}`.slice(-MAX_LIVE_OUTPUT_CHARS) };
  return next;
}

/** Item yang masih berjalan saat stream dihentikan menjadi `cancelled` (9g, sementara). */
export function cancelRunning(list: readonly ToolActivityItem[]): ToolActivityItem[] {
  return list.map((item) => (item.status === "running" || item.status === "waiting_approval" ? { ...item, status: "cancelled" as const } : item));
}

export type GroupStatus = "running" | "waiting" | "done";

export type GroupSummary = {
  status: GroupStatus;
  failed: number;
  /** Dihentikan pengguna (9g): grup dan baris tetap terbuka supaya catatan "Stopped" terbaca. */
  cancelled: number;
  total: number;
  durationMs: number;
  /** Tambah/hapus baris per jenis, untuk label lampau ("Edited 2 files +4 −1"). */
  counts: Partial<Record<ToolKind, number>>;
  added: number;
  removed: number;
};

export function summarizeGroup(items: readonly ToolActivityItem[]): GroupSummary {
  const counts: Partial<Record<ToolKind, number>> = {};
  let failed = 0;
  let cancelled = 0;
  let added = 0;
  let removed = 0;
  let durationMs = 0;
  let running = false;
  let waiting = false;
  for (const item of items) {
    counts[item.kind] = (counts[item.kind] ?? 0) + 1;
    if (item.status === "error") failed += 1;
    if (item.status === "cancelled") cancelled += 1;
    if (item.status === "running") running = true;
    if (item.status === "waiting_approval") waiting = true;
    durationMs += item.duration_ms ?? 0;
    added += item.stats?.lines_added ?? 0;
    removed += item.stats?.lines_removed ?? 0;
  }
  return { status: running ? "running" : waiting ? "waiting" : "done", failed, cancelled, total: items.length, durationMs, counts, added, removed };
}

/** Baris identik berurutan (jenis, ringkasan, target, status akhir sama) digabung menjadi satu dengan pengali "(×N)"; durasinya dijumlahkan. */
export function collapseRepeats(items: readonly ToolActivityItem[]): Array<{ item: ToolActivityItem; repeat: number; durationMs: number }> {
  const rows: Array<{ item: ToolActivityItem; repeat: number; durationMs: number }> = [];
  for (const item of items) {
    const last = rows.at(-1);
    if (last && last.item.kind === item.kind && last.item.summary === item.summary && last.item.target === item.target && last.item.status === item.status && item.status !== "error") {
      last.repeat += 1;
      last.durationMs += item.duration_ms ?? 0;
    } else rows.push({ item, repeat: 1, durationMs: item.duration_ms ?? 0 });
  }
  return rows;
}

/** Durasi tampil hanya bila ≥ 1 detik ("1.2s", "1m 12s"). */
export function formatToolDuration(ms: number): string | null {
  if (!Number.isFinite(ms) || ms < 1000) return null;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
}

/** Durasi per baris/kartu dan label grup (mockup G4a): sub-detik tampil sebagai "0.9s" (minimal 0.1s); 0 atau tidak ada = disembunyikan. */
export function formatStepDuration(ms: number): string | null {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return ms < 1000 ? `${Math.max(0.1, Math.round(ms / 100) / 10).toFixed(1)}s` : formatToolDuration(ms);
}

/** Jumlah hasil pencarian web: dari JSON `results`, atau baris tak kosong pada pratinjau teks. 0 = tidak diketahui. */
export function resultCount(item: ToolActivityItem): number {
  const text = item.result_preview?.trim();
  if (!text || item.status !== "ok") return 0;
  try {
    const parsed = JSON.parse(text) as { results?: unknown };
    if (Array.isArray(parsed.results)) return parsed.results.length;
  } catch {
    // pratinjau teks biasa: hitung barisnya di bawah
  }
  return text.split("\n").filter((line) => line.trim()).length;
}

/** Item selesai OK menutup sendiri ±600 ms kemudian; yang berjalan, menunggu, error, atau dihentikan tetap terbuka. */
export const AUTO_CLOSE_MS = 600;
export const keepsOpen = (item: ToolActivityItem) => item.status === "running" || item.status === "waiting_approval" || item.status === "error" || item.status === "cancelled";

/** Jumlah memori yang dipanggil `memory_search` (9f): dari hasil tersimpan; preview terpotong dihitung dari entri yang terlihat. 0 = tidak ada. */
export function recalledCount(item: ToolActivityItem): number {
  if (item.name !== "memory_search" || item.status !== "ok" || !item.result_preview) return 0;
  try {
    const parsed = JSON.parse(item.result_preview) as { memories?: unknown };
    return Array.isArray(parsed.memories) ? parsed.memories.length : 0;
  } catch {
    return (item.result_preview.match(/"content"\s*:/g) ?? []).length;
  }
}

export type ActivityBlock = { offset: number; items: ToolActivityItem[] };

/**
 * Memecah item menjadi grup menurut posisi sisip teks (N14b-80): item berurutan dengan posisi sama = satu grup.
 * Tanpa satu pun posisi (riwayat lama) = satu grup di atas teks. Item tanpa posisi mewarisi posisi item sebelumnya (atau 0).
 */
export function splitByTextOffset(items: readonly ToolActivityItem[]): ActivityBlock[] {
  if (!items.some((item) => typeof item.text_offset === "number")) return items.length > 0 ? [{ offset: 0, items: [...items] }] : [];
  const blocks: ActivityBlock[] = [];
  let offset = 0;
  for (const item of items) {
    if (typeof item.text_offset === "number") offset = Math.max(offset, item.text_offset);
    const last = blocks.at(-1);
    // 14c-6: catatan steer berdiri sendiri dan memutus grup, supaya urutan "tool, catatan, tool" tetap terbaca.
    if (item.kind === "steer" || last?.items[0]?.kind === "steer") blocks.push({ offset, items: [item] });
    else if (last && last.offset === offset) last.items.push(item);
    else blocks.push({ offset, items: [item] });
  }
  return blocks;
}
