/**
 * Reasoning giliran (R4c, N14b-44): frame `reasoning` dari stream (live) dan kolom `reasoning*` dari riwayat (R4a)
 * dibaca ke satu bentuk. `offset` = karakter teks jawaban yang sudah terkirim saat berpikir dimulai.
 */
export type ReasoningState = {
  text: string;
  /** Total waktu berpikir (ms); `null` bila backend tidak melaporkan. */
  durationMs: number | null;
  /** Posisi sisip di teks jawaban; `null` = belum diketahui (diperlakukan 0). */
  offset: number | null;
  /** `true` setelah frame penutup (`final`) atau setelah giliran selesai. */
  done: boolean;
};

export type ReasoningFrame = { type: "reasoning"; text?: string; duration_ms?: number | null; text_offset?: number | null; final?: boolean };

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null);

/** Gabungkan satu frame ke keadaan sebelumnya; teks ditambahkan, durasi dan posisi memakai nilai terbaru yang valid. */
export function applyReasoningFrame(prev: ReasoningState | undefined, frame: ReasoningFrame, liveOffset: number): ReasoningState {
  const text = (prev?.text ?? "") + (typeof frame.text === "string" ? frame.text : "");
  return {
    text,
    durationMs: num(frame.duration_ms) ?? prev?.durationMs ?? null,
    offset: prev?.offset ?? num(frame.text_offset) ?? liveOffset,
    done: Boolean(frame.final) || Boolean(prev?.done),
  };
}

/** Baris riwayat -> keadaan; tanpa teks reasoning = tidak ada baris. */
export function parseReasoningRow(row: { reasoning?: unknown; reasoning_duration_ms?: unknown; reasoning_text_offset?: unknown }): ReasoningState | undefined {
  if (typeof row.reasoning !== "string" || row.reasoning.trim().length === 0) return undefined;
  return { text: row.reasoning, durationMs: num(row.reasoning_duration_ms), offset: num(row.reasoning_text_offset), done: true };
}

/** "Thought for 4s" memakai detik bulat, minimal 1; tanpa durasi hanya "Thought". */
export function thoughtSeconds(durationMs: number | null): number | null {
  return durationMs === null ? null : Math.max(1, Math.round(durationMs / 1000));
}
