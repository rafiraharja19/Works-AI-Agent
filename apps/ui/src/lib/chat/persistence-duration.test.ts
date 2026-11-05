import { describe, expect, it } from "vitest";
import { mapRow } from "@/lib/chat/persistence";

const base = { id: "m", role: "assistant", content: "x", created_at: "2026-11-05T00:00:00Z" } as never;

describe("durasi giliran dari riwayat (N14b-93)", () => {
  it("memakai duration_ms backend; tanpa angka → tidak ada durasi", () => {
    expect(mapRow({ ...(base as object), duration_ms: 4200 } as never).durationMs).toBe(4200);
    expect(mapRow({ ...(base as object), duration_ms: null } as never).durationMs).toBeUndefined();
    expect(mapRow(base).durationMs).toBeUndefined();
  });
});
