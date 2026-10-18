/**
 * Catatan Explain (Phase 302/305): kartu penjelas di samping paragraf jawaban. Backend adalah otoritas isi; klien hanya
 * memvalidasi bentuk sebelum dipakai UI, sehingga data rusak tidak pernah merusak pesan.
 */

export const EXPLAIN_KINDS = ["reason", "fun_fact", "code_breakdown", "context"] as const;
export type ExplainKind = (typeof EXPLAIN_KINDS)[number];

export type ExplainNote = {
  id: string;
  /** Indeks blok tingkat-atas jawaban (urutan paragraf/kode/tabel), 0-based. */
  blockIndex: number;
  /** Awal teks blok (≤10 kata) untuk mencocokkan paragraf di DOM bila indeks bergeser. */
  anchorQuote: string;
  kind: ExplainKind;
  title: string;
  body: string;
};

const MAX_NOTES = 6;
const MAX_TITLE = 60;
const MAX_BODY = 800; // sama dengan explain_notes.MAX_BODY_CHARS (penanda **bold**/$rumus$ ikut dihitung)

/** Frame/baris DB (snake_case) -> catatan tervalidasi; entri tak valid dibuang, tidak pernah melempar. */
export function parseExplainNotes(raw: unknown): ExplainNote[] {
  if (!Array.isArray(raw)) return [];
  const seenBlocks = new Set<number>();
  const notes: ExplainNote[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const { id, block_index: blockIndex, anchor_quote: anchorQuote, kind, title, body } = item;
    if (typeof id !== "string" || !id) continue;
    if (typeof blockIndex !== "number" || !Number.isInteger(blockIndex) || blockIndex < 0) continue;
    if (seenBlocks.has(blockIndex)) continue;
    if (typeof anchorQuote !== "string" || !anchorQuote.trim()) continue;
    if (typeof kind !== "string" || !(EXPLAIN_KINDS as readonly string[]).includes(kind)) continue;
    if (typeof title !== "string" || !title.trim() || title.length > MAX_TITLE) continue;
    if (typeof body !== "string" || !body.trim() || body.length > MAX_BODY) continue;
    seenBlocks.add(blockIndex);
    notes.push({
      id,
      blockIndex,
      anchorQuote: anchorQuote.trim(),
      kind: kind as ExplainKind,
      title: title.trim(),
      body: body.trim(),
    });
    if (notes.length >= MAX_NOTES) break;
  }
  return notes.sort((a, b) => a.blockIndex - b.blockIndex);
}
