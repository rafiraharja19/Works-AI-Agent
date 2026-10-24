import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gerbang Fase 14 (apple-design §4 dan §10 butir 4): satu pane Settings paling banyak punya satu tombol primary.
 * Tombol primary = `<Button>` tanpa `variant`. Aksi kepala pane (Add provider, Allow folder, Back up now, New profile, ...) memegang primary;
 * submit per kartu dan aksi baris memakai `variant="secondary"`.
 */
const DIR = import.meta.dirname;

function openingTags(source: string, tag: string): string[] {
  const tags: string[] = [];
  const pattern = new RegExp(`<${tag}(?=[\\s/>])`, "g");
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

describe("Settings: satu tombol primary per pane", () => {
  const files = readdirSync(DIR).filter((name) => /-section\.tsx$/.test(name));
  it("ada pane yang dipindai", () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
  });
  for (const file of files) {
    it(`${file}: paling banyak satu <Button> primary bawaan`, () => {
      const primaries = openingTags(readFileSync(join(DIR, file), "utf8"), "Button").filter((tag) => !/\bvariant=/.test(tag));
      // keys-section dirender sekali per kunci (6 baris): tombolnya tidak boleh primary sama sekali.
      const max = file === "keys-section.tsx" ? 0 : 1;
      expect(primaries.map((tag) => tag.replace(/\s+/g, " ").slice(0, 70))).toHaveLength(Math.min(primaries.length, max));
    });
  }
});
