import { describe, expect, it } from "vitest";
import { settingLines, type SettingChange } from "@/lib/setting-changes";

const messages = [
  { id: "u1", createdAt: Date.parse("2026-01-01T10:00:00Z") },
  { id: "a1", createdAt: Date.parse("2026-01-01T10:01:00Z") },
  { id: "u2", createdAt: Date.parse("2026-01-01T10:05:00Z") },
];
const change = (kind: "mode" | "model", value: string | null, time: string): SettingChange => ({ kind, value, at: `2026-01-01T${time}.000000+00:00` });
const base = [change("mode", "manual", "09:00:00"), change("model", null, "09:00:00")];

describe("settingLines", () => {
  it("menggabung perubahan di antara dua pesan menjadi satu baris berisi nilai akhir", () => {
    const lines = settingLines(messages, [...base, change("mode", "plan", "10:02:00"), change("mode", "auto", "10:03:00"), change("model", "m-1", "10:04:00")]);
    expect([...lines]).toEqual([["a1", "Mode changed to Auto · Model changed to m-1"]]);
  });

  it("tanpa baris bila nilai akhir sama, atau berubah sebelum pesan pertama", () => {
    const lines = settingLines(messages, [...base, change("mode", "plan", "09:30:00"), change("mode", "auto", "10:02:00"), change("mode", "plan", "10:03:00")]);
    expect(lines.size).toBe(0);
  });

  it("perubahan sesudah pesan terakhir tampil di bawahnya; model null tertulis Auto", () => {
    const lines = settingLines(messages, [...base, change("model", "m-1", "09:10:00"), change("model", null, "10:06:00")]);
    expect([...lines]).toEqual([["u2", "Model changed to Auto"]]);
  });
});
