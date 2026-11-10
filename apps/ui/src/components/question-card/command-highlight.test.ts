import { describe, expect, it } from "vitest";
import { parseDiff, tokenizeLine } from "@/components/question-card/command-highlight";

describe("tokenizeLine", () => {
  it("mewarnai kata kunci, flag, string, variabel, dan komentar", () => {
    const kinds = (line: string) => tokenizeLine(line).filter((t) => t.kind !== "plain").map((t) => [t.text, t.kind]);
    expect(kinds("npm ci --prefix $root 'x' # ok")).toEqual([["npm", "keyword"], ["--prefix", "flag"], ["$root", "variable"], ["'x'", "string"], ["# ok", "comment"]]);
    expect(kinds("Write-Host 'a'")).toEqual([["Write-Host", "keyword"], ["'a'", "string"]]);
  });
  it("teks hasil token menyusun kembali baris asli", () => {
    const line = "rm -rf build/ && npm run build";
    expect(tokenizeLine(line).map((t) => t.text).join("")).toBe(line);
  });
});

describe("parseDiff", () => {
  it("memberi nomor lama/baru dan membuang header", () => {
    const rows = parseDiff("--- a\n+++ b\n@@ -20,2 +20,3 @@\n k\n-x\n+y\n+z\n");
    expect(rows.map((r) => [r.oldNo, r.newNo, r.sign])).toEqual([[20, 20, " "], [21, null, "−"], [null, 21, "+"], [null, 22, "+"]]);
  });
});
