// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuditTab } from "@/components/tasks/log-tabs";
import { auditFields } from "@/lib/audit-fields";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("auditFields (L4.7b)", () => {
  it("memecah objek JSON menjadi bidang; nilai bertingkat/panjang/berbaris banyak jadi blok", () => {
    const fields = auditFields(JSON.stringify({ path: "D:/a.txt", mode: "write", args: { n: 1 }, code: "print(1)\nprint(2)" }));
    expect(fields).toEqual([
      { key: "path", value: "D:/a.txt", block: false },
      { key: "mode", value: "write", block: false },
      { key: "args", value: '{\n  "n": 1\n}', block: true },
      { key: "code", value: "print(1)\nprint(2)", block: true },
    ]);
  });
  it("bukan objek JSON (teks biasa, daftar, kosong) → null agar tampil apa adanya", () => {
    expect(auditFields("sekadar teks")).toBeNull();
    expect(auditFields("[1,2]")).toBeNull();
    expect(auditFields(null)).toBeNull();
  });
});

describe("Audit log detail terstruktur", () => {
  it("Details membuka daftar bidang, bukan JSON mentah", async () => {
    stubBackend({
      "GET /api/audit": { entries: [{ id: 1, tool: "write_file", tier: "write", decision: "allowed", actor: "agent", channel: "desktop", summary: "Wrote a file", detail: JSON.stringify({ file_path: "D:/x.txt", bytes: 12 }), created_at: "2026-11-16T10:00:00Z" }] },
    });
    renderWithApp(<AuditTab />);
    fireEvent.click(await screen.findByRole("button", { name: "Details" }));
    expect(screen.getByText("file path")).toBeTruthy();
    expect(screen.getByText("D:/x.txt")).toBeTruthy();
    expect(screen.getByText("bytes")).toBeTruthy();
    expect(document.body.textContent).not.toContain('"file_path"');
  });
});
