import { describe, expect, it } from "vitest";
import { applyReasoningFrame, parseReasoningRow, thoughtSeconds } from "@/lib/activity/reasoning";

describe("reasoning (R4c)", () => {
  it("frame live: teks menumpuk, posisi pertama menang, frame final menutup dengan durasi akhir", () => {
    let state = applyReasoningFrame(undefined, { type: "reasoning", text: "Menimbang", duration_ms: 0, text_offset: 12 }, 99);
    state = applyReasoningFrame(state, { type: "reasoning", text: " lagi.", duration_ms: 1200, text_offset: 30 }, 99);
    expect(state).toEqual({ text: "Menimbang lagi.", durationMs: 1200, offset: 12, done: false });
    state = applyReasoningFrame(state, { type: "reasoning", text: "", duration_ms: 3500, final: true }, 99);
    expect(state).toEqual({ text: "Menimbang lagi.", durationMs: 3500, offset: 12, done: true });
  });

  it("tanpa text_offset dari backend: pakai panjang teks yang sudah diterima", () => {
    expect(applyReasoningFrame(undefined, { type: "reasoning", text: "x" }, 7).offset).toBe(7);
  });

  it("riwayat: membaca reasoning, durasi, dan posisi dari baris; kosong = tidak ada", () => {
    expect(parseReasoningRow({ reasoning: "Pikir.", reasoning_duration_ms: 4000, reasoning_text_offset: 5 })).toEqual({ text: "Pikir.", durationMs: 4000, offset: 5, done: true });
    expect(parseReasoningRow({ reasoning: "Pikir." })).toMatchObject({ durationMs: null, offset: null });
    expect(parseReasoningRow({ reasoning: "  " })).toBeUndefined();
    expect(parseReasoningRow({})).toBeUndefined();
  });

  it("detik dibulatkan, minimal 1", () => {
    expect(thoughtSeconds(4000)).toBe(4);
    expect(thoughtSeconds(200)).toBe(1);
    expect(thoughtSeconds(null)).toBeNull();
  });
});
