import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** 11.2q (P14): semua `<Button>` di modal Settings berukuran kecil (`size="sm"` atau `size="icon"`), termasuk aksi utama form. */
const DIR = import.meta.dirname;

function openingTags(source: string): string[] {
  const tags: string[] = [];
  const pattern = /<Button(?=[\s/>])/g;
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    let depth = 0;
    let index = match.index;
    for (; index < source.length; index += 1) {
      const char = source[index];
      if (char === "{") depth += 1;
      else if (char === "}") depth -= 1;
      else if (char === ">" && depth === 0 && source[index - 1] !== "=") break;
    }
    tags.push(source.slice(match.index, index + 1));
  }
  return tags;
}

describe("Settings: semua tombol berukuran sm", () => {
  const files = readdirSync(DIR).filter((name) => /\.tsx$/.test(name) && !/\.test\./.test(name));
  it("ada berkas yang dipindai", () => {
    expect(files.length).toBeGreaterThanOrEqual(20);
  });
  for (const file of files) {
    it(`${file}: tiap <Button> memakai size="sm" atau "icon"`, () => {
      const bad = openingTags(readFileSync(join(DIR, file), "utf8")).filter((tag) => !/\bsize="(sm|icon)"/.test(tag));
      expect(bad.map((tag) => tag.replace(/\s+/g, " ").slice(0, 70))).toEqual([]);
    });
  }
});
