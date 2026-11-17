import { describe, expect, it } from "vitest";
import { groupLabel, groupLabelParts } from "@/lib/activity/label";
import { appendToolOutput, MAX_LIVE_OUTPUT_CHARS, cancelRunning, collapseRepeats, formatStepDuration, formatToolDuration, keepsOpen, resultCount, parseToolActivity, parseToolActivityList, summarizeGroup, upsertToolActivity, type ToolActivityItem } from "@/lib/activity/model";

const item = (id: string, over: Partial<ToolActivityItem> = {}): ToolActivityItem => ({ id, name: "run_shell", kind: "shell", summary: `Run command ${id}`, status: "ok", ...over });

const NL = String.fromCharCode(10);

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
    expect(groupLabel(items, summary)).toBe("Reading files…");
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
    expect(groupLabel(items, summary)).toBe("Ran 2 commands, Edited 2 files +4 −1 · 1 failed");
    expect(groupLabel([item("x")], summarizeGroup([item("x")]))).toBe("Ran 1 command");
  });

  it("menunggu persetujuan tampil sebagai menunggu", () => {
    const items = [item("a", { status: "waiting_approval" })];
    expect(summarizeGroup(items).status).toBe("waiting");
    expect(groupLabel(items, summarizeGroup(items))).toBe("Waiting for your approval…");
  });
});

describe("collapseRepeats", () => {
  it("baris identik berurutan digabung (×N) tetapi error tidak pernah digabung", () => {
    const same = (id: string) => item(id, { kind: "read", summary: "Read a.txt", target: "a.txt" });
    expect(collapseRepeats([same("1"), same("2"), same("3")])).toEqual([{ item: same("1"), repeat: 3, durationMs: 0 }]);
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

describe("G4a: label grup, durasi, hitungan hasil", () => {
  it("label web dan MCP mengikuti mockup", () => {
    const web = item("w", { kind: "search", name: "web_search", result_preview: "1. a" + NL + "2. b", duration_ms: 1800 });
    expect(groupLabel([web], summarizeGroup([web]))).toBe("Searched the web · 2 results");
    const grep = item("g", { kind: "search", name: "search_files", result_preview: "x" });
    expect(groupLabel([grep], summarizeGroup([grep]))).toBe("Searched 1 time");
    const pr = item("p", { kind: "mcp", name: "mcp_call", server: "GitHub", target: "create_pull_request" });
    expect(groupLabel([pr], summarizeGroup([pr]))).toBe("GitHub · create_pull_request");
    expect(groupLabelParts([item("a")], summarizeGroup([item("a")]))).toEqual([{ text: "Ran 1 command" }]);
  });

  it("durasi sub-detik tampil, 0 disembunyikan; hitungan hasil dari JSON atau baris", () => {
    expect(formatStepDuration(900)).toBe("0.9s");
    expect(formatStepDuration(10)).toBe("0.1s");
    expect(formatStepDuration(0)).toBeNull();
    expect(formatStepDuration(6100)).toBe("6.1s");
    expect(resultCount(item("a", { result_preview: JSON.stringify({ results: [1, 2, 3] }) }))).toBe(3);
    expect(resultCount(item("a", { result_preview: "1. a" + NL + NL + "2. b" }))).toBe(2);
  });

  it("collapseRepeats menjumlahkan durasi", () => {
    const rows = collapseRepeats([item("1", { summary: "s", duration_ms: 600 }), item("2", { summary: "s", duration_ms: 600 })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.durationMs).toBe(1200);
  });
});

describe("output mengalir (14c-2)", () => {
  const base = { id: "c1", name: "run_shell", kind: "shell", summary: "Run", status: "running" } as const;

  it("menambahkan potongan ke live_output panggilan yang berjalan, berurutan", () => {
    let list = [{ ...base }] as ToolActivityItem[];
    list = appendToolOutput(list, "c1", "a\n");
    list = appendToolOutput(list, "c1", "b\n");
    expect(list[0]!.live_output).toBe("a\nb\n");
  });

  it("mengabaikan id tak dikenal dan panggilan yang sudah selesai", () => {
    const done = [{ ...base, status: "ok" }] as ToolActivityItem[];
    expect(appendToolOutput(done, "c1", "x")).toBe(done);
    const list = [{ ...base }] as ToolActivityItem[];
    expect(appendToolOutput(list, "zzz", "x")).toBe(list);
  });

  it("membatasi ke ujung MAX_LIVE_OUTPUT_CHARS", () => {
    const list = appendToolOutput([{ ...base }] as ToolActivityItem[], "c1", "x".repeat(MAX_LIVE_OUTPUT_CHARS + 10));
    expect(list[0]!.live_output).toHaveLength(MAX_LIVE_OUTPUT_CHARS);
  });

  it("frame hasil menghapus live_output; frame running yang diulang menyimpannya", () => {
    const withLive = appendToolOutput([{ ...base }] as ToolActivityItem[], "c1", "hi");
    expect(upsertToolActivity(withLive, { ...base }, 0)[0]!.live_output).toBe("hi");
    const finished = upsertToolActivity(withLive, { ...base, status: "ok", result_preview: "hi" }, 0);
    expect(finished[0]!.live_output).toBeUndefined();
    expect(finished[0]!.result_preview).toBe("hi");
  });
});
