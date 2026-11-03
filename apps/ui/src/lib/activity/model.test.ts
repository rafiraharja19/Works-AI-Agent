import { describe, expect, it } from "vitest";
import { translate as t } from "@/lib/i18n";
import { groupLabel } from "@/lib/activity/label";
import { cancelRunning, collapseRepeats, formatToolDuration, keepsOpen, parseToolActivity, parseToolActivityList, summarizeGroup, upsertToolActivity, type ToolActivityItem } from "@/lib/activity/model";

const item = (id: string, over: Partial<ToolActivityItem> = {}): ToolActivityItem => ({ id, name: "run_shell", kind: "shell", summary: `Run command ${id}`, status: "ok", ...over });

describe("parseToolActivity", () => {
  it("menerima frame valid tanpa field `type` dan menolak bentuk rusak", () => {
    const parsed = parseToolActivity({ type: "tool_activity", id: "1", name: "read_file", kind: "read", summary: "Read a.txt", status: "ok" });
    expect(parsed).toEqual({ id: "1", name: "read_file", kind: "read", summary: "Read a.txt", status: "ok" });
    expect(parseToolActivity({ id: "1", name: "x", kind: "bogus", summary: "s", status: "ok" })).toBeNull();
    expect(parseToolActivity({ id: "1", name: "x", kind: "read", summary: "s", status: "weird" })).toBeNull();
    expect(parseToolActivity(null)).toBeNull();
  });

  it("daftar tersimpan: entri rusak dibuang, kosong menjadi undefined", () => {
    expect(parseToolActivityList([item("a"), { nonsense: true }])).toHaveLength(1);
    expect(parseToolActivityList([{ nonsense: true }])).toBeUndefined();
    expect(parseToolActivityList("x")).toBeUndefined();
  });
});

describe("upsertToolActivity", () => {
  it("frame dengan id sama memperbarui di tempat dan mempertahankan urutan panggilan", () => {
    const first = [item("a", { status: "running" }), item("b", { status: "running" })];
    const next = upsertToolActivity(first, item("a", { status: "ok", duration_ms: 1500 }));
    expect(next.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(next[0]).toMatchObject({ status: "ok", duration_ms: 1500 });
    expect(upsertToolActivity(next, item("c")).map((entry) => entry.id)).toEqual(["a", "b", "c"]);
  });
});

describe("summarizeGroup dan groupLabel (K12)", () => {
  it("ada yang berjalan = berjalan; label progresif menyebut jenis yang berjalan", () => {
    const items = [item("a"), item("b", { kind: "read", status: "running" })];
    const summary = summarizeGroup(items);
    expect(summary.status).toBe("running");
    expect(groupLabel(items, summary, t)).toBe("Reading files…");
  });

  it("selesai = kalimat lampau per jenis, edit memuat +N −N, galat menambah '· N failed'", () => {
    const items = [
      item("a"),
      item("b"),
      item("c", { name: "edit", kind: "edit", status: "ok", stats: { lines_added: 4, lines_removed: 1 } }),
      item("d", { name: "edit", kind: "edit", status: "error", error_code: "E_X" }),
    ];
    const summary = summarizeGroup(items);
    expect(summary).toMatchObject({ status: "done", failed: 1, added: 4, removed: 1 });
    expect(groupLabel(items, summary, t)).toBe("Ran 2 commands, Edited 2 files +4 −1 · 1 failed");
    expect(groupLabel([item("x")], summarizeGroup([item("x")]), t)).toBe("Ran a command");
  });

  it("menunggu persetujuan tampil sebagai menunggu", () => {
    const items = [item("a", { status: "waiting_approval" })];
    expect(summarizeGroup(items).status).toBe("waiting");
    expect(groupLabel(items, summarizeGroup(items), t)).toBe("Waiting for your approval…");
  });
});

describe("collapseRepeats", () => {
  it("baris identik berurutan digabung (×N) tetapi error tidak pernah digabung", () => {
    const same = (id: string) => item(id, { kind: "read", summary: "Read a.txt", target: "a.txt" });
    expect(collapseRepeats([same("1"), same("2"), same("3")])).toEqual([{ item: same("1"), repeat: 3 }]);
    const failing = (id: string) => item(id, { summary: "boom", status: "error" });
    expect(collapseRepeats([failing("1"), failing("2")])).toHaveLength(2);
    expect(collapseRepeats([same("1"), item("x"), same("2")])).toHaveLength(3);
  });
});

describe("durasi, buka/tutup, dan stop", () => {
  it("durasi tampil hanya bila ≥ 1 detik", () => {
    expect(formatToolDuration(999)).toBeNull();
    expect(formatToolDuration(1200)).toBe("1.2s");
    expect(formatToolDuration(12_400)).toBe("12s");
    expect(formatToolDuration(72_000)).toBe("1m 12s");
  });

  it("berjalan, menunggu, error, dan dihentikan tetap terbuka; ok boleh menutup", () => {
    expect(keepsOpen(item("a", { status: "cancelled" }))).toBe(true);
    expect(keepsOpen(item("a", { status: "running" }))).toBe(true);
    expect(keepsOpen(item("a", { status: "waiting_approval" }))).toBe(true);
    expect(keepsOpen(item("a", { status: "error" }))).toBe(true);
    expect(keepsOpen(item("a", { status: "ok" }))).toBe(false);
  });

  it("Stop mengubah item yang berjalan menjadi cancelled (9g)", () => {
    const next = cancelRunning([item("a", { status: "running" }), item("b", { status: "ok" })]);
    expect(next.map((entry) => entry.status)).toEqual(["cancelled", "ok"]);
  });
});
