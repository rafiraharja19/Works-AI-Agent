// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

/**
 * R1 (revisi audit 14b, N14b-42 dan N14b-48): modul yang sengaja dihapus tidak boleh kembali.
 * `ai-explain-popover` tidak terpasang sejak pill AI dihapus; `ai-label` hanya menampilkan label "Search result".
 */
const REMOVED = ["ai-explain-popover", "ai-label"];

const sources = import.meta.glob(["./**/*.{ts,tsx}", "!./removed-modules.test.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const entries = Object.entries(sources);

describe("modul yang dihapus (R1)", () => {
  it("memindai seluruh pohon src", () => {
    expect(entries.length).toBeGreaterThan(100);
  });

  it.each(REMOVED)("berkas %s tidak ada", (name) => {
    const found = entries.map(([path]) => path).filter((path) => new RegExp(`/${name}[.]tsx?$`).test(path));
    expect(found).toEqual([]);
  });

  it.each(REMOVED)("tidak ada impor ke %s", (name) => {
    const importers = entries.filter(([, text]) => new RegExp(`from +["'][^"']*/${name}["']`).test(text)).map(([path]) => path);
    expect(importers).toEqual([]);
  });
});
