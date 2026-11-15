import { describe, expect, it } from "vitest";
import { buildConversationExport, type ConversationExportRow } from "@/lib/chat-export";

const row = (id: string, role: string, content: string): ConversationExportRow => ({ id, role, content, created_at: "2026-11-02T10:00:00Z" });
const rows = [row("u1", "user", "satu"), row("b1", "bot", "dua"), row("u2", "user", "tiga"), row("b2", "bot", "empat")];

describe("buildConversationExport (L3.15)", () => {
  it("chapters jadi heading ## dan pesan turun ke ###, sebelum pesan user giliran itu", () => {
    const out = buildConversationExport("T", rows, "en", "markdown", { chapters: [{ message_id: "b2", title: "Bab dua" }] });
    const text = out.content;
    expect(text.indexOf("## Bab dua")).toBeGreaterThan(text.indexOf("dua"));
    expect(text.indexOf("## Bab dua")).toBeLessThan(text.indexOf("tiga"));
    expect(text).toMatch(/### You —/);
  });

  it("tanpa chapter tetap ## per pesan", () => {
    expect(buildConversationExport("T", rows, "en", "markdown").content).toMatch(/## You —/);
  });

  it("rentang 2–3 hanya memuat pesan itu", () => {
    const c = buildConversationExport("T", rows, "en", "markdown", { range: { from: 2, to: 3 } }).content;
    expect(c).not.toContain("satu");
    expect(c).toContain("dua");
    expect(c).toContain("tiga");
    expect(c).not.toContain("empat");
  });

  it("HTML: ekstensi, escape, heading chapter", () => {
    const out = buildConversationExport("A<B", [row("u1", "user", "<b>x</b>"), row("b1", "bot", "y")], "en", "html", { chapters: [{ message_id: "b1", title: "Bab" }] });
    expect(out.filename).toMatch(/\.html$/);
    expect(out.mime).toContain("text/html");
    expect(out.content).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(out.content).toContain("<h2>Bab</h2>");
  });
});
