/**
 * Catatan Explain (Phase 302/305): kartu penjelas di samping paragraf jawaban. Backend adalah otoritas isi; klien hanya
 * memvalidasi bentuk sebelum dipakai UI, sehingga data rusak tidak pernah merusak pesan.
 */

import { formatWhen } from "./format-when.ts";

export const EXPLAIN_KINDS = ["reason", "fun_fact", "code_breakdown", "context"] as const;
export type ExplainKind = (typeof EXPLAIN_KINDS)[number];

export type ExplainVersion = { kind: ExplainKind; title: string; body: string; createdAt: string | null };

export type ExplainNote = {
  id: string;
  /** Indeks blok tingkat-atas jawaban (urutan paragraf/kode/tabel), 0-based. */
  blockIndex: number;
  /** Awal teks blok (≤10 kata) untuk mencocokkan paragraf di DOM bila indeks bergeser. */
  anchorQuote: string;
  kind: ExplainKind;
  title: string;
  body: string;
  /** `auto` = pass kedua setelah jawaban; `selection` = dibuat pengguna dari teks terpilih (7.9b). */
  origin: "auto" | "selection";
  /** Teks yang dipilih pengguna (hanya `selection`); dipakai untuk menggaris-bawahi frasa. */
  quote?: string;
  /** Versi (maks 5, tertua dulu); `kind/title/body` di atas selalu cermin versi aktif `current`. */
  versions: ExplainVersion[];
  current: number;
  /** Bendera backend (30.8a): catatan dipin tetap terlihat sebagai marker di mode fallback. Opsional/false bila server belum mengirim. */
  pinned?: boolean;
};

export const MAX_EXPLAIN_NOTES = 20; // sama dengan explain_notes.MAX_TOTAL_NOTES
export const MAX_EXPLAIN_VERSIONS = 5;
const MAX_AUTO_NOTES = 6; // otomatis tetap maks 6 (explain_notes.MAX_NOTES); sisanya dari seleksi
const MAX_TITLE = 60;
const MAX_BODY = 800; // sama dengan explain_notes.MAX_BODY_CHARS (penanda **bold**/$rumus$ ikut dihitung)

function parseVersions(item: Record<string, unknown>, fallback: ExplainVersion): ExplainVersion[] {
  if (!Array.isArray(item.versions)) return [fallback];
  const versions: ExplainVersion[] = [];
  for (const entry of item.versions) {
    if (!entry || typeof entry !== "object") continue;
    const { kind, title, body, created_at: createdAt } = entry as Record<string, unknown>;
    if (typeof kind !== "string" || !(EXPLAIN_KINDS as readonly string[]).includes(kind)) continue;
    if (typeof title !== "string" || !title.trim() || title.length > MAX_TITLE) continue;
    if (typeof body !== "string" || !body.trim() || body.length > MAX_BODY) continue;
    versions.push({ kind: kind as ExplainKind, title: title.trim(), body: body.trim(), createdAt: typeof createdAt === "string" ? createdAt : null });
  }
  return versions.length > 0 ? versions.slice(-MAX_EXPLAIN_VERSIONS) : [fallback];
}

/** Waktu relatif singkat untuk baris meta popover ("just now", "2 min ago", "3 h ago", lalu tanggal). */
export function explainAge(createdAt: string | null, now = Date.now()): string {
  const time = createdAt ? Date.parse(createdAt) : NaN;
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.floor((now - time) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return formatWhen(time, { now });
}

/** Frame/baris DB (snake_case) -> catatan tervalidasi; entri tak valid dibuang, tidak pernah melempar. */
export function parseExplainNotes(raw: unknown): ExplainNote[] {
  if (!Array.isArray(raw)) return [];
  const seenBlocks = new Set<number>();
  let autoCount = 0;
  const notes: ExplainNote[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const { id, block_index: blockIndex, anchor_quote: anchorQuote, kind, title, body, origin, quote, current } = item;
    if (typeof id !== "string" || !id) continue;
    if (typeof blockIndex !== "number" || !Number.isInteger(blockIndex) || blockIndex < 0) continue;
    const fromSelection = origin === "selection";
    if (!fromSelection && (seenBlocks.has(blockIndex) || autoCount >= MAX_AUTO_NOTES)) continue;
    if (typeof anchorQuote !== "string" || !anchorQuote.trim()) continue;
    if (typeof kind !== "string" || !(EXPLAIN_KINDS as readonly string[]).includes(kind)) continue;
    if (typeof title !== "string" || !title.trim() || title.length > MAX_TITLE) continue;
    if (typeof body !== "string" || !body.trim() || body.length > MAX_BODY) continue;
    if (!fromSelection) {
      seenBlocks.add(blockIndex);
      autoCount += 1;
    }
    const trimmedBody = body.trim();
    const versions = parseVersions(item, { kind: kind as ExplainKind, title: title.trim(), body: trimmedBody, createdAt: null });
    const index = typeof current === "number" && Number.isInteger(current) && current >= 0 && current < versions.length ? current : versions.length - 1;
    const active = versions[index]!;
    notes.push({
      id,
      blockIndex,
      anchorQuote: anchorQuote.trim(),
      kind: active.kind,
      title: active.title,
      body: active.body,
      origin: fromSelection ? "selection" : "auto",
      ...(fromSelection && typeof quote === "string" && quote.trim() ? { quote: quote.trim() } : {}),
      versions,
      current: index,
      ...(item.pinned === true ? { pinned: true } : {}),
    });
    if (notes.length >= MAX_EXPLAIN_NOTES) break;
  }
  return notes.sort((a, b) => a.blockIndex - b.blockIndex);
}
